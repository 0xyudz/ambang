/**
 * The market bridge's original two operations, as HTTP responses.
 *
 * ## Why the logic lives here and `api/` is a stub
 *
 * Vercel requires a handler under `api/`, but a handler there would be the one
 * place in the product where a status code is decided with no type check and no
 * test looking at it. Vercel's own guidance is to keep route modules outside
 * `api/` and import them from a thin entry point, which is the same conclusion. So
 * the decision lives here — inside `application/`, which `tsc` covers and `vitest`
 * can drive — and `api/*.ts` supplies the real environment.
 *
 * ## Why dependencies are injected
 *
 * `createClient` needs the API key, a rate limiter and a clock. None of those can
 * be read in a test without touching the environment, so they arrive as a
 * factory. The production factory lives in `api/` (the only layer that may read
 * `process.env`); a test factory returns a stub client. This module therefore
 * cannot read the key even if it wanted to.
 *
 * ## Why upstream failures are mapped, not forwarded
 *
 * An upstream body can carry request ids, timestamps and internal wording. None
 * of that helps a reader, and all of it is a surface. So a failure becomes one of
 * a few sentences chosen by status, and the upstream text is dropped. A 404 is
 * distinguished from a 429 because the first means "no such pool" and the second
 * means "try later" — collapsing them would tell a reader their address was
 * wrong when the quota was simply spent.
 *
 * ## Why search is never cached and detail may be
 *
 * A cached detail record is safe: it describes one pool, and `readCached`
 * relabels it `cached-live` with its freshness re-measured against the caller's
 * clock, so the surface cannot call it live. A cached *search* would be unsafe
 * for a different reason — the result is a page-bounded window, and replaying it
 * to a later caller would assert a completeness verdict about a moment that has
 * passed, under a `pages` count that no longer describes what was fetched. Search
 * therefore always reads live.
 *
 * ## Why the shared behaviour is a value and not an import
 *
 * The discovery feeds and the history read live in `bridge-feeds.ts` and
 * `bridge-history.ts` and need the same three things this file owns: the per-network
 * deps, the in-flight join, and the failure table. They receive them as a
 * `BridgeShared` built by `sharedFor` rather than importing this module, which
 * would be a cycle the moment this file mentioned an operation. One failure table,
 * one definition of "the same read in flight".
 */
import { fetchMarketPool } from "../fetch-market-pool.js";
import { searchMarketPools } from "../search-market-pools.js";
import { latestRetrievedAt } from "../market-provenance.js";
import { readCached } from "../../adapters/coingecko/market-cache.js";
import type { MarketNetwork, MarketPoolRecord } from "../../core/types/market-data.js";
import { fail, ok } from "./respond.js";
import type { MarketResponse } from "./respond.js";
import type { BridgeDeps, BridgeRequest, BridgeShared, ClientDeps } from "./bridge-shared.js";
import { checkMethod, checkNetwork, checkPages, checkPoolAddress, checkQuery } from "./validate.js";
import type { Checked, SupportedNetwork } from "./validate.js";
import { upstreamFailure } from "./upstream-failure.js";

/**
 * Re-exported so `api/` and the tests keep importing the deps types from the module
 * they already name, and so there is exactly one declaration of each.
 */
export type { BridgeDeps, BridgeRequest } from "./bridge-shared.js";

/** A detail request that passed every check. */
type PoolTarget = { readonly network: SupportedNetwork; readonly address: string };

/** A search request that passed every check. */
type SearchTarget = {
  readonly network: SupportedNetwork;
  readonly query: string;
  readonly pages: number;
};

/**
 * `GET /api/market/pool?network=solana&address=…`
 *
 * A detail read. The cache is consulted first so a repeated request inside one
 * warm instance costs no upstream call; a hit is returned as `cached-live` with
 * its freshness re-measured, never as `live`.
 */
