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
 */

import { useCallback, useMemo, useState } from "react";
import { fetchLivePool } from "../../state/market-client.js";
import type { Candle } from "../../../core/types/candle.js";
import type { MarketTrade } from "../../../core/types/market-data.js";

export type TimeRange = {
  readonly name: string;
  readonly hours: number;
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
  { name: "All available", hours: 48 },
];

export type HistoricalMarketDataState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly range: TimeRange }
  | {
      readonly status: "ready";
      readonly range: TimeRange;
      readonly ohlcv: readonly Candle[] | null;
      readonly ohlcvReason: string | null;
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

      const record = result.data;

      const allCandles = record.ohlcv.present ? record.ohlcv.value : null;
      const trades = record.trades.present ? record.trades.value : null;

      // Newest timestamp present in the data anchors the time window, so a range
      // is measured against what the API actually returned, not against "now"
      // (which could differ if the response is cached).
      const newestCandle = allCandles && allCandles.length > 0
        ? allCandles[allCandles.length - 1]![0]
        : null;
      const cutoffTs = newestCandle !== null ? newestCandle - range.hours * 3600 : null;

      const ohlcv =
        allCandles && cutoffTs !== null ? sliceFrom(allCandles, cutoffTs) : allCandles;

      const oldestTs = ohlcv && ohlcv.length > 0 ? ohlcv[0]![0] : null;
      const newestTs = ohlcv && ohlcv.length > 0 ? ohlcv[ohlcv.length - 1]![0] : null;

      setState({
        status: "ready",
        range,
        ohlcv,
        ohlcvReason: record.ohlcv.present ? null : record.ohlcv.reason,
        trades,
        tradesReason: record.trades.present ? null : record.trades.reason,
        oldestTs,
        newestTs,
        freshnessAgeMs: record.freshness.ageMs,
        freshnessStatus: record.freshness.status,
        completenessStatus: record.completeness.status,
        completenessReason: record.completeness.reason,
        origin: record.origin,
      });
    },
    [poolAddress],
  );

  return useMemo(() => ({ state, fetch }), [state, fetch]);
}
