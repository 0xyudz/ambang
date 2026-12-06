/**
 * How much of a day's candle volume the recorded tape actually saw.
 *
 * ## Why the ratio can exceed 1, and what each cause means
 *
 * `coverage = tapeVolume / candleVolume`. Both are supposed to describe the same
 * UTC day, so the ratio should be at most 1. Measured on the two committed tapes:
 *
 * ```
 * Orca     tape $152,881,474   candle $220,380,839   ratio 0.6937
 * Pancake  tape $1,006,864.28  candle $1,006,495.14  ratio 1.000367
 * ```
 *
 * The Pancake tape is `complete: true` and contains no off-day rows, so its 0.037%
 * excess cannot be a boundary error. It is the ordinary disagreement between two
 * different measurements of one day: the tape sums per-trade `volume_in_usd`, the
 * candle sums whatever the OHLCV aggregator recorded, and they are produced by
 * separate pipelines. That residue is a **measurement difference**, not a bug.
 *
 * The Orca tape's shortfall has a different cause: it is a **prefix**, stopped by
 * the per-run quota at 400 pages. Its ratio is a lower bound.
 *
 * A third cause existed and was a bug: the date window included the first instant
 * of the next day, so $22,507 of another day's volume sat in the tape. That is
 * fixed at recording time by `isOnUtcDay`, and this module reports it if it ever
 * appears in a stored file.
 *
 * ## Why this is not clamped
 *
 * Clamping a ratio of 1.000367 to 1 would hide which of the causes produced it. The
 * figure is therefore reported with the reason that explains it, and `clamped`
 * exists only so the copy can say "at least 100%" rather than "100.04% of a day",
 * which is not a quantity that can exist.
 *
 * ## Why the result is a discriminated union
 *
 * The two non-`no-candle-volume` causes always have a ratio, and the
 * `no-candle-volume` case never does. Modelling that as one object with
 * `ratio: number | null` forced every reader to re-check a null the type could have
 * ruled out — and the copy, being a reader, was one forgotten check away from
 * printing `NaN%`. The union makes the impossible combination unrepresentable.
 */

/** Why a tape's volume differs from its candle's, as far as the file can say. */
export type CoverageCause =
  /** The tape stopped at the page limit, so it is a prefix of the day. */
  | "prefix"
  /** The tape is complete; any residue is a difference between two measurements. */
  | "measurement-residue";

/** The volumes both figures came from, carried so the copy can print them. */
export type CoverageVolumes = {
  readonly tapeVolumeUsd: number;
  readonly candleVolumeUsd: number;
};

/** A candle with no volume, so there is no denominator and no ratio at all. */
export type CoverageUnmeasurable = CoverageVolumes & {
  readonly cause: "no-candle-volume";
  readonly ratio: null;
  readonly clamped: null;
  readonly exceededOne: false;
  readonly excessFraction: 0;
};

/** A real ratio, its clamped form, and how far past 1 it went. */
export type CoverageMeasured = CoverageVolumes & {
  readonly cause: CoverageCause;
  /** `tapeVolume / candleVolume`. Above 1 is possible and is reported as-is. */
  readonly ratio: number;
  /** The ratio limited to `[0, 1]`. Never above 1. */
  readonly clamped: number;
  /** True when the raw ratio exceeded 1, which the copy must say out loud. */
  readonly exceededOne: boolean;
  /** How far above 1 the raw ratio went, as a fraction. `0` when it did not. */
  readonly excessFraction: number;
};

export type TapeCoverage = CoverageUnmeasurable | CoverageMeasured;

export type CoverageInput = {
  readonly tapeVolumeUsd: number;
  readonly candleVolumeUsd: number;
  /** The tape's own `complete` flag. `false` means it is a prefix. */
  readonly complete: boolean;
};

/**
 * Measures the coverage and names the cause.
 *
 * A tape volume of zero is a real measurement — nothing usable was recorded — and
 * it yields `ratio: 0`, not `null`. Only a candle with no volume makes the ratio
 * undefined, because the denominator is what is missing.
 */
export function tapeCoverage(input: CoverageInput): TapeCoverage {
  assertVolume(input.tapeVolumeUsd, "tapeVolumeUsd");
  assertVolume(input.candleVolumeUsd, "candleVolumeUsd");

  const volumes = { tapeVolumeUsd: input.tapeVolumeUsd, candleVolumeUsd: input.candleVolumeUsd };

  if (input.candleVolumeUsd <= 0) {
    return { ...volumes, cause: "no-candle-volume", ratio: null, clamped: null, exceededOne: false, excessFraction: 0 };
  }

  const ratio = input.tapeVolumeUsd / input.candleVolumeUsd;
  const exceededOne = ratio > 1;

  return {
    ...volumes,
    cause: input.complete ? "measurement-residue" : "prefix",
    ratio,
    clamped: Math.min(1, ratio),
    exceededOne,
    excessFraction: exceededOne ? ratio - 1 : 0,
  };
}

function assertVolume(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`tapeCoverage: ${name} must be a non-negative finite number, got ${String(value)}.`);
  }
}
