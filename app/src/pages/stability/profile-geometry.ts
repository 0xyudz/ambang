/**
 * Where the period profile's points sit, as arithmetic.
 *
 * ## Why the horizontal axis is categorical and not a time scale
 *
 * The periods are `[7, 14, 30, 60, 120]`. Placed on a linear scale, the 7- and
 * 14-day points would sit almost on top of each other and the 60→120 gap would take
 * up half the chart. Every point is one measurement and deserves one column, so the
 * axis is a sequence of slots and the only arithmetic is `index → offset`.
 *
 * That also makes the pointer mapping exact: a slot is a bucket rather than a point,
 * so "which period is under the cursor" is a division and not a nearest-neighbour
 * search.
 *
 * ## Why the vertical axis is fixed at 0–100% and not fitted to the data
 *
 * A survival share is a proportion with known bounds. Fitting the axis to the data
 * would make a profile that runs 96% → 98% fill the chart and look as dramatic as
 * one that runs 12% → 88%, and the reader's first impression would depend on the
 * scale rather than on the measurement. The bounds are the same on every pool, so
 * two screenshots can be compared.
 *
 * ## Why a gap in the line is a real gap
 *
 * A period that could not be measured is not a share of zero. Drawing the line
 * through it would invent a collapse to zero and back, which is the most alarming
 * shape the chart can produce. `segments` therefore splits the points into runs of
 * consecutive measured values, and each run is drawn as its own path.
 */
import { PLOT } from "../../components/charts/chart-geometry.js";
import type { PeriodPoint } from "../../../../core/format/period-profile.js";

const PLOT_WIDTH = PLOT.right - PLOT.left;
const PLOT_HEIGHT = PLOT.bottom - PLOT.top;

/** One slot per period, and the point sits in the middle of its slot. */
export function slotWidth(count: number): number {
  assertCount(count, "count");
  return PLOT_WIDTH / count;
}

/** The horizontal centre of the slot at `index`. */
export function pointX(index: number, count: number): number {
  return PLOT.left + (index + 0.5) * slotWidth(count);
}

/**
 * The vertical position of a survival share.
 *
 * `0` is the plot's bottom edge and `1` its top. A value outside `[0, 1]` is a bug
 * in the engine rather than a chart to draw, so it is clamped rather than allowed
 * to paint outside the frame — but the clamp is a guard, not a model: every share
 * `computeRow` produces is a ratio of two counts and cannot leave the range.
 */
export function survivalY(survival: number): number {
  const clamped = Math.min(1, Math.max(0, survival));
  return PLOT.bottom - clamped * PLOT_HEIGHT;
}

/** Where the survival target's rule is drawn. */
export function targetY(target: number): number {
  return survivalY(target);
}

/** Which period slot a pointer is over, or `null` when it is outside the plot. */
export function slotAtPosition(
  x: number,
  y: number,
  count: number,
): number | null {
  if (x < PLOT.left || x > PLOT.right || y < PLOT.top || y > PLOT.bottom) return null;
  return Math.min(count - 1, Math.floor((x - PLOT.left) / slotWidth(count)));
}

/**
 * The runs of consecutive measured points, as index lists.
 *
 * A profile with an unmeasured middle period yields two runs, and the chart draws
 * two paths with no line between them. A profile with nothing measured yields no
 * runs, so the chart draws markers only.
 */
export function segments(points: readonly PeriodPoint[]): readonly (readonly number[])[] {
  const runs: number[][] = [];
  let current: number[] = [];

  points.forEach((point, index) => {
    if (point.survival === null) {
      if (current.length > 0) runs.push(current);
      current = [];
      return;
    }
    current.push(index);
  });

  if (current.length > 0) runs.push(current);

  return runs;
}

function assertCount(count: number, name: string): void {
  if (Number.isInteger(count) && count > 0) return;

  throw new RangeError(
    `profile-geometry: ${name} must be a positive integer, got ${String(count)}.`,
  );
}
