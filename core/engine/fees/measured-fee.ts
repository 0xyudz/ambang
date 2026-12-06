/**
 * The fee a range would actually have earned, measured from the trade tape.
 *
 * ## The question this answers, and why the model cannot
 *
 * `computeDailyFee` charges
 *
 * ```
 * fee_t = volumeUsd_t * feeTier * share * fractionInRange_t
 * ```
 *
 * where `fractionInRange_t` comes from the day's **candle span**. A day whose span
 * sits wholly outside the band contributes exactly zero, however much volume traded
 * inside it earlier. More importantly, even when the span *does* cross the band, the
 * model spreads time evenly across the span — so a day that spent most of its hours
 * inside the band but opened and closed outside is charged for a fraction of it.
 *
 * That is not a rounding error. Measured on PancakeSwap for 2026-12-03 at ±1%: the
 * model's fraction was **0.6793**, while **98.74%** of the recorded volume actually
 * traded inside the band. The band's lower edge cut the day's span, and the overlap
 * credited 68% of a day whose trades were almost entirely inside.
 *
 * So the model's fee is not wrong by a few percent on a tight range. On a day that
 * crossed a bound it can be wrong by a third or more, and the sign depends on which
 * bound was crossed — see the two recorded days, which err in opposite directions.
 *
 * ## Why this reports a lower bound and says so
 *
 * The tape is a prefix: one Orca day needs more pages than the per-run quota
 * allows, so the recorded file covers part of the day. `complete` is carried on the
 * tape and on the measurement, and the copy says "at least" whenever it is false.
 * A measured number that quietly understated itself would be the same class of
 * error as the close-based model overstating itself, so the bound is explicit.
 *
 * ## Why the fee is `volume * feeTier * share` and nothing else
 *
 * The tape already says which trades happened inside the band, so `fractionInRange`
 * is not applied — it has been *measured* rather than estimated, and applying it
 * again would double-count. `share` still applies: the position owns a fraction of
 * the pool's liquidity, and the tape does not say whose liquidity filled each trade.
 */
import type { Tape } from "../../types/tape.js";
import type { TapeMeasurement } from "../../types/fee-audit.js";
import { tapeCoverage } from "../tape/tape-coverage.js";
import type { TapeCoverage } from "../tape/tape-coverage.js";

export type MeasuredFeeInput = {
  readonly tape: Tape;
  /** The position's lower bound, in quote-per-base USD. */
  readonly lower: number;
  /** The position's upper bound. */
  readonly upper: number;
  /** The position's share of the pool's liquidity, in `[0, 1]`. */
  readonly share: number;
  /** The fee tier as a fraction, e.g. `0.0025`. */
  readonly feeTier: number;
};

/** The measurement shape is owned by `core/types` so the copy can name it. */
export type MeasuredFee = TapeMeasurement;

/**
 * Volume inside `[lower, upper]`, read out of the histogram.
 *
 * A bucket that straddles a bound is counted **only when it lies wholly inside**.
 * Splitting it proportionally would invent a price distribution inside the bucket,
 * and the buckets are a ten-thousandth of the day's open, so the choice moves the
 * answer by far less than the prefix does. Refusing to guess is also the rule the
 * rest of the product follows.
 */
export function volumeInBand(tape: Tape, lower: number, upper: number): number {
  assertBounds(lower, upper);
  const { minPrice, bucketPrice, volumes } = tape.histogram;

  let total = 0;
  for (let index = 0; index < volumes.length; index += 1) {
    const bucketLow = minPrice + index * bucketPrice;
    const bucketHigh = bucketLow + bucketPrice;
    if (bucketLow >= lower && bucketHigh <= upper) total += volumes[index] ?? 0;
  }
  return total;
}

/**
 * The measured fee, or `null` when the tape cannot support one.
 *
 * `null` rather than a zero: a band that contains no bucket is a band the tape has
 * no evidence about, and reporting `$0` would be a measurement where there was
 * none. That case is real for a very tight band on a day the price moved away
 * immediately.
 */
export function measuredFee(input: MeasuredFeeInput): MeasuredFee | null {
  assertBounds(input.lower, input.upper);
  assertShare(input.share);
  assertFeeTier(input.feeTier);

  const recordedVolume = sum(input.tape.histogram.volumes);
  if (recordedVolume <= 0) return null;

  const volumeInBandUsd = volumeInBand(input.tape, input.lower, input.upper);

  return {
    volumeInBandUsd,
    volumeInBandShare: volumeInBandUsd / recordedVolume,
    feeUsd: volumeInBandUsd * input.feeTier * input.share,
    coverage: coverageOf(input.tape, recordedVolume),
    complete: input.tape.complete,
  };
}

/**
 * The coverage, with its cause.
 *
 * This used to be `recordedVolume / candleVolume` inline, which produced a bare
 * ratio of `1.000367` on the complete PancakeSwap tape and left the copy with no
 * way to say why. `tapeCoverage` names the cause — a prefix, or the ordinary
 * disagreement between two measurement pipelines — and reports the excess rather
 * than clamping it into a number that cannot exist.
 */
function coverageOf(tape: Tape, recordedVolume: number): TapeCoverage {
  return tapeCoverage({
    tapeVolumeUsd: recordedVolume,
    candleVolumeUsd: tape.candle.volumeUsd,
    complete: tape.complete,
  });
}

function sum(values: readonly number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function assertBounds(lower: number, upper: number): void {
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower <= 0 || upper <= lower) {
    throw new RangeError(
      `measuredFee: bounds must be finite, positive and increasing, got [${lower}, ${upper}].`,
    );
  }
}

function assertShare(share: number): void {
  if (!Number.isFinite(share) || share <= 0 || share > 1) {
    throw new RangeError(`measuredFee: share must be in (0, 1], got ${share}.`);
  }
}

function assertFeeTier(feeTier: number): void {
  if (!Number.isFinite(feeTier) || feeTier < 0 || feeTier >= 1) {
    throw new RangeError(`measuredFee: feeTier must be in [0, 1), got ${feeTier}.`);
  }
}
