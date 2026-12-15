/**
 * Historical Market Analysis for a pool the committed catalogue does not name.
 *
 * ## Why this is a second hook and not a branch in `useHistoricalMarketData`
 *
 * The two read different endpoints and report different coverage. The catalogue
 * path reads the *detail* record, which carries a fixed ~48h of hourly candles and
 * a few hours of trades, and its ranges are slices of that fixed window. This path
 * reads the *history* endpoint, which pages backwards over a caller-chosen window
 * and returns its own coverage object.
 *
 * Folding them into one hook would mean one state type with two disjoint sets of
 * fields, and every panel would have to ask which one it was looking at. Two hooks
 * and two state types keep each path's claims checkable on its own.
 *
 * ## Why this exists at all
 *
 * Before it, `HistoricalMarketAnalysisPage` refused every pool outside
 * `data/index.json` with a "not in the catalogue" page. That made registry
 * membership a gate on historical analysis — which it must not be. A pool Ambang
 * has never recorded still has candles, and the provider will serve them. What the
 * catalogue decides is whether *verified execution* may be recorded, and nothing
 * here executes anything.
 *
 * ## Why the coverage travels in the state
 *
 * A `day` request on a deep pool returned 183 rows spanning 182 days; a pool
 * created hours ago returned one row. Both are `present: true`. The coverage object
 * is the only thing that tells them apart, so it is carried into the state and
 * printed rather than being reduced to a candle count.
 */
import { useCallback, useMemo, useState } from "react";

import { fetchMarketHistory } from "../../state/market-client.js";
import type { HistoryPayload, MarketErrorKind } from "../../state/market-client.js";

/** The two timeframes the history endpoint was measured to serve over a useful span. */
export const LIVE_TIMEFRAMES = ["day", "hour"] as const;
export type LiveTimeframe = (typeof LIVE_TIMEFRAMES)[number];

/** Windows a reader may ask for, in days. Each is one bounded, metered read. */
export const LIVE_WINDOWS = [7, 30, 90, 365] as const;
export type LiveDays = (typeof LIVE_WINDOWS)[number];

/** The default window: a month is long enough to be history and short enough to be one page set. */
export const DEFAULT_DAYS: LiveDays = 30;
/** The default timeframe. Daily buckets, because a month of hourly is 720 rows. */
export const DEFAULT_TIMEFRAME: LiveTimeframe = "day";

export type LiveHistoryState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly timeframe: LiveTimeframe; readonly days: number }
  | { readonly status: "failed"; readonly error: string; readonly reason: MarketErrorKind }
  | {
      readonly status: "ready";
      readonly timeframe: LiveTimeframe;
      readonly days: number;
      readonly payload: HistoryPayload;
      readonly origin: "live" | "cached-live";
    };

export type LiveHistory = {
  readonly state: LiveHistoryState;
  readonly load: (timeframe: LiveTimeframe, days: LiveDays) => void;
};

/** A settled response as page state, separated so it can be asserted without React. */
export function liveHistoryStateFrom(
  timeframe: LiveTimeframe,
  days: number,
  result: Awaited<ReturnType<typeof fetchMarketHistory>>,
): Exclude<LiveHistoryState, { readonly status: "idle" } | { readonly status: "loading" }> {
  if (!result.ok) return { status: "failed", error: result.error, reason: result.kind };

  return { status: "ready", timeframe, days, payload: result.data, origin: result.origin };
}

export function useLiveHistory(poolAddress: string | null): LiveHistory {
  const [state, setState] = useState<LiveHistoryState>({ status: "idle" });

  const load = useCallback(
    (timeframe: LiveTimeframe, days: LiveDays) => {
      if (poolAddress === null) {
        setState({ status: "failed", error: "A pool address is required.", reason: "invalid" });
        return;
      }

      setState({ status: "loading", timeframe, days });
      void fetchMarketHistory(poolAddress, timeframe, days).then((result) => {
        setState(liveHistoryStateFrom(timeframe, days, result));
      });
    },
    [poolAddress],
  );

  return useMemo(() => ({ state, load }), [state, load]);
}
