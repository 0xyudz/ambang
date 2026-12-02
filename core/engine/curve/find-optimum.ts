/**
 * Picks the best width out of a curve, and says how precisely the model can pick it.
 *
 * Reporting `widthPct: 27` claims the model can tell 27 from 25. On a curve where
 * every width within a few percent of the peak is indistinguishable, it cannot —
 * the difference is smaller than the model's own error. So this returns a
 * **plateau** whenever several adjacent widths sit within `plateauTolerance` of
 * the best one, and a single width only when the peak is genuinely sharp.
 *
 * ## The tolerance is relative, not absolute
 *
 * `isWithin` compares `|net - best|` against `tolerance * |best|`. Absolute
 * tolerance would mean a $1,000 position and a $10 position share one plateau
 * width, which is not a property of the model — it is a property of the units.
 * Relative tolerance survives rescaling: doubling every point leaves the plateau
 * unchanged, which is asserted in the tests.
 *
 * `best = 0` degenerates to exact equality, because `tolerance * 0` is 0. That is
 * the honest answer: a curve that peaks at zero has no meaningful band around it.
 *
 * ## A plateau never spans a width nobody measured
 *
 * `computeRangeCurve` skips widths `simulate` refuses and counts them, so
 * `points` can contain a hole: widths 1, 2, 4, 5 with 3 missing. Expanding the
 * plateau by array index alone would then report `{ from: 1, to: 5 }` and claim
 * width 3 is indistinguishable from the peak — a claim about a measurement that
 * does not exist.
 *
 * So expansion stops when the gap between neighbouring widths stops matching the
 * sweep's own step. The plateau is a run of **measured** widths, and a hole ends
 * it.
 *
 * ## Why the work is split across four functions
 *
 * The `complexity` and `max-statements` guards are not decoration: the first draft
 * of this file was a single function at complexity 14, and ESLint refused it. The
 * split is along the three questions being answered — which index is best, how far
 * the band reaches, and does the next step actually exist — so each piece can be
 * read and tested on its own.
 */
import type { CurvePoint } from "./range-curve.js";

export type Optimum = {
  readonly widthPct: number;
  readonly netUsd: number;
  readonly plateau: { readonly from: number; readonly to: number } | null;
};

/** What a plateau run needs to know, computed once per call. */
type CurveContext = {
  readonly points: readonly CurvePoint[];
  readonly step: number;
  readonly isWithin: (point: CurvePoint) => boolean;
};

export function findOptimum(
  points: readonly CurvePoint[],
  plateauTolerance: number,
): Optimum | null {
  assertTolerance(plateauTolerance);
  if (points.length === 0) return null;

  const bestIndex = indexOfMax(points);
  const best = points[bestIndex]!;
  const plateau = plateauSpan(points, bestIndex, plateauTolerance * Math.abs(best.netUsd));

  return { widthPct: best.widthPct, netUsd: best.netUsd, plateau };
}

/** A negative or non-finite tolerance would silently widen or void every band. */
function assertTolerance(tolerance: number): void {
  if (Number.isFinite(tolerance) && tolerance >= 0) return;

  throw new RangeError(
    `findOptimum: plateauTolerance must be a non-negative finite number, ` +
      `got ${String(tolerance)}.`,
  );
}

/**
 * Index of the highest `netUsd`.
 *
 * Strictly greater, so the first of several equal maxima wins. That makes the
 * answer deterministic instead of dependent on which tie happened to be last, and
 * it is why the plateau expands from a stable anchor.
 */
function indexOfMax(points: readonly CurvePoint[]): number {
  let bestIndex = 0;

  for (let index = 1; index < points.length; index += 1) {
    if (points[index]!.netUsd > points[bestIndex]!.netUsd) bestIndex = index;
  }

  return bestIndex;
}

function plateauSpan(
  points: readonly CurvePoint[],
  bestIndex: number,
  tolerance: number,
): Optimum["plateau"] {
  const context = buildContext(points, bestIndex, tolerance);
  const from = expandRun(context, bestIndex, -1);
  const to = expandRun(context, bestIndex, 1);

  if (from === to) return null;

  return { from: points[from]!.widthPct, to: points[to]!.widthPct };
}

function buildContext(
  points: readonly CurvePoint[],
  bestIndex: number,
  tolerance: number,
): CurveContext {
  const best = points[bestIndex]!;
  const step = points.length > 1 ? Math.abs(points[1]!.widthPct - points[0]!.widthPct) : 0;

  return {
    points,
    step,
    isWithin: (point: CurvePoint): boolean => Math.abs(point.netUsd - best.netUsd) <= tolerance,
  };
}

/** Walks out from `start` until the band or the sweep ends, and returns where it stopped. */
function expandRun(context: CurveContext, start: number, direction: -1 | 1): number {
  let index = start;

  while (isStepInBand(context, index, direction)) index += direction;

  return index;
}

/** True only when the neighbour is both in the band and the next measured step. */
function isStepInBand(context: CurveContext, index: number, direction: -1 | 1): boolean {
  const neighbour = context.points[index + direction];
  if (neighbour === undefined) return false;
  if (!context.isWithin(neighbour)) return false;

  const gap = Math.abs(neighbour.widthPct - context.points[index]!.widthPct);

  return Math.abs(gap - context.step) < 1e-9;
}
