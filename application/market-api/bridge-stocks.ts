/**
 * The tokenized-stock catalogue, as one HTTP response.
 *
 * `GET /api/market/stocks?network=solana`
 *
 * ## Why this route exists at all
 *
 * Discover's Asset filter has to answer "is either side of this pool a tokenized
 * stock?". The provider publishes no asset class on a pool record, so the answer can
 * only come from the provider's own RWA catalogue — 1432 Solana mints across 34
 * issuers, 18 of which publish no Solana mint at all. That catalogue costs 35 upstream
 * reads to build (see `application/stock-catalogue.ts` for the measurements), so it
 * cannot be rebuilt per filter change, and it must not be rebuilt per reader.
 *
 * ## Why the answer is cached when nothing else in this bridge is
 *
 * Every other route here refuses to cache because its payload is a *ranking of a
 * moment*: replaying it under a live label would assert a freshness the ordering no
 * longer has. This payload is not a ranking. It is a membership list — "these mints
 * are tokenized stocks" — which changes when an issuer deploys a new wrapper, not
 * between two page views. So a replay is safe here in a way it is not for `/discovery`,
 * and the entry is served as `cached-live` so a surface still cannot call it a live read.
 *
 * ## Why the TTL is an hour and not a duration the caller chooses
 *
 * A caller-chosen TTL would let one reader pin a stale membership list for as long as
 * they liked, and a membership list that is an hour old is still true: a stock token
 * that existed an hour ago existed. The number is a named constant so a test can assert
 * it and an operator can read it, rather than a literal inside a comparison.
 *
 * ## Why the cold build needs a longer function budget than the other routes
 *
 * The 35 reads are paced by the bridge's limiter at two per second, so a cold build takes
 * 17.6s — measured, and longer than the platform default for a function. `vercel.json`
 * therefore grants `api/market/stocks.ts` a 60s `maxDuration`. It is paid once per
 * instance per hour, and only when a reader asks for a lane; the second reader inside the
 * TTL gets the cached entry in ~2.6s. The declaration is in `vercel.json` and not an
 * exported `config` here because this module holds no deployment decision.
 *
 * ## Why the cache is module scope and keyed by network
 *
 * `handle()` builds its deps per request, so a cache created there would be thrown away
 * when the request ended — the same defect `config.ts` documents for the limiter and the
 * detail cache. Module scope is what makes the second reader's request cost nothing. The
 * key is the network because the catalogue is one chain's mints; in production there is
 * one entry, and a dev harness serving two networks cannot hand one chain's mints to the
 * other's caller.
 *
 * ## Why an empty catalogue is a failure and not a response
 *
 * `fetchStockCatalogue` throws when no issuer could be read, so this route answers with
 * the bridge's failure table instead of an empty list. An empty `tokens` array would be
 * read by the filter as "nothing on this network is a stock" — a claim about the market
 * built out of a network fault, which is exactly the conflation this bridge refuses
 * everywhere else.
 */
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { fail, ok } from "./respond.js";
import { checkMethod, checkNetwork, collect } from "./validate.js";
import type { Checked, SupportedNetwork } from "./validate.js";
import { fetchStockCatalogue } from "../stock-catalogue.js";
import type { StockCatalogue } from "../stock-catalogue.js";

/** How long a built catalogue is served before it is rebuilt, in milliseconds. */
export const CATALOGUE_TTL_MS = 60 * 60 * 1000;

/** A built catalogue and the instant it was read, in epoch milliseconds. */
type CatalogueEntry = {
  readonly catalogue: StockCatalogue;
  readonly readAtMs: number;
};

const catalogues = new Map<string, CatalogueEntry>();

/** Forgets every cached catalogue. Test-only, like `resetInstanceState`. */
export function resetCatalogueCache(): void {
  catalogues.clear();
}

/**
 * `GET /api/market/stocks?network=solana`
 *
 * The cached catalogue when one is inside its TTL, otherwise a fresh build. A fresh
 * build is coalesced through the bridge's in-flight registry, so two readers arriving
 * together cost 35 upstream reads between them rather than 70.
 */
export async function stocksResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateStocks(request);
  if (!target.ok) return fail(target.status, target.error);

  const deps = shared.clientDeps(target.value.network);
  const cached = readCatalogue(deps.network, deps.now());
  if (cached !== null) return ok(cached, "cached-live");

  try {
    const catalogue = await shared.join(`stocks:${deps.network}`, () =>
      fetchStockCatalogue(deps.client),
    );
    remember(deps.network, catalogue, deps.now());
    return ok(catalogue, "live");
  } catch (error) {
    return shared.upstreamFailure(error);
  }
}

/** The method and network a catalogue request must satisfy, in order. */
function validateStocks(request: BridgeRequest): Checked<{ readonly network: SupportedNetwork }> {
  const checked = collect([checkMethod(request.method), checkNetwork(request.query.network ?? null)]);
  if (!checked.ok) return checked;

  const [, network] = checked.value;
  return { ok: true, value: { network } };
}

/**
 * A cached catalogue still inside its TTL, or `null`.
 *
 * An unparseable instant is treated as expired rather than as fresh: a clock this module
 * cannot read is not evidence that the entry is young, and the cost of being wrong in
 * that direction is one rebuild.
 */
function readCatalogue(network: string, now: string): StockCatalogue | null {
  const entry = catalogues.get(network);
  if (entry === undefined) return null;

  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs) || nowMs - entry.readAtMs > CATALOGUE_TTL_MS) return null;

  return entry.catalogue;
}

/** Stores a freshly built catalogue, unless the clock cannot be read. */
function remember(network: string, catalogue: StockCatalogue, now: string): void {
  const readAtMs = Date.parse(now);
  if (Number.isNaN(readAtMs)) return;

  catalogues.set(network, { catalogue, readAtMs });
}
