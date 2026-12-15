/**
 * The browser's only door to live market data.
 *
 * ## Why this file exists instead of a `fetch` in the page
 *
 * Three rules meet here and each one would be easy to break at a call site.
 * The browser must never reach CoinGecko (no key, and `app/` is forbidden from
 * importing the adapter); a failure must become a sentence rather than an
 * exception a component renders as a blank screen; and a payload must be verified
 * before any component reads it. One module that does all three means a second
 * caller inherits them instead of reimplementing them.
 *
 * ## Why a 404 from the bridge is not "no results"
 *
 * The bridge answers `404` when CoinGecko has no pool at an address. But a static
 * deployment that has no API layer at all also answers `404` ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â for the route
 * itself. Those are different facts with different fixes, so the body is parsed:
 * a bridge 404 carries `{ ok: false, error }`, while a missing route carries the
 * host's HTML or an empty body. The two are reported differently.
 *
 * ## Why `cache: "no-store"` is set on every call
 *
 * The bridge already sends `no-store`, and this repeats it deliberately. A
 * service worker, a proxy, or a future change to the response headers could
 * otherwise serve a stale reading that the UI would label with the freshness of
 * the moment it was requested. Freshness is measured against `retrievedAt` in the
 * payload, so a replayed payload would show a *correct* age ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â but only if the
 * payload is re-fetched. Asking for it explicitly is one word.
 */
import { get } from "./market-transport.js";
import type { MarketErrorKind } from "./market-transport.js";
import { verifyDiscoveryPayload, verifyFeedPayload, verifyHistoryPayload, verifyPoolPayload, verifySearchPayload } from "./market-shape.js";
import { verifyLiquidityPayload } from "./market-liquidity-shape.js";
import { verifyStocksPayload } from "./market-stocks-shape.js";
import { verifyTokenSeriesPayload } from "./market-token-series-shape.js";
import type { DiscoveryPayload, FeedPayload, HistoryPayload, SearchPayload, Verified } from "./market-shape.js";
import type { LiquidityPayload } from "./market-liquidity-shape.js";
import type { StockCatalogue } from "./market-stocks-shape.js";
import type { TokenSeriesPayload } from "./market-token-series-shape.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";
export type { MarketPoolRecord } from "../../../core/types/market-data.js";
export type { DiscoveryPayload, FeedPayload, HistoryPayload, SearchPayload, HistoryCoverage } from "./market-shape.js";
export type { LiquidityFinding, LiquidityPayload } from "./market-liquidity-shape.js";
export type { StockCatalogue, StockToken } from "./market-stocks-shape.js";
export type {
  TokenCoverage,
  TokenSeriesPayload,
  TokenSourcePayload,
  TokenTapePayload,
  TokenTradePayload,
} from "./market-token-series-shape.js";

/** Where the bridge lives. Relative, so the app works from any origin. */
const BASE = "/api/market";

/** One verified result, or a sentence. Never a thrown exception. */
export type MarketResult<T> =
  | { readonly ok: true; readonly origin: "live" | "cached-live"; readonly data: T }
  | { readonly ok: false; readonly error: string; readonly kind: MarketErrorKind };

// The failure taxonomy lives in `market-transport.ts` with the code that produces
// it. Re-exported so every existing importer keeps one door to live market data.
export type { FetchOutcome, MarketErrorKind } from "./market-transport.js";

export async function fetchLivePool(poolAddress: string): Promise<MarketResult<MarketPoolRecord>> {
  const query = new URLSearchParams({ network: "solana", address: poolAddress });
  const outcome = await get(`${BASE}/pool?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyPoolPayload(outcome.body));
}

/** A search, with the completeness verdict the bridge attached. */
export async function fetchLiveSearch(
  text: string,
  pages: number,
): Promise<MarketResult<SearchPayload>> {
  const query = new URLSearchParams({ network: "solana", q: text, pages: String(pages) });
  const outcome = await get(`${BASE}/search?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifySearchPayload(outcome.body));
}

/** Which discovery feed a caller is asking for. */
export type FeedKind = "new" | "trending";

/**
 * One discovery feed: newest or trending pools, with the run's completeness.
 *
 * `duration` applies to `trending` only. It is omitted for `new` rather than sent
 * and ignored: the bridge refuses it for that feed with a 400, and a caller that
 * received the newest pools while believing it had asked for a trending window
 * would have no way to learn its parameter did nothing.
 */
export async function fetchLiveFeed(
  kind: FeedKind,
  pages: number,
  duration?: string,
): Promise<MarketResult<FeedPayload>> {
  const query = new URLSearchParams({ network: "solana", feed: kind, pages: String(pages) });
  if (kind === "trending" && duration !== undefined) query.set("duration", duration);

  const outcome = await get(`${BASE}/feeds?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyFeedPayload(outcome.body));
}

/** Which discovery list a caller is asking for. */
export type DiscoveryKind = "top" | "megafilter";

/** The sorts the bridge accepts, each one a real provider sort. */
export type DiscoverySort =
  | "h6_trending"
  | "h24_volume_usd_desc"
  | "h24_tx_count_desc"
  | "reserve_in_usd_desc"
  | "pool_created_at_desc";

export type DiscoveryRequest = {
  readonly kind: DiscoveryKind;
  readonly pages: number;
  readonly sort?: DiscoverySort;
  /** Megafilter only: minimum reserve in USD. */
  readonly minReserveUsd?: number;
  /** Megafilter only: minimum pool age in hours. */
  readonly minPoolAgeHours?: number;
};

/**
 * Top pools or filtered pools, with the run's completeness verdict.
 *
 * Absent filters are omitted rather than sent as empty strings: the bridge refuses
 * a non-numeric `min_reserve_usd`, so an empty value would be a 400 instead of an
 * unfiltered read. That is the same rule the feed client follows for `duration`.
 */
export async function fetchLiveDiscovery(
  request: DiscoveryRequest,
): Promise<MarketResult<DiscoveryPayload>> {
  const query = new URLSearchParams({
    network: "solana",
    list: request.kind,
    pages: String(request.pages),
  });
  if (request.sort !== undefined) query.set("sort", request.sort);
  if (request.minReserveUsd !== undefined) {
    query.set("min_reserve_usd", String(request.minReserveUsd));
  }
  if (request.minPoolAgeHours !== undefined) {
    query.set("min_pool_age_hours", String(request.minPoolAgeHours));
  }

  const outcome = await get(`${BASE}/discovery?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyDiscoveryPayload(outcome.body));
}

