/**
 * The fee audit, as data, in the layer that may describe it.
 *
 * ## Why this shape lives in `core/types` and not in `application/`
 *
 * The sentences that explain the audit are in `core/format/`, and `core/` may not
 * import from `application/`. So the *result* shape is a core type and the use case
 * returns it. That is not a workaround: a fee audit is a pure description of two
 * numbers and a band, which is exactly what belongs in `core/types`.
 *
 * ## Why the estimate and the measurement are separate fields
 *
 * The estimate is what the card already showed; the measurement is the correction.
 * Keeping them apart means the copy can print both without re-deriving either, and
 * a reader can check the gap by hand from the two figures.
 *
 * ## Why coverage is a `TapeCoverage` and not a number
 *
 * The ratio of tape volume to candle volume can exceed 1, and it did: the complete
 * PancakeSwap tape measured `1.000367`, which is not a quantity of a day that can
 * exist. A bare number leaves the copy with two bad options — print an impossible
 * percentage, or clamp it and hide which of three causes produced the excess. The
 * structured reading carries the ratio, the clamped value, the excess and a named
 * cause, so the sentence can say what actually happened.
 */
import type { FeeGap } from "../engine/fees/fee-gap.js";
import type { TapeCoverage } from "../engine/tape/tape-coverage.js";

/** Why an audit could not be produced. Each is a fact, not a failure. */
export type FeeAuditUnavailable =
  /** No tape was recorded for this pool and day. */
  | "no-tape"
  /** The tape is present but no bucket lies wholly inside this band. */
  | "no-volume-in-band"
  /** The position's share could not be derived from the TVL. */
  | "no-share";

/**
 * What the tape measured, independent of what the model charged.
 *
 * `feeUsd` is a **lower bound** whenever `complete` is false, because the recorded
 * tape is a prefix of the day. `coverage` says how much of the day's candle volume
 * the tape actually saw and why the two figures differ, so the bound is checkable
 * rather than asserted.
 */
export type TapeMeasurement = {
  readonly volumeInBandUsd: number;
  readonly volumeInBandShare: number;
  readonly feeUsd: number;
  readonly coverage: TapeCoverage;
  readonly complete: boolean;
};

/** One day, two fees, and the band both describe. */
export type FeeAudit = {
  readonly kind: "audit";
  readonly gap: FeeGap;
  readonly measured: TapeMeasurement;
  /** The band's bounds in quote-per-base USD. */
  readonly lower: number;
  readonly upper: number;
  /** `YYYY-MM-DD`, the day the tape covers. */
  readonly day: string;
};

export type FeeAuditOutcome =
  | FeeAudit
  | { readonly kind: "unavailable"; readonly reason: FeeAuditUnavailable };
