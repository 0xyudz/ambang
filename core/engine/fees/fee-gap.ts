/**
 * The fee the model charged against the fee the tape says was earned.
 *
 * ## What the two numbers are
 *
 * The model's daily fee is `volumeUsd * feeTier * share * fractionInRange`, where
 * `fractionInRange` comes from the day's **close**. The measured fee is
 * `volumeInBand * feeTier * share`, where `volumeInBand` comes from the recorded
 * **trade tape**. Same position, same day, same tier and share — the only
 * difference is which price path was consulted.
 *
 * ## Why the comparison is stated as a bound
 *
 * A tape is often a prefix, so `measured` is a lower bound and `ratio` is a lower
 * bound on the true ratio. The gap therefore has one honest direction: it can be
 * reported as *at least* this large, and never as exact unless the tape is
 * complete. `complete` travels on the comparison so the copy can choose.
 *
 * ## Why a zero model fee is not treated as a division problem
 *
 * The most interesting case is exactly `estimated === 0` with `measured > 0`: the
 * model said the range earned nothing and the tape says it earned something. That
 * is not a ratio, it is a category difference, so `ratio` is `null` and the caller
 * describes it as "the model charged nothing" rather than as "infinite times".
 */
import type { MeasuredFee } from "./measured-fee.js";

export type FeeGapInput = {
  /** The fee the model charged for this day, from `Summary` or `computeDailyFee`. */
  readonly estimatedUsd: number;
  /** The fee the tape says the position earned. */
  readonly measured: MeasuredFee;
};

export type FeeGap = {
  readonly estimatedUsd: number;
  /** The measured fee. A lower bound whenever `complete` is false. */
  readonly measuredUsd: number;
  /** `measuredUsd - estimatedUsd`. Negative means the model overcharged. */
  readonly gapUsd: number;
  /**
   * `measuredUsd / estimatedUsd`, or `null` when the estimate is zero.
   *
   * `null` is a real state, not a missing value: it means the model charged
   * nothing, so no ratio exists. The copy branches on it.
   */
  readonly ratio: number | null;
  /** `false` means the tape is a prefix and `measuredUsd` is a lower bound. */
  readonly complete: boolean;
};

/**
 * Compares the two fees.
 *
 * A negative estimate is refused: a fee cannot be negative, and a caller passing
 * one has confused a cost for a fee. Clamping it to zero would hide that.
 */
export function feeGap(input: FeeGapInput): FeeGap {
  assertEstimate(input.estimatedUsd);

  const measuredUsd = input.measured.feeUsd;
  return {
    estimatedUsd: input.estimatedUsd,
    measuredUsd,
    gapUsd: measuredUsd - input.estimatedUsd,
    ratio: input.estimatedUsd > 0 ? measuredUsd / input.estimatedUsd : null,
    complete: input.measured.complete,
  };
}

function assertEstimate(estimatedUsd: number): void {
  if (!Number.isFinite(estimatedUsd) || estimatedUsd < 0) {
    throw new RangeError(
      `feeGap: the estimated fee must be finite and non-negative, got ${estimatedUsd}. ` +
        "A negative fee is a cost, not a fee.",
    );
  }
}
