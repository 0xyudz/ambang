/**
 * What the range curve actually shows, in words the data supports.
 *
 * ## Why the headline is computed and not written
 *
 * The brief expects a demo moment: tight ranges earn more per dollar, exits get
 * priced, and the best width moves outward once costs are counted. On every
 * committed snapshot that does not happen — `netUsd` rises at every step and the
 * optimum is the widest width, with costs and without. So a hardcoded headline
 * saying "costs shift the best width outward by 8 points" would be a fabrication
 * printed in the largest type on the screen, and it would survive every test
 * because it is a string literal.
 *
 * Everything here is derived from the two curves. When the two optima coincide the
 * shift sentence says they coincide; when the curve never stops rising the
 * best-width sentence says the best width is the widest one measured, which is a
 * fact about this model and not advice.
 *
 * ## The one honest shape claim: where it flattens
 *
 * A monotone curve cannot say "wider is better" — `core/engine/curve/range-curve.ts`
 * documents why (the model has no width term in the pool share, because tick-level
 * liquidity is not in the API). What the curve *can* say is where extra width stops
 * buying anything: the width at which the total rise is 90% complete. That is a
 * measurement of the drawing, and it is what a reader deciding between ±34% and
 * ±99% actually needs.
 */
import { formatPct, formatPctPoints } from "./pct.js";
import { formatUsd } from "./usd.js";
import type { Optimum } from "../engine/curve/find-optimum.js";
import type { CurvePoint } from "../engine/curve/range-curve.js";

export type CurveSummary = {
  readonly points: readonly CurvePoint[];
  /** `null` when the sweep produced no points, which is a state, not a zero. */
  readonly optimum: Optimum | null;
};

export type CurveFinding = {
  /** What the costs-off curve peaks at, and how sharp that peak is. */
  readonly withoutCosts: string;
  readonly withCosts: string;
  /** Whether counting costs moved the best width, stated either way. */
  readonly shift: string;
  /** Where the curve stops buying anything. Measured, never assumed. */
  readonly flatten: string;
};

/** The share of the total rise that counts as "the curve has flattened". */
export const FLATTEN_SHARE = 0.9;

export function curveFinding(input: {
  readonly withoutCosts: CurveSummary;
  readonly withCosts: CurveSummary;
  readonly plateauTolerance: number;
}): CurveFinding {
  return {
    withoutCosts: bestWidthSentence("Without costs", input.withoutCosts, input.plateauTolerance),
    withCosts: bestWidthSentence("With costs", input.withCosts, input.plateauTolerance),
    shift: shiftSentence(input.withoutCosts.optimum, input.withCosts.optimum),
    flatten: flattenSentence(input.withCosts.points),
  };
}

/**
 * One curve's peak, described by its shape rather than only by its number.
 *
 * The three branches are the three shapes a sweep can have. Reporting `±99%` with
 * no further word would let a reader hear "the model recommends 99%", when the
 * truth is that the model never prefers anything else — there is no interior peak
 * to recommend from.
 */
function bestWidthSentence(
  label: string,
  curve: CurveSummary,
  plateauTolerance: number,
): string {
  const { points, optimum } = curve;
  if (optimum === null || points.length === 0) {
    return `${label}, the sweep produced no measurable width.`;
  }

  return peakPhrase(label, points, optimum) + plateauPhrase(optimum, plateauTolerance);
}

/**
 * Which end of the curve the peak is at, when it is at an end.
 *
 * A monotone sweep has no interior maximum, so naming one width as "the best" would
 * imply a choice the model never made. The shape is stated instead: the curve rises
 * at every step, so the best measured width is the widest one.
 */