/**
 * The provider's tokenized-stock catalogue: every Solana mint its RWA issuers publish.
 *
 * ## Why this is one request for the whole list
 *
 * The alternative — asking per live row — would be twenty metered calls per filter
 * change. The list is 1432 addresses, it is cached on the server for an hour, and the
 * browser asks for it once and matches locally.
 *
 * ## Why the filter must be able to tell "not fetched yet" from "not a stock"
 *
 * This door returns a `MarketResult`, so a failure is a failure and never an empty
 * catalogue. That distinction is load-bearing on the surface: an unfetched catalogue
 * means the lane is unknown, while a fetched catalogue that does not contain a mint
 * means that pool is not a tokenized stock. Rendering the first as the second would
 * tell a reader "nothing here is a stock" because a request failed.
 */
export async function fetchStockCatalogue(): Promise<MarketResult<StockCatalogue>> {
  const query = new URLSearchParams({ network: "solana" });
  const outcome = await get(`${BASE}/stocks?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyStocksPayload(outcome.body));
}

/**
 * One pool's candles and trades over a caller-chosen window.
 *
 * `timeframe` is `day` or `hour` â€” the two the endpoint was measured to serve over
 * a useful span. `days` is clamped by the bridge, not here, so a caller asking for
 * more than the server allows gets a 400 naming the bound rather than a silently
 * shortened window.
 */
export async function fetchMarketHistory(
  poolAddress: string,
  timeframe: "day" | "hour",
  days: number,
): Promise<MarketResult<HistoryPayload>> {
  const query = new URLSearchParams({
    network: "solana",
    address: poolAddress,
    timeframe,
    days: String(days),
  });
  const outcome = await get(`${BASE}/history?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyHistoryPayload(outcome.body));
}

/**
 * One pool's liquidity add/remove events, or the reason there are none to show.
 *
 * ## Why `dex` is sent and why it may be absent
 *
 * CoinGecko tracks this series for PumpSwap and Meteora DAMM v2 only, so coverage
 * is a fact about the venue and not about the pool. Sending the DEX the detail read
 * already reported lets the bridge answer `not-covered` without spending a metered
 * call on a pool that cannot have events. When the detail read reported no DEX,
 * this sends nothing and the bridge answers `not-covered` with a sentence saying
 * no read was attempted — which is the honest answer, and better than a guess that
 * would spend a call to learn nothing.
 *
 * ## Why a failure is an error here and not a finding
 *
 * The bridge answers a failed read with an HTTP status, so a 200 from this door
 * always carries one of the three findings. A transport failure is therefore a
 * `MarketResult` failure, and the panel that renders it says so — it never becomes
 * an empty timeline.
 */
export async function fetchLiveLiquidity(
  poolAddress: string,
  dexId: string | null,
): Promise<MarketResult<LiquidityPayload>> {
  const query = new URLSearchParams({ network: "solana", address: poolAddress });
  if (dexId !== null && dexId !== "") query.set("dex", dexId);

  const outcome = await get(`${BASE}/liquidity?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyLiquidityPayload(outcome.body));
}

/**
 * One token's candles across every pool, plus its cross-venue trade tape.
 *
 * ## Why this is a separate door from `fetchMarketHistory`
 *
 * That door takes a **pool** address and returns a series attributed to that pool. This one takes
 * a **token** address and returns a series the provider cannot attribute at all: the candles come
 * from whichever pool CoinGecko judged most liquid, and no response field names it. Two doors
 * rather than one parameterised door, because the two payloads differ in exactly the field a
 * caller would most want to trust — a surface that received the wrong one would print a venue
 * attribution that does not exist.
 *
 * ## Why `trading_period` is omitted when absent
 *
 * The token tape's lookback is a closed set (`1d|7d|30d`) with no day-count parameter. Sending an
 * empty string would be a 400 from the bridge's own validator; omitting it lets the provider
 * apply its documented default, and the response echoes the window it used so the label cannot
 * drift from the request.
 */
export async function fetchLiveTokenSeries(
  request: TokenSeriesRequest,
): Promise<MarketResult<TokenSeriesPayload>> {
  const query = new URLSearchParams({
    network: "solana",
    address: request.tokenAddress,
    timeframe: request.timeframe,
    days: String(request.days),
  });
  if (request.tradingPeriod !== undefined) query.set("trading_period", request.tradingPeriod);

  const outcome = await get(`${BASE}/token-series?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyTokenSeriesPayload(outcome.body));
}

/** What a token-series read asks for. */
export type TokenSeriesRequest = {
  readonly tokenAddress: string;
  readonly timeframe: "day" | "hour";
  readonly days: number;
  /** The tape's lookback. Omitted means the provider's documented default (`1d`). */
  readonly tradingPeriod?: "1d" | "7d" | "30d";
};

function verified<T>(outcome: Verified<T>): MarketResult<T> {
  if (!outcome.ok) return { ok: false, kind: "upstream", error: outcome.error };

  return { ok: true, origin: outcome.origin, data: outcome.data };
}
