/**
 * The tape's price histogram, reduced to bars a reader can count.
 *
 * ## Why the recorded buckets are grouped rather than drawn one each
 *
 * A recording buckets at a ten-thousandth of the day's opening price, so a volatile day
 * carries over a thousand buckets: the Orca SOL/USDC tape for 2026-12-03 has **1217**. Drawn
 * one each in a 664-unit plot they are 0.5 units wide — a comb, not a distribution.
 *
 * Grouping adjacent buckets **sums them**, which is exact: no bucket is split, none is
 * interpolated, and the group's edges are the recording's own edges. The alternative — a
 * smoothed or fitted curve — would draw a shape the tape never measured. Every bar therefore
 * states a quantity that was recorded, and the caption says how many of the file's buckets it
 * holds.
 *
 * ## Why the plot is total over a degenerate tape
 *
 * A tape whose `volumes` array is empty is a recording that kept no volume, and a plot
 * function that threw would replace the screen's own sentence about that with a crash. The
 * empty plot's domains are `0..1` so the axis has something to draw; the page does not render
 * it, because "no volume was recorded" is a sentence, not a chart.
 */
import type { TapeHistogram } from "../../../../../core/types/tape.js";

/** One drawn bar: a run of consecutive recorded buckets, and the volume they sum to. */
export type VolumeBin = {
  readonly from: number;
  readonly to: number;
  readonly volumeUsd: number;
  /** How many of the recording's own buckets this bar holds. */
  readonly buckets: number;
};

export type VolumePlot = {
  readonly bins: readonly VolumeBin[];
  /** The price span the recording covers, in quote-per-base USD. */
  readonly valueDomain: { readonly min: number; readonly max: number };
  /** Zero to the tallest bar, because a bar is a quantity measured from zero. */
  readonly volumeDomain: { readonly min: number; readonly max: number };
  /** The recording's own bucket count, so the caption can name what was grouped. */
  readonly bucketCount: number;
  /**
   * The recording's own price quantum, so the axis can print at the resolution it measured.
   *
   * `0` on the empty plot, which has no recording and therefore no resolution: a caller that
   * sees it must fall back to a general price format rather than pretend to a precision.
   */
  readonly bucketPrice: number;
};

/** How many bars to aim for. Enough shape to read, few enough to see the gaps. */
export const TARGET_BARS = 60;

/**
 * The bars, their price span and their volume span.
 *
 * `target` is a request rather than a promise, exactly as `niceTicks` is: the grouping is a
 * whole number of buckets, so the answer is `ceil(count / target)` buckets per bar and the
 * bar count lands at or below the request.
 */
export function volumePlot(histogram: TapeHistogram, target: number = TARGET_BARS): VolumePlot {
  assertTarget(target);

  const { minPrice, bucketPrice, volumes } = histogram;
  if (volumes.length === 0 || !(bucketPrice > 0)) return EMPTY_PLOT;

  const step = Math.ceil(volumes.length / target);
  const bins: VolumeBin[] = [];

  for (let start = 0; start < volumes.length; start += step) {
    const end = Math.min(volumes.length, start + step);
    bins.push({
      from: minPrice + start * bucketPrice,
      to: minPrice + end * bucketPrice,
      volumeUsd: sumRange(volumes, start, end),
      buckets: end - start,
    });
  }

  const peak = bins.reduce((max, bin) => Math.max(max, bin.volumeUsd), 0);

  return {
    bins,
    valueDomain: { min: minPrice, max: minPrice + volumes.length * bucketPrice },
    volumeDomain: { min: 0, max: peak > 0 ? peak : 1 },
    bucketCount: volumes.length,
    bucketPrice,
  };
}

const EMPTY_PLOT: VolumePlot = {
  bins: [],
  valueDomain: { min: 0, max: 1 },
  volumeDomain: { min: 0, max: 1 },
  bucketCount: 0,
  bucketPrice: 0,
};

function sumRange(volumes: readonly number[], start: number, end: number): number {
  let total = 0;
  for (let index = start; index < end; index += 1) total += volumes[index] ?? 0;

  return total;
}

function assertTarget(target: number): void {
  if (!Number.isInteger(target) || target < 1) {
    throw new RangeError(`volumePlot: target must be a positive integer, got ${String(target)}.`);
  }
}