function peakPhrase(label: string, points: readonly CurvePoint[], optimum: Optimum): string {
  const first = points[0]!;
  const last = points[points.length - 1]!;

  if (isNonDecreasing(points) && optimum.widthPct === last.widthPct) {
    return `${label}, net rises at every step, so the best width is the widest one measured, ±${formatPctPoints(last.widthPct, 0)}.`;
  }
  if (isNonIncreasing(points) && optimum.widthPct === first.widthPct) {
    return `${label}, net falls at every step, so the best width is the narrowest one measured, ±${formatPctPoints(first.widthPct, 0)}.`;
  }

  return (
    `${label}, the best width is ±${formatPctPoints(optimum.widthPct, 0)} ` +
    `at ${formatUsd(optimum.netUsd)}.`
  );
}

/**
 * How much of the peak survives a step to either side.
 *
 * A `null` plateau means the peak is a single width — the neighbours fall outside
 * tolerance — and that is worth saying, because it is the only case where the
 * exact number means anything.
 */
function plateauPhrase(optimum: Optimum, plateauTolerance: number): string {
  if (optimum.plateau === null) {
    return " No neighbouring width lands within the plateau tolerance, so the peak is a single step.";
  }

  return (
    ` Every width from ±${formatPctPoints(optimum.plateau.from, 0)} to ` +
    `±${formatPctPoints(optimum.plateau.to, 0)} lands within ` +
    `${formatPct(plateauTolerance, 0)} of that.`
  );
}

/**
 * Whether counting costs moved the best width, in either direction.
 *
 * An absent optimum on one side is not "no shift": it means the comparison could
 * not be made, and saying so is the difference between a finding and a guess.
 */
function shiftSentence(withoutCosts: Optimum | null, withCosts: Optimum | null): string {
  if (withoutCosts === null || withCosts === null) {
    return "The best width could not be compared, because one of the sweeps produced no points.";
  }
  if (withoutCosts.widthPct === withCosts.widthPct) {
    return "Costs do not move the best width on this data.";
  }

  const delta = withCosts.widthPct - withoutCosts.widthPct;
  const direction = delta > 0 ? "wider" : "narrower";

  return (
    `Costs move the best width from ±${formatPctPoints(withoutCosts.widthPct, 0)} ` +
    `to ±${formatPctPoints(withCosts.widthPct, 0)}, ` +
    `${formatPctPoints(Math.abs(delta), 0)} ${direction}.`
  );
}

/**
 * The width at which the rise is `FLATTEN_SHARE` complete.
 *
 * `null` when the curve does not rise, because "90% of the rise" is not a width
 * when there is no rise to measure. The caller renders the sentence it gets; a
 * fabricated flat point would be the same class of error as a fabricated optimum.
 */
function flattenWidth(points: readonly CurvePoint[]): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return null;

  const gain = last.netUsd - first.netUsd;
  if (!(gain > 0)) return null;

  const target = first.netUsd + gain * FLATTEN_SHARE;
  const reached = points.find((point) => point.netUsd >= target);

  return reached === undefined ? null : reached.widthPct;
}

function flattenSentence(points: readonly CurvePoint[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    return "The sweep produced no points, so there is no shape to report.";
  }

  const width = flattenWidth(points);
  if (width === null) {
    return "With costs included the curve does not rise across the sweep, so there is no flat point to report.";
  }

  const share = formatPct(FLATTEN_SHARE, 0);
  const from = formatPctPoints(first.widthPct, 0);
  const to = formatPctPoints(last.widthPct, 0);

  if (width === last.widthPct) {
    return (
      `With costs included, the rise is spread evenly across the whole sweep: ${share} of it ` +
      `arrives only at the widest width, ±${to}.`
    );
  }

  return (
    `With costs included, ${share} of the rise from ±${from} to ±${to} is already there ` +
    `by ±${formatPctPoints(width, 0)}.`
  );
}

function isNonDecreasing(points: readonly CurvePoint[]): boolean {
  return points.every((point, index) => index === 0 || point.netUsd >= points[index - 1]!.netUsd);
}

function isNonIncreasing(points: readonly CurvePoint[]): boolean {
  return points.every((point, index) => index === 0 || point.netUsd <= points[index - 1]!.netUsd);
}
