/**
 * The trade tape half of a historical read.
 *
 * ## Why this is its own module
 *
 * The candle series is the subject of a historical read; the trade tape is
 * corroboration. That difference is load-bearing at exactly one point — a failed
 * trade read must not fail the candles — so the failure handling lives here, where
 * it cannot be forgotten by the caller and cannot swallow a candle error by
 * accident.
 *
 * ## Why the window is clamped rather than refused
 *
 * `trades/range` documents at most 30 days (measured: 31 also returned 200, but a
 * longer request is not something this module will rely on). A reader who asks for
 * a year of candles still gets a year of candles; the tape covers the last 30 days
 * of it, and `tradesDays` says so. Refusing the whole read because the tape is
 * shorter would answer a question nobody asked.
 *
 * ## Why a plan failure is reported and not thrown
 *
 * `trades/range` is an Analyst-plan endpoint. A Basic key fails it while
 * succeeding at OHLCV, and "the plan does not include this" is a different finding
 * from "the pool did not trade". `trades.ts` documents the same distinction at the
 * transport layer; this module keeps it visible in the record.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { fetchAllTrades } from "../adapters/coingecko/endpoints/trades.js";
import { mapTrades } from "../adapters/coingecko/mappers/market-trades.js";
import { absent, present } from "../core/market/observed.js";
import type { MarketNetwork, MarketTrade, Observed } from "../core/types/market-data.js";
import { MAX_TRADE_WINDOW_DAYS, tradeWindow } from "./market-history-window.js";

/** Pages of trade rows a read will fetch. Each page is one metered call. */
export const MAX_TRADE_PAGES = 10;
/** Rows per trade page. 300 is the endpoint's documented maximum. */
export const TRADE_PAGE_SIZE = 300;

export type TradesOutcome = {
  readonly observed: Observed<readonly MarketTrade[]>;
  /** The read failure, when there was one. `null` when the tape was read. */
  readonly reason: string | null;
  /** The window actually read, in days. */
  readonly days: number;
};

/** What a trade-tape read needs. Grouped because the five travel together everywhere. */
export type TradeReadRequest = {
  readonly client: ApiClient;
  readonly network: MarketNetwork;
  /** Raw on-chain address. Never the `solana_`-prefixed id. */
  readonly poolAddress: string;
  readonly requestedDays: number;
  /** The window anchor, captured once so both halves of a read agree on "now". */
  readonly now: string;
};

/**
 * Reads the trade tape for the last `requestedDays`, clamped to the API's limit.
 *
 * Never throws: the caller's candle series must survive an unavailable tape. The
 * sentence in `reason` is the upstream error text, which the bridge never forwards
 * to a caller — `upstreamFailure` maps the *response*, and this field only travels
 * inside a successful payload. It is kept because a reader of the JSON is owed the
 * difference between "no trades" and "could not read trades".
 */
export async function readTrades(request: TradeReadRequest): Promise<TradesOutcome> {
  const { client, network, poolAddress, now } = request;
  const days = Math.min(request.requestedDays, MAX_TRADE_WINDOW_DAYS);
  const { from, to } = tradeWindow(days, now);

  try {
    const rows = await fetchAllTrades(client, {
      network,
      pool: poolAddress,
      from,
      to,
      perPage: TRADE_PAGE_SIZE,
      maxPages: MAX_TRADE_PAGES,
      includeAnomalous: true,
    });

    return { observed: observedTrades(mapTrades(rows), days), reason: null, days };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { observed: absent(`Could not read the trade tape: ${detail}`), reason: detail, days };
  }
}

/** Present when the pool traded, absent with a reason when it did not. */
function observedTrades(
  trades: readonly MarketTrade[],
  days: number,
): Observed<readonly MarketTrade[]> {
  if (trades.length > 0) return present(trades);

  return absent(
    `No trades were returned for the last ${String(days)} days. That is a fact ` +
      "about this pool's activity, not a failure to read it.",
  );
}
