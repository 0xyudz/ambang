/**
 * Where an area chart's series land, and the path that fills them.
 *
 * ## Why the domains and the fill path are arithmetic in their own module
 *
 * Both are claims a reader can check. "The value axis starts at zero" is what stops a filled area
 * from reading as a quantity that fell to the floor of the chart; "the fill closes on the same
 * baseline the stroke ends at" is what keeps the wash from disagreeing with its own line by a
 * hairline along the whole curve. Written inside the component, each of those is only checkable
 * by rendering the component and reading pixels.
 *
 * Here they are pure functions with a test, and `AreaChart` only draws what they return — the same
 * division `chart-geometry.ts` already draws for the line chart's scales.
 */
import { linePath } from "./chart-geometry.js";
import type { NumericRange } from "../../../../core/format/chart-scale.js";

/** One observation. `x` is whatever the caller's axis measures; `y` is the value. */
export type AreaPoint = { readonly x: number; readonly y: number };

/** One drawn series. The product has exactly two series colours, so the tone is 1 or 2. */
export type AreaSeries = {
  readonly key: string;
  readonly label: string;
  readonly points: readonly AreaPoint[];
  readonly tone: 1 | 2;
};

/** A series with enough points to have a shape. */
export function usableSeries(series: readonly AreaSeries[]): readonly AreaSeries[] {
  return series.filter((entry) => entry.points.length >= 2);
}

/** The extent of every finite value the given series carry, in either direction. */
export function spanOf(
  series: readonly AreaSeries[],
  pick: (point: AreaPoint) => number,
): NumericRange {
  const values = series.flatMap((entry) => entry.points.map(pick)).filter(Number.isFinite);
  return { min: Math.min(...values), max: Math.max(...values) };
}

/**
 * The value axis, anchored at zero so the fill measures from a real baseline.
 *
 * A series entirely above zero gets `min: 0`; one entirely below gets `max: 0`; one that
 * crosses zero keeps its own extent on both sides. A flat series at exactly zero would give a
 * zero-height domain, which `scaleOf` maps to the middle of the plot — the honest drawing of
 * "one value", and the reason no widening is needed here.
 */
export function zeroBasedSpanOf(series: readonly AreaSeries[]): NumericRange {
  const { min, max } = spanOf(series, (point) => point.y);
  return { min: Math.min(0, min), max: Math.max(0, max) };
}

/**
 * The stroke's path, closed down to the baseline and back.
 *
 * Built from the same rounded coordinates `linePath` produced, so the fill's top edge and the
 * stroke sit on exactly the same pixels — a fill that disagreed with its own line by a
 * hundredth of a unit would show as a hairline of the wrong colour along the whole curve.
 */
export function areaPath(
  points: readonly { readonly x: number; readonly y: number }[],
  baseline: number,
): string {
  const line = linePath(points);
  if (line === "") return "";

  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return "";

  return `${line} L${String(last.x)},${String(baseline)} L${String(first.x)},${String(baseline)} Z`;
}
