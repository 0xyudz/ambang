/**
 * Fee revenue for one day, and for a series of days.
 *
 * ```
 * fee_t = volumeUsd_t * feeTier * share * fractionInRange_t
 * ```
 *
 * Four factors, each of which can independently be zero, and the product is then
 * exactly zero rather than approximately zero. That matters because "no fees"
 * and "a very small fee" lead to different verdicts, and a residue of `1e-18`
 * would let a position that never earned anything clear a `fee > 0` check.
 *
 * ## What this does not model
 *
 * Volume is taken from the snapshot as recorded. It is **not** projected from
 * TVL, from the range width, or from anything else — a wider range captures more
 * volume per day but also competes with more liquidity for it, and no model of
 * that trade-off can be calibrated from daily candles. Guessing it would put a
 * number on screen that nothing supports.
 *
 * The consequence is that the fee figure is a historical average applied to
 * today's share, and the UI must say so. `sensitivity-band.ts` handles the TVL
 * half of that uncertainty; the volume half is not modelled at all.
 */
import type { Candle } from "../../types/candle.js";
import type { Bounds } from "../range/bounds.js";
import { fractionInRange } from "../range/fraction-in-range.js";

export type DailyFeeInput = {
  readonly volumeUsd: number;
  readonly feeTier: number;
  readonly share: number;
  readonly fractionInRange: number;
};

export type FeeSeriesParams = {
  readonly feeTier: number;
  readonly share: number;
};

export type FeeSeries = {
  readonly total: number;
  readonly daily: readonly number[];
};

/**
 * Fee earned on one day.
 *
 * `fractionInRange` scales the day's volume because a position outside its range
 * earns nothing while it is out — the liquidity is not merely mispriced, it is
 * inactive. That is the whole reason range width trades off against fee capture.
 */
export function computeDailyFee(input: DailyFeeInput): number {
  assertFactors(input);

  return input.volumeUsd * input.feeTier * input.share * input.fractionInRange;
}

/**
 * Fee earned per day across a series, plus the total.
 *
 * The daily array is returned alongside the total rather than recomputed by the
 * caller: the chart needs the per-day values and the summary needs the sum, and
 * deriving one from the other twice is how the two drift apart.
 *
 * An empty series gives `total: 0` with an empty `daily`. Unlike
 * `fractionInRangeSeries`, this is not `null`: summing nothing is genuinely zero,
 * and the caller already knows the window was empty because `daily.length === 0`.
 */
export function computeFeeSeries(
  candles: readonly Candle[],
  params: FeeSeriesParams,
  bounds: Bounds,
): FeeSeries {
  const daily: number[] = [];
  let total = 0;

  for (const candle of candles) {
    const fee = computeDailyFee({
      volumeUsd: candle[5],
      feeTier: params.feeTier,
      share: params.share,
      fractionInRange: fractionInRange(candle, bounds),
    });
    daily.push(fee);
    total += fee;
  }

  return { total, daily };
}

/**
 * Every factor is a non-negative finite number, and the fraction is at most 1.
 *
 * Zero is allowed because it is a real measurement: a day with no volume earns
 * no fee, and a position outside its range earns no fee. Negative or non-finite
 * values are not measurements, so they throw.
 *
 * `fractionInRange > 1` also throws. It is not a fraction at that point, and it
 * would mean the position earned more than the day's entire volume supports —
 * always a caller bug, never a measurement. `fractionInRange` clamps its own
 * output to `[0, 1]`, so a value above 1 arriving here means someone bypassed it.
 */
function assertFactors(input: DailyFeeInput): void {
  const factors: readonly (readonly [string, number])[] = [
    ["volumeUsd", input.volumeUsd],
    ["feeTier", input.feeTier],
    ["share", input.share],
    ["fractionInRange", input.fractionInRange],
  ];

  for (const [name, value] of factors) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(
        `computeDailyFee: ${name} must be a non-negative finite number, got ${String(value)}.`,
      );
    }
  }

  if (input.fractionInRange > 1) {
    throw new RangeError(
      `computeDailyFee: fractionInRange must be at most 1, got ${String(input.fractionInRange)}.`,
    );
  }
}