export async function poolResponse(
  deps: BridgeDeps,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validatePool(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, address } = target.value;
  const key = `${network}:${address}`;
  const cached = deps.cache?.get(key) ?? null;
  if (cached !== null) {
    return ok(readCached(cached, deps.now(), deps.freshForMs), "cached-live");
  }

  const shared = sharedFor(deps);

  try {
    const record = await shared.join(key, () =>
      fetchMarketPool(shared.clientDeps(network), { poolAddress: address }),
    );
    deps.cache?.put(key, { record, retrievedAt: retrievedAtOf(record, deps.now()) });
    return ok(record, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/**
 * `GET /api/market/search?network=solana&q=…&pages=…`
 *
 * A search read. The completeness verdict travels with the records, so a client
 * cannot render a partial result as an exhaustive one.
 */
export async function searchResponse(
  deps: BridgeDeps,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateSearch(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, query, pages } = target.value;
  const shared = sharedFor(deps);

  try {
    const result = await shared.join(`search:${network}:${query}:${String(pages)}`, () =>
      searchMarketPools(shared.clientDeps(network), { query, maxPages: pages }),
    );
    return ok(result, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/**
 * The behaviour every operation shares, bound to one request's dependencies.
 *
 * Built per request rather than once at module load because `createClient` is a
 * factory: a warm instance builds a new client for each read and the rate limiter
 * is what survives across them.
 */
export function sharedFor(deps: BridgeDeps): BridgeShared {
  return {
    clientDeps: (network) => clientDeps(deps, network),
    join: (key, work) => (deps.inFlight === undefined ? work() : deps.inFlight.run(key, work)),
    upstreamFailure,
  };
}

/**
 * `sharedFor`, with the failure sentences worded for one route's subject.
 *
 * A 404 means "the provider has no record of the thing you named", and what that thing is
 * depends on the route: `/pool`, `/history` and `/liquidity` name a **pool**,
 * `/token-series` names a **token**. `sharedFor` keeps the pool default because most routes
 * take a pool; the token route asks for the token wording so its 404 does not tell a reader
 * their token address is a bad pool address. Built here rather than in `bridge-shared.ts`
 * because it composes `sharedFor`, which lives in this module.
 */
export function sharedForToken(deps: BridgeDeps): BridgeShared {
  return { ...sharedFor(deps), upstreamFailure: (error) => upstreamFailure(error, "token") };
}

/** The method and two parameters a detail request must satisfy, in order. */
function validatePool(request: BridgeRequest): Checked<PoolTarget> {
  const method = checkMethod(request.method);
  if (!method.ok) return method;

  const network = checkNetwork(request.query.network ?? null);
  if (!network.ok) return network;

  const address = checkPoolAddress(request.query.address ?? null);
  if (!address.ok) return address;

  return { ok: true, value: { network: network.value, address: address.value } };
}

/** The method and three parameters a search request must satisfy, in order. */
function validateSearch(request: BridgeRequest): Checked<SearchTarget> {
  const method = checkMethod(request.method);
  if (!method.ok) return method;

  const network = checkNetwork(request.query.network ?? null);
  if (!network.ok) return network;

  const query = checkQuery(request.query.q ?? null);
  if (!query.ok) return query;

  const pages = checkPages(request.query.pages ?? null);
  if (!pages.ok) return pages;

  return { ok: true, value: { network: network.value, query: query.value, pages: pages.value } };
}

/** One client per read, with the injected clock and the freshness window. */
function clientDeps(deps: BridgeDeps, network: MarketNetwork): ClientDeps {
  return {
    client: deps.createClient(),
    now: deps.now,
    network,
    ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
  };
}

/**
 * The instant a record was read, taken from its own provenance.
 *
 * The fallback is the caller's clock and not a stored field, because the record
 * may legitimately carry no provenance entry. It is deliberately *not* taken
 * from `freshness.reason`, which is a sentence and never an instant.
 */
function retrievedAtOf(record: MarketPoolRecord, now: string): string {
  return latestRetrievedAt(record.provenance) ?? now;
}

// The failure mapping lives in `upstream-failure.ts`, beside the table of remedies it
// applies. Re-exported here so every existing importer keeps one door to the bridge.
export { upstreamFailure } from "./upstream-failure.js";
