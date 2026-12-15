/**
 * The window a history read asks for, and the window it actually achieved.
 *
 * ## Why this is separate from the fetch
 *
 * Two different things are being computed here and neither needs a network: the
 * *requested* window (a date arithmetic problem) and the *achieved* one (a
 * measurement of the rows that came back). Keeping them out of the fetch means a
 * test can assert "a 90-day request that reached only 30 days says so" without a
 * client double, and the fetch keeps only the loop and the mapping.
 *
 * ## Why the requested window is derived from an injected instant
 *
 * `now` is passed in rather than read here. `core/` may not read the clock, and a
 * module that did would make every window assertion depend on when the suite ran.
 * A malformed `now` is a `RangeError` rather than a `NaN` window: `NaN` compares
 * false against every timestamp, so the OHLCV loop would silently page to its
 * ceiling and report a truncated series as if the pool had no history.
 */
import type { Candle } from "../core/types/candle.js";
import type { OhlcvStopReason } from "../adapters/coingecko/endpoints/ohlcv.js";

/**
 * Timeframes a history read may ask for. Measured: `day`, `hour`, `minute` and
 * `second` return 200; `week` returns **400**. Only `day` and `hour` are offered —
 * those are the two whose row counts were measured, and the two a historical
 * question is actually asked in.
 */
export const HISTORY_TIMEFRAMES = ["day", "hour"] as const;
export type HistoryTimeframe = (typeof HISTORY_TIMEFRAMES)[number];

/** Trades window the endpoint documents. Measured: 31 days also returned 200. */
export const MAX_TRADE_WINDOW_DAYS = 30;
/** Pages of candles a read will fetch. Each page is one metered call. */
export const MAX_CANDLE_PAGES = 20;

/**
 * How much of the requested window the response actually covers.
 *
 * `stopReason` is carried rather than a boolean because the four ways a loop can
 * stop mean different things to a reader: `exhausted` is "this is all there is",
 * `target-reached` is "you got your window", and `page-ceiling` is "there is more,
 * and I stopped". Collapsing them would make a truncated series look complete.
 */
export type HistoryCoverage = {
  readonly requestedDays: number;
  readonly timeframe: HistoryTimeframe;
  /** Candles returned, after validation, sorting and de-duplication. */
  readonly candles: number;
  /** Oldest and newest bucket, as Unix seconds. `null` for an empty series. */
  readonly oldestTs: number | null;
  readonly newestTs: number | null;
  /** The span the rows cover, in seconds. `null` for an empty series. */
  readonly spanSeconds: number | null;
  readonly pages: number;
  readonly stopReason: OhlcvStopReason;
  /** True only when the requested window was reached or the pool ran dry. */
  readonly reachedRequestedWindow: boolean;
  /** The trade window that was actually read, in days. Clamped to the API's limit. */
  readonly tradesDays: number;
};

/** The requested window's start, in Unix seconds, measured back from `now`. */
export function windowStart(days: number, now: string): number {
  return Math.floor(instantOf(now) / 1000) - days * 86_400;
}

/**
 * The ISO date pair the range endpoint requires.
 *
 * The endpoint documents `from`/`to` as dates and refuses a future `to` with a
 * **400** (measured), so `to` is yesterday rather than today: "today" is not a
 * closed day, and a request for it is a request for a range that has not ended.
 */
export function tradeWindow(days: number, now: string): { readonly from: string; readonly to: string } {
  const end = instantOf(now);
  const day = (offset: number): string =>
    new Date(end - offset * 86_400_000).toISOString().slice(0, 10);

  return { from: day(days), to: day(1) };
}

/** The achieved window, stated as measurement rather than as intent. */
export function coverageOf(
  candles: readonly Candle[],
  pages: number,
  stopReason: OhlcvStopReason,
  requested: { readonly days: number; readonly timeframe: HistoryTimeframe },
): Omit<HistoryCoverage, "tradesDays"> {
  const oldest = candles.length > 0 ? candles[0]![0] : null;
  const newest = candles.length > 0 ? candles[candles.length - 1]![0] : null;

  return {
    requestedDays: requested.days,
    timeframe: requested.timeframe,
    candles: candles.length,
    oldestTs: oldest,
    newestTs: newest,
    spanSeconds: oldest === null || newest === null ? null : newest - oldest,
    pages,
    stopReason,
    // Only two stop reasons support "the window you asked for is what you got":
    // reaching the target, or the pool having no earlier history at all.
    reachedRequestedWindow: stopReason === "target-reached" || stopReason === "exhausted",
  };
}

/** `now` as epoch milliseconds, or a `RangeError` naming it. */
function instantOf(now: string): number {
  const at = Date.parse(now);
  if (!Number.isFinite(at)) {
    throw new RangeError(`market-history: \`now\` is not an ISO instant: ${now}`);
  }

  return at;
}
