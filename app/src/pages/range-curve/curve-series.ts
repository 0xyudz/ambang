/**
 * The two curves, as chart series, with the domains and markers they imply.
 *
 * ## Why the y-domain is shared
 *
 * Costs-off and costs-on are the same quantity measured two ways, and the reader's
 * question is the gap between them. Two independent y-domains would scale each
 * curve to fill the plot, and the gap — which is the entire finding — would be
 * drawn at a different size than the thing it is a gap in. One domain, computed
 * over both curves, is the only drawing in which the gap is to scale.
 *
 * ## Why the skipped points are counted, not drawn
 *
 * `computeRangeCurve` skips a width `simulate` refuses and reports the count. The
 * sweep runs to ±100% and a 100% half-width puts the lower bound at zero, so on
 * every committed snapshot exactly one width is missing. A line drawn through the
 * hole would claim a measurement that does not exist; the honest drawing is the
 * line stopping at the last measured width, with the count stated beside the chart.
 */
import type { ChartMarker, ChartSeries } from "../../components/charts/chart-series.js";
import type { NumericRange } from "../../../../core/format/chart-scale.js";
import type { CurvePoint, RangeCurve } from "../../../../core/engine/curve/range-curve.js";
import type { Optimum } from "../../../../core/engine/curve/find-optimum.js";

/** The colour each series draws in. Tokens, so the palette stays in one file. */
export const COSTS_OFF_COLOUR = "var(--chart-series-1)";
export const COSTS_ON_COLOUR = "var(--chart-series-2)";

/**
 * Dashes, not just colour.
 *
 * The brief forbids telling the two curves apart by colour alone. The first series
 * is solid and the second is dashed, so the distinction survives greyscale, a
 * colour-blind reader, and a screenshot pasted into a slide deck.
 */
export const COSTS_OFF_DASH = "none";
export const COSTS_ON_DASH = "7 4";

export type CurveChart = {
  readonly series: readonly ChartSeries[];
  readonly xDomain: NumericRange;
  readonly yDomain: NumericRange;
  readonly markers: readonly ChartMarker[];
  /** Points the sweep could not simulate, across both curves. Stated, never hidden. */
  readonly skipped: number;
};

export function curveChart(input: {
  readonly withoutCosts: RangeCurve;
  readonly withCosts: RangeCurve;
  readonly optimumWithoutCosts: Optimum | null;
  readonly optimumWithCosts: Optimum | null;
}): CurveChart {
  const series: readonly ChartSeries[] = [
    {
      id: "costs-off",
      label: "Costs excluded",
      points: input.withoutCosts.points.map(toPoint),
      colour: COSTS_OFF_COLOUR,
      dash: COSTS_OFF_DASH,
    },
    {
      id: "costs-on",
      label: "Costs included",
      points: input.withCosts.points.map(toPoint),
      colour: COSTS_ON_COLOUR,
      dash: COSTS_ON_DASH,
    },
  ];

  return {
    series,
    xDomain: span(series, "x"),
    yDomain: span(series, "y"),
    markers: markers(input.optimumWithoutCosts, input.optimumWithCosts),
    skipped: input.withoutCosts.skipped + input.withCosts.skipped,
  };
}

function toPoint(point: CurvePoint): { readonly x: number; readonly y: number } {
  return { x: point.widthPct, y: point.netUsd };
}

/**
 * The domain covering every point of every series.
 *
 * A single point would make `min === max`, which the scale handles by drawing in
 * the middle — but an axis needs a span to place ticks in, so a degenerate domain
 * is widened by one unit. That is the only place this module invents a number, and
 * it invents it about the *axis*, not about the data.
 */
function span(series: readonly ChartSeries[], axis: "x" | "y"): NumericRange {
  const values = series.flatMap((one) => one.points.map((point) => point[axis]));
  if (values.length === 0) return { min: 0, max: 1 };

  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min !== max) return { min, max };

  return { min: min - 1, max: max + 1 };
}

function markers(
  withoutCosts: Optimum | null,
  withCosts: Optimum | null,
): readonly ChartMarker[] {
  const found: ChartMarker[] = [];

  if (withoutCosts !== null) {
    found.push({
      x: withoutCosts.widthPct,
      seriesId: "costs-off",
      label: "best without costs",
      colour: COSTS_OFF_COLOUR,
    });
  }
  if (withCosts !== null) {
    found.push({
      x: withCosts.widthPct,
      seriesId: "costs-on",
      label: "best with costs",
      colour: COSTS_ON_COLOUR,
    });
  }

  return found;
}
