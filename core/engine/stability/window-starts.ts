/**
 * Every starting point a period length can be measured from.
 *
 * ## Why this is exhaustive and not a sample
 *
 * An earlier version sampled starting points with an even stride to keep the grid
 * under a few hundred milliseconds. The measured consequence was that the
 * published width moved with the sampling budget: at a budget of 20 windows
 * Raydium's answer was ±30%, at 40 it was ±20%, at 60 and above it was ±15%.
 *
 * A number that changes when the sampler changes is not a property of the pool,
 * it is a property of the sampler — the same failure that made "break-even width"
 * unpublishable. So the grid reads every window. It is affordable: the full six-pool
 * grid is 1,879 ms, and the worst single pool is 1,118 ms for 26,620 simulations.
 *
 * ## Why the cost is paid per row rather than in one call
 *
 * The screen computes one width at a time and renders as each arrives. That keeps
 * the longest synchronous block to about a tenth of a second instead of a full
 * second, so the loading state is a real state the reader can see rather than a
 * frozen tab.
 *
 * ## Why "a window" includes its own entry candle
 *
 * `simulate` slices `[0, lookbackDays)` from the candles it is handed, and takes
 * the entry price from the first candle it keeps. Handing it exactly `windowDays`
 * candles makes the entry price the first candle's close and the window exactly as
 * long as its label says. A window that started at the entry and excluded it would
 * be off by one day and would need `windowDays + 1` candles.
 */
import type { Candle } from "../../types/candle.js";

/** One starting point, as an index into the candle array. */
export type WindowStart = {
  readonly index: number;
  readonly ts: number;
};

export function enumerateWindowStarts(
  candles: readonly Candle[],
  windowDays: number,
): readonly WindowStart[] {
  if (!Number.isInteger(windowDays) || windowDays <= 0) {
    throw new RangeError(`windowDays must be a positive integer, got ${String(windowDays)}.`);
  }

  const available = candles.length - windowDays + 1;
  if (available < 1) return [];

  const starts: WindowStart[] = [];
  for (let index = 0; index < available; index += 1) {
    starts.push({ index, ts: candles[index]![0] });
  }

  return starts;
}
