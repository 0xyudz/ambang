/**
 * The two operations the market bridge exposes, as HTTP responses.
 *
 * ## Why the logic lives here and `api/` is a stub
 *
 * Vercel requires a handler under `api/`, but this repository's `tsconfig` does
 * not include that directory, so a handler there would be the one place in the
 * product where a status code is decided with no type check and no test looking
 * at it. Vercel's own guidance is to keep route modules outside `api/` and
 * import them from a thin entry point, which is the same conclusion. So the
 * decision lives here — inside `application/`, which `tsc` covers and `vitest`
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
 */
import { fetchMarketPool } from "../fetch-market-pool.js";
import { searchMarketPools } from "../search-market-pools.js";
import { latestRetrievedAt } from "../market-provenance.js";
import { readCached } from "../../adapters/coingecko/market-cache.js";
import type { MarketCache } from "../../adapters/coingecko/market-cache.js";
import type { InFlight } from "./in-flight.js";
import type { ApiClient } from "../../adapters/coingecko/client.js";
import type { MarketNetwork, MarketPoolRecord } from "../../core/types/market-data.js";
import { fail, ok } from "./respond.js";
import type { MarketResponse } from "./respond.js";
import {
  checkMethod,
  checkNetwork,
  checkPages,
  checkPoolAddress,
  checkQuery,
} from "./validate.js";
import type { Checked, SupportedNetwork } from "./validate.js";

/**
 * What a route needs, supplied by the caller.
 *
 * `cache` is optional: a serverless instance may be reused, in which case a
 * repeated detail request is served from memory and labelled `cached-live`. When
 * it is absent every request is a fresh read, which is the safe default.
 */
export type BridgeDeps = {
  readonly createClient: () => ApiClient;
  readonly now: () => string;
  readonly cache?: MarketCache;
  /** Freshness window, in milliseconds. Defaults to the core default. */
  readonly freshForMs?: number;
  /**
   * Coalesces identical reads that are already in flight.
   *
   * Optional, and absent means "every caller reads for itself". The production
   * factory supplies it; a test that wants to assert two calls were made can
   * leave it out. See `in-flight.ts` for the amplification this prevents.
   */
  readonly inFlight?: InFlight;
};

/** The parsed request, already reduced to primitives by the runtime adapter. */
export type BridgeRequest = {
  readonly method: string | undefined;
  readonly query: Readonly<Record<string, string | null>>;
};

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

  try {
    const record = await join(deps, key, () =>
      fetchMarketPool(clientDeps(deps, network), { poolAddress: address }),
    );
    deps.cache?.put(key, { record, retrievedAt: retrievedAtOf(record, deps.now()) });
    return ok(record, "live");
  } catch (error) {
    return upstreamFailure(error);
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

  try {
    const result = await join(deps, `search:${network}:${query}:${String(pages)}`, () =>
      searchMarketPools(clientDeps(deps, network), { query, maxPages: pages }),
    );
    return ok(result, "live");
  } catch (error) {
    return upstreamFailure(error);
  }
}

/**
 * Runs `work`, joining an identical read already in flight when one is.
 *
 * Absent `inFlight`, the work runs directly — the behaviour every test that does
 * not care about coalescing gets, and the reason the dependency is optional.
 */
function join<T>(deps: BridgeDeps, key: string, work: () => Promise<T>): Promise<T> {
  return deps.inFlight === undefined ? work() : deps.inFlight.run(key, work);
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

function clientDeps(deps: BridgeDeps, network: MarketNetwork) {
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

/**
 * Maps a thrown error to a status and a safe sentence.
 *
 * The application layer throws with the status embedded, because it has no HTTP
 * context of its own. Parsing it back out here is deliberate rather than
 * fragile: the only throw sites are `fetchMarketPool` and `searchPools`, both of
 * which use the same `failed with status N` shape, and anything else falls
 * through to a 502 rather than being misreported as a client error.
 *
 * The mapping is a table rather than a chain of `if`s so the reader can see every
 * case at once, and so the "unknown status" fallback is visibly last.
 */
export function upstreamFailure(error: unknown): MarketResponse {
  if (isQuotaAbort(error)) {
    return fail(503, "This instance's upstream call budget is spent. Try again shortly.");
  }

  const status = statusFrom(error instanceof Error ? error.message : "");
  return fail(...FAILURE[classifyStatus(status)]);
}

/** The four outcomes a failure can have, in order of specificity. */
type FailureClass = "missing" | "quota" | "credentials" | "rejected" | "unreachable";

/**
 * How one upstream status is reported.
 *
 * A `401`/`403` becomes a `503` on purpose: the key is a server concern, so a
 * caller is told the bridge cannot read the market right now, not that their
 * credentials are bad. A `0` — the client's sentinel for a request that never
 * produced a response — is deliberately *not* a 4xx, because nothing about the
 * caller's request was wrong.
 */
const FAILURE: Readonly<Record<FailureClass, readonly [number, string]>> = {
  missing: [404, "CoinGecko has no pool at that address on this network."],
  quota: [429, "The market-data quota is momentarily spent. Try again shortly."],
  credentials: [503, "The market-data source rejected this deployment's credentials."],
  rejected: [400, "CoinGecko rejected the request for this pool or query."],
  unreachable: [502, "The market-data source could not be reached. Try again shortly."],
};

function classifyStatus(status: number): FailureClass {
  if (status === 404) return "missing";
  if (status === 429) return "quota";
  if (status === 401 || status === 403) return "credentials";
  if (status >= 400 && status < 500) return "rejected";
  return "unreachable";
}

/** The rate limiter's own abort, which is not an upstream failure. */
function isQuotaAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "QuotaExceededError";
}

/** Extracts the upstream status from a message shaped `… failed with status 404: …`. */
function statusFrom(message: string): number {
  const match = /failed with status (\d{3})/.exec(message);
  if (match === null) return 0;

  const status = Number(match[1]);
  return Number.isInteger(status) ? status : 0;
}
