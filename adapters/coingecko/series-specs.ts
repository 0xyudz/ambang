/**
 * The series a snapshot records, and the API timeframe that produces each.
 *
 * ## Why a table rather than a `timeframe` string on the snapshot
 *
 * `SnapshotSeries` used to be `{ day: Candle[] }`, which made "daily" a property
 * of the shape rather than a value. Adding an hourly series could then only be
 * done by adding a second key and hoping every reader noticed both. The table
 * below is the single place that says which intervals exist, so a reader that
 * wants "all of them" iterates it instead of naming keys.
 *
 * ## Why hourly is capped shorter than daily
 *
 * Measured live: `ohlcv/hour?limit=1000` returns exactly 1000 rows, which is
 * 41.7 days. There is no deeper hourly history behind a second page for the
 * pools sampled — the API's own cap is the binding constraint, the same way
 * `limit=1000` on the day timeframe returns roughly six months rather than 1000
 * days. The snapshot therefore records what exists and the UI states the limit
 * rather than implying the window can be widened.
 */
import type { SeriesInterval } from "../../core/types/series-interval.js";

export type SeriesSpec = {
  readonly interval: SeriesInterval;
  /** The `ohlcv/{timeframe}` path segment. */
  readonly timeframe: "day" | "hour";
  /** Row cap to request. The API's ceiling, not a preference. */
  readonly limit: number;
  /**
   * Seconds of history to page back to.
   *
   * For `day` this is the configured lookback. For `hour` it is the span the
   * 1000-row cap covers, so the window and the cap agree and neither is a
   * surprise to the other.
   */
  readonly maxPages: number;
};

/** Every interval a snapshot records. Order is the order they are fetched. */
export const SERIES_SPECS: readonly SeriesSpec[] = [
  { interval: "day", timeframe: "day", limit: 1000, maxPages: 6 },
  { interval: "hour", timeframe: "hour", limit: 1000, maxPages: 1 },
];

export function seriesSpecFor(interval: SeriesInterval): SeriesSpec {
  const spec = SERIES_SPECS.find((entry) => entry.interval === interval);
  if (spec === undefined) {
    throw new RangeError(`seriesSpecFor: no spec for interval ${String(interval)}.`);
  }
  return spec;
}
