/**
 * Where things go inside an SVG chart, as arithmetic.
 *
 * ## Why the viewBox is fixed and the element is responsive
 *
 * The chart is drawn in a fixed `760 × 360` coordinate space and scaled by the
 * browser. Measuring the container and re-laying-out on resize would need a
 * `ResizeObserver`, a second render path, and a `NaN` when the element is
 * detached — and the payoff would be a chart whose geometry nobody can test.
 *
 * A fixed viewBox plus `height: auto` in CSS gives the element the viewBox's own
 * aspect ratio, so the drawing fills the box exactly with no letterboxing. That
 * matters for the pointer: it is what makes `clientX → viewBox x` a single
 * division instead of a search for the scaled content rectangle.
 *
 * ## Why the plot area is a constant and not a parameter
 *
 * Every chart in this product has the same margins, because they are sized for the
 * same axis labels — `$1,200`, `-15%`. A per-chart margin would let one screen
 * clip a label and the other not, and the difference would be invisible until
 * somebody looked at the right screen at the right width.
 */
import { scaleOf } from "../../../../core/format/chart-scale.js";
import type { NumericRange, Scale } from "../../../../core/format/chart-scale.js";

/** The coordinate space every chart draws in. */
export const CHART_WIDTH = 760;
export const CHART_HEIGHT = 360;

/**
 * The drawing area, in viewBox units. The margins hold the axis labels.
 *
 * `top` is 44 rather than the 20 a bare axis needs, because the top margin holds
 * **two** rows of text: the value axis's name, and the annotations a chart writes
 * above its own data (the histogram's `p5 -$83.30`, the line chart's guide label).
 * At 20 those two rows shared a baseline and the axis name printed straight through
 * the first marker label — visible on the rolling screen, invisible to every test
 * that only asked whether both strings were present.
 */
export const PLOT = { left: 72, right: 736, top: 44, bottom: 300 } as const;

/** Where a chart's own annotations sit: the row just above the plot. */
export const ANNOTATION_ROW = PLOT.top - 6;

/** Where the value axis's name sits: the outer row, clear of the annotations. */
export const AXIS_NAME_ROW = PLOT.top - 26;

export type ScreenPoint = { readonly x: number; readonly y: number };

/** Domain to horizontal position: left is the minimum. */
export function xScaleOf(domain: NumericRange): Scale {
  return scaleOf(domain, { min: PLOT.left, max: PLOT.right });
}

/**
 * Domain to vertical position: **bottom** is the minimum.
 *
 * Screen coordinates grow downward and values grow upward, so this range is
 * inverted on purpose. Building the inversion into the scale means a chart cannot
 * draw upside down and look plausible while its axis labels are correct.
 */
export function yScaleOf(domain: NumericRange): Scale {
  return scaleOf(domain, { min: PLOT.bottom, max: PLOT.top });
}

/**
 * One `M … L …` path through the points.
 *
 * Coordinates are rounded to two decimals: the viewBox is 760 units wide, so a
 * hundredth of a unit is far below a pixel, and rounding keeps the markup stable
 * enough to assert against. A point that is not finite is skipped rather than
 * emitting `NaN` into the path, which would make the browser drop the entire line
 * and leave a chart with axes and no data.
 */
export function linePath(points: readonly ScreenPoint[]): string {
  const usable = points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (usable.length === 0) return "";

  return usable
    .map((point, index) => `${index === 0 ? "M" : "L"}${round(point.x)},${round(point.y)}`)
    .join(" ");
}

/**
 * A pointer's horizontal position, in viewBox units.
 *
 * Exact because the element's box has the viewBox's aspect ratio (see the module
 * header), so the scale factor is `viewBoxWidth / boxWidth` in both directions.
 * Clamped to the drawing area: a pointer that leaves the plot while a button is
 * down should hold the guide at the edge, not place it outside the axes.
 */
export function pointerToViewBoxX(
  clientX: number,
  box: { readonly left: number; readonly width: number },
): number {
  if (!(box.width > 0)) return PLOT.left;

  const fraction = (clientX - box.left) / box.width;
  const raw = fraction * CHART_WIDTH;

  return Math.min(PLOT.right, Math.max(PLOT.left, raw));
}

/** Two decimals, which is the precision the viewBox can actually show. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
