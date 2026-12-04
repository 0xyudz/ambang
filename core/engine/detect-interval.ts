/**
 * Which interval a series of candles actually is, measured from the candles.
 *
 * ## Why this is measured rather than declared
 *
 * The obvious alternative is a field on the input: `simulate({ interval: "hour" })`.
 * That would let a caller pass `"hour"` with daily candles, and every label built
 * from it would then be wrong in a way no test could catch without also re-deriving
 * the interval — which is this module. A series that states its own resolution can
 * be wrong about itself; a series that is measured cannot.
 *
 * ## Why the median gap and not the first gap
 *
 * Real series have holes. The committed PancakeSwap snapshot has gaps of one, two
 * and three days, so any rule that reads one gap is at the mercy of which one it
 * read. The median survives up to half the series being irregular, and an
 * irregular daily series still has a median gap of a day.
 *
 * ## Why the threshold sits at half a day
 *
 * The gap is either roughly an hour or roughly a day, and the threshold only has to
 * separate those two populations. Half a day is the midpoint, so a daily series
 * with holes (2x, 3x a day) stays `day` and an hourly series with holes (2x, 3x an
 * hour) stays `hour`. Choosing a threshold near either population would make the
 * answer depend on how holey the window happened to be.
 */
import type { Candle } from "../types/candle.js";
import type { SeriesInterval } from "../types/series-interval.js";

/** Gaps at or above this are daily candles; below it, hourly. Twelve hours. */
const INTERVAL_GAP_THRESHOLD_SECONDS = 43_200;

/**
 * The interval, or `null` when the series is too short to tell.
 *
 * `null` is not "day". One candle has no gap to measure, and guessing would make
 * this module the thing it exists to replace. Callers decide what to do with an
 * unknown interval; `simulate` states its own choice and why.
 */
export function detectInterval(candles: readonly Candle[]): SeriesInterval | null {
  const gaps = positiveGaps(candles);
  if (gaps.length === 0) return null;

  const median = medianOf(gaps);
  return median >= INTERVAL_GAP_THRESHOLD_SECONDS ? "day" : "hour";
}

/**
 * Gaps between consecutive timestamps, ignoring anything not strictly positive.
 *
 * A repeated or backwards timestamp is a data defect the mapper already rejects,
 * but this function is also reachable from tests and from a hand-built series, so
 * it filters rather than trusting. A zero gap would drag the median to zero and
 * report `hour` for a daily series.
 */
function positiveGaps(candles: readonly Candle[]): readonly number[] {
  const gaps: number[] = [];

  for (let index = 1; index < candles.length; index += 1) {
    const gap = candles[index]![0] - candles[index - 1]![0];
    if (gap > 0) gaps.push(gap);
  }

  return gaps;
}

/**
 * Median of a non-empty list, averaging the middle pair for an even count.
 *
 * Sorts a copy: the caller's array order is not this function's to change.
 */
function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle]!;

  return (sorted[middle - 1]! + sorted[middle]!) / 2;
}
