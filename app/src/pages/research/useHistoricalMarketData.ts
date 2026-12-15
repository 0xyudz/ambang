/**
 * Historical Market Analysis — unified data loader.
 *
 * ## Why this goes through the bridge and not the adapter
 *
 * The browser must never import `adapters/coingecko/*` or hold the API key —
 * `tests/unit/app/no-coingecko-in-browser.test.ts` enforces this. The pool
 * detail bridge (`fetchLivePool`) already fetches and normalizes OHLCV and
 * trades and attaches them to the `MarketPoolRecord`. So historical analysis
 * reads that record rather than re-implementing the fetch.
 *
 * ## What the data actually is
 *
 * The bridge fetches hourly OHLCV for roughly the last 48 hours and trades for
 * roughly the last 24 hours. Those windows are the real, supported ranges.
 * Longer ranges would require a new bridge endpoint; until then the coverage
 * panel states the true window and never implies more than is present.
 *
 * ## Why data is never interpolated
 *
 * Missing candles or missing trades are gaps, and the panels show them as
 * gaps. No interval is fabricated and no absent value becomes zero.
 *
 * ## Why "all available" is not `hours: 48`
 *
 * The range used to be a single number, and "All available" was spelled as 48
 * hours. That is a claim the response cannot support: the bridge returns *roughly*
 * the last 48 hours, so a slice of exactly 48 hours can silently drop the oldest
 * candle of a 49-hour response, and on a shorter response it implies the reader is
 * seeing a full two days when they are not. `hours` is therefore nullable, and
 * `null` means "no cutoff" rather than "some number of hours". The label the reader
 * sees says which window the bridge returns, so the control never promises more
 * than the endpoint can satisfy.
 *
 * ## Why the range selection is a separate render from the fetch
 *
 * Selecting a range is a claim about what the reader wants to see, and the panels
 * must change when it does. The selected range is therefore part of the state that
 * is *rendered*, not a request parameter that is only read once: `state.range` is
 * the range the data on screen was cut with, and the page prints it in the coverage
 * panel so a reader can see which slice they are looking at.
 */
import { useCallback, useMemo, useState } from "react";
import { fetchLivePool } from "../../state/market-client.js";
import { cutoffFor } from "./candle-observations.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { MarketPoolRecord, MarketTrade } from "../../../../core/types/market-data.js";

export type TimeRange = {
  readonly name: string;
  /** How many hours back the slice reaches, or `null` for everything returned. */
  readonly hours: number | null;
};

/**
 * Ranges that the bridge's hourly OHLCV window can genuinely satisfy.
 *
 * 12h and 24h are slices of the ~48h window; "All available" shows everything
 * the response carried. Nothing here promises a window the API did not return.
 */
export const SUPPORTED_RANGES: readonly TimeRange[] = [
  { name: "Last 12 hours", hours: 12 },
  { name: "Last 24 hours", hours: 24 },
  { name: "All available (48h)", hours: null },
];

/** The default range, named once so the page and a test cannot disagree about it. */
export const DEFAULT_RANGE: TimeRange = SUPPORTED_RANGES[1]!;

export type HistoricalMarketDataState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly range: TimeRange }
  | {
      readonly status: "ready";
      readonly range: TimeRange;
      readonly ohlcv: readonly Candle[] | null;
      readonly ohlcvReason: string | null;
      /** Candles the response carried, before the range was applied. */
      readonly totalCandles: number | null;
      readonly trades: readonly MarketTrade[] | null;
      readonly tradesReason: string | null;
      readonly oldestTs: number | null;
      readonly newestTs: number | null;
      readonly freshnessAgeMs: number | null;
      readonly freshnessStatus: string;
      readonly completenessStatus: string;
      readonly completenessReason: string | null;
      readonly origin: string;
    }
  | { readonly status: "error"; readonly error: string };

export type HistoricalMarketData = {
  readonly state: HistoricalMarketDataState;
  readonly fetch: (range: TimeRange) => void;
};

/** Keeps candles at or after `cutoffTs`, preserving their original order. */
function sliceFrom(candles: readonly Candle[], cutoffTs: number): readonly Candle[] {
  return candles.filter((candle) => candle[0] >= cutoffTs);
}

/** The newest bucket in the series, or `null` for an empty one. */
function newestOf(candles: readonly Candle[] | null): number | null {
  if (candles === null || candles.length === 0) return null;
  return candles[candles.length - 1]![0];
}

/**
 * The candles this range keeps.
 *
 * The cutoff is measured from the newest bucket the response carried rather than
 * from "now", because a cached response would otherwise lose hours that are simply
 * older than the wall clock. A `null` cutoff means the range keeps everything.
 */
function rangeOf(candles: readonly Candle[] | null, range: TimeRange): readonly Candle[] | null {
  if (candles === null) return null;

  const cutoff = cutoffFor(newestOf(candles), range.hours);
  if (cutoff === null) return candles;

  return sliceFrom(candles, cutoff);
}

export function useHistoricalMarketData(poolAddress: string | null): HistoricalMarketData {
  const [state, setState] = useState<HistoricalMarketDataState>({ status: "idle" });

  const fetch = useCallback(
    async (range: TimeRange) => {
      if (!poolAddress) {
        setState({ status: "error", error: "A pool address is required." });
        return;
      }

      setState({ status: "loading", range });

      const result = await fetchLivePool(poolAddress);
      if (!result.ok) {
        setState({ status: "error", error: result.error });
        return;
      }

      setState(readyStateOf(result.data, range));
    },
    [poolAddress],
  );

  return useMemo(() => ({ state, fetch }), [state, fetch]);
}

/**
 * A successful response, as the ready state.
 *
 * Split out of the callback because the callback was one long chain of conditionals over the
 * bridge's optional fields, and a chain that long is where a `present ? value : null` pair
 * eventually gets written the wrong way round. Here each absence is handled once, in the field
 * it belongs to, and `rangeOf` owns the one decision about slicing.
 */
function readyStateOf(record: MarketPoolRecord, range: TimeRange): HistoricalMarketDataState {
  const allCandles = record.ohlcv.present ? record.ohlcv.value : null;
  const ohlcv = rangeOf(allCandles, range);

  return {
    status: "ready",
    range,
    ohlcv,
    ohlcvReason: record.ohlcv.present ? null : record.ohlcv.reason,
    totalCandles: allCandles === null ? null : allCandles.length,
    trades: record.trades.present ? record.trades.value : null,
    tradesReason: record.trades.present ? null : record.trades.reason,
    oldestTs: ohlcv && ohlcv.length > 0 ? ohlcv[0]![0] : null,
    newestTs: newestOf(ohlcv),
    freshnessAgeMs: record.freshness.ageMs,
    freshnessStatus: record.freshness.status,
    completenessStatus: record.completeness.status,
    completenessReason: record.completeness.reason,
    origin: record.origin,
  };
}
