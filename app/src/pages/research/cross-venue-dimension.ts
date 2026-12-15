/**
 * Comparing one dimension (unit, window) across every side of a metric.
 *
 * ## Why a dimension is compared in three outcomes and not two
 *
 * The earlier version asked `agreeOn(...)` and got back `null` for *two* different
 * situations: the values genuinely differ, and one of the values is missing. Those are not
 * the same finding and they do not call for the same sentence. Collapsing them meant a
 * metric whose window was simply unrecorded on both sides was reported as
 * `The pools observe different windows (unspecified vs unspecified)` — a disagreement
 * asserted between two absences.
 *
 * So each dimension resolves to exactly one of three states:
 *
 *   - `AGREE` — every side supplied a non-null value and they are all equal.
 *   - `DISAGREE` — every side supplied a non-null value and they are not all equal.
 *   - `UNKNOWN` — at least one side supplied nothing, so the dimension is undecided.
 *
 * **Two nulls are `UNKNOWN`, never `AGREE`.** Absence on both sides is the *least* evidence
 * a comparison can have; treating it as agreement would manufacture comparability out of
 * nothing.
 *
 * ## Why a dimension can still be left out
 *
 * A metric may omit a dimension only through an explicit domain contract declared by the
 * reader that produced it — `WINDOW_NOT_APPLICABLE` for a figure that has no period at all.
 * That contract is a property of the metric, never an inference this module draws from a
 * generic null. Unit has no such contract: a figure with no unit is not a measurement this
 * module can place against another, so a missing unit is always `UNKNOWN`.
 *
 * ## Why this is a separate module from `cross-venue-comparison.ts`
 *
 * Identity, availability and coverage are questions about the *row*; unit and window are
 * questions about a *dimension* of it. Keeping them apart means the dimension rule — the
 * one with the null semantics that caused the defect — can be read and tested on its own.
 */
import { METRIC_LABELS } from "./cross-venue-metric-keys.js";
import type { ComparableMetric } from "./cross-venue-comparability.js";
import type { MetricKey } from "./cross-venue-metric-keys.js";
import type { ObservedMetric } from "./cross-venue-metric-shape.js";

/**
 * The outcome of comparing one dimension across every side.
 *
 * `DISAGREE` is a measurement about the pools; `UNKNOWN` is a statement about our evidence.
 */
export type DimensionOutcome = "AGREE" | "DISAGREE" | "UNKNOWN";

/**
 * Compare one dimension of the readings, where a null is missing evidence.
 *
 * Returns `UNKNOWN` the moment any side is null — including when *all* sides are null. An
 * all-null dimension is the weakest possible evidence, so it can never be `AGREE`; the
 * caller may only treat it as satisfied when the metric's own domain contract excluded the
 * dimension before this function was reached.
 */
export function compareDimension(values: readonly (string | null)[]): DimensionOutcome {
  if (values.length === 0) return "UNKNOWN";
  if (values.some((value) => value === null)) return "UNKNOWN";

  const known = values as readonly string[];
  return known.every((value) => value === known[0]) ? "AGREE" : "DISAGREE";
}

/**
 * The window dimension of a reading: a comparable token, or `null` for missing evidence.
 *
 * Three states must not collapse into two. A figure with a stated period yields its label;
 * a figure that covers a period the source did not name is `WINDOW_UNSTATED`, which is
 * *missing evidence* and yields `null` so the dimension is undecided; a figure that has no
 * period at all is a *declared* absence, which yields a token rather than `null` so that
 * mixing it with a stated window is reported as the mismatch it is instead of as a gap in
 * our records.
 */
function windowToken(reading: ObservedMetric): string | null {
  if (reading.window.kind === "observed") return reading.window.label;
  if (reading.window.kind === "not-applicable") return NO_WINDOW_TOKEN;
  return null;
}

/**
 * The token a reading with no period at all contributes.
 *
 * It is never printed alone — a row where every side declares no window is excluded before
 * the comparison — but it must be distinct from a real window label so a mixed row cannot
 * read as agreement.
 */
const NO_WINDOW_TOKEN = "no window";

/** Whether a reading declares that the window dimension does not apply to it. */
function hasNoWindow(reading: ObservedMetric): boolean {
  return reading.window.kind === "not-applicable";
}

/** The sentence for a dimension whose sides supplied different values. */
function disagreeingReason(field: "unit" | "window", values: readonly string[]): string {
  return field === "unit"
    ? `The pools report this in different units (${values.join(" vs ")}).`
    : `The pools observe different windows (${values.join(" vs ")}).`;
}

/** The sentence for a dimension the evidence cannot decide. */
function unknownReason(field: "unit" | "window"): string {
  return field === "unit"
    ? "At least one pool did not record the unit this figure is quoted in, so the figures cannot be shown to be the same measurement."
    : "At least one pool did not record the period this figure covers, so the figures cannot be shown to cover the same window.";
}

/**
 * The verdict when a dimension is undecided, or `null` when it is satisfied.
 *
 * A `DISAGREE` is reported as `not-comparable`; an `UNKNOWN` is reported as
 * `insufficient-data`, because nothing about the pools is being claimed — the evidence to
 * decide the question is what is missing. Keeping the two apart is the whole point: a
 * reader told the pools disagree will act on a finding, and there is no finding here.
 */
function dimensionFailure(
  key: MetricKey,
  field: "unit" | "window",
  outcome: DimensionOutcome,
  values: readonly string[],
): ComparableMetric | null {
  if (outcome === "AGREE") return null;

  const label = METRIC_LABELS[key];
  if (outcome === "DISAGREE") {
    return {
      label,
      comparability: "not-comparable",
      reason: disagreeingReason(field, values),
      value: null,
    };
  }

  return { label, comparability: "insufficient-data", reason: unknownReason(field), value: null };
}

/** The non-null values, for the sentence that names them. */
function knownValues(values: readonly (string | null)[]): readonly string[] {
  return values.filter((value) => value !== null) as readonly string[];
}

/**
 * Compare the unit dimension across the present readings.
 *
 * Unit is mandatory: a figure with no unit is not a measurement this module can place
 * against another, so a missing unit is `UNKNOWN` and never an excluded dimension.
 */
export function compareUnits(
  key: MetricKey,
  present: readonly ObservedMetric[],
): ComparableMetric | null {
  const values = present.map((reading) => reading.unit);
  return dimensionFailure(key, "unit", compareDimension(values), knownValues(values));
}

/**
 * Compare the window dimension across the present readings.
 *
 * The dimension is dropped only when *every* present reading declares it not applicable. A
 * mix of "no window" and "some window" is a genuine disagreement about what the figure
 * measures, so it is compared rather than skipped — and a mix of "no window" and "window
 * unrecorded" is `UNKNOWN`, because one side has an opinion and the other does not.
 */
export function compareWindows(
  key: MetricKey,
  present: readonly ObservedMetric[],
): ComparableMetric | null {
  if (present.every(hasNoWindow)) return null;

  const values = present.map(windowToken);
  return dimensionFailure(key, "window", compareDimension(values), knownValues(values));
}
