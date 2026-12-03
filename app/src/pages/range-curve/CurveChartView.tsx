/**
 * The range curve's chart, assembled from the series module.
 *
 * ## Why the chart is its own component
 *
 * `CurveCard` owns the sweep and the slider state; the chart needs neither. Drawing
 * it here means the chart can be rendered from a fixed pair of curves in a test,
 * which is how the "both optima are visible" claim is checked without a snapshot.
 *
 * The chart's y-domain is shared across both curves on purpose — see
 * `curve-series.ts` — so the gap between them is drawn to scale.
 */
import { LineChart } from "../../components/charts/LineChart.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import type { CurveChart } from "./curve-series.js";
import type { CurvePoint } from "../../../../core/engine/curve/range-curve.js";

export function CurveChartView({
  chart,
  widthPct,
  readout,
  poolName,
  lookbackDays,
}: {
  readonly chart: CurveChart;
  readonly widthPct: number;
  readonly readout: (index: number) => string;
  readonly poolName: string;
  readonly lookbackDays: number;
}) {
  return (
    <LineChart
      series={chart.series}
      xDomain={chart.xDomain}
      yDomain={chart.yDomain}
      formatX={(value) => `±${formatPctPoints(value, 0)}`}
      formatY={formatUsdCompact}
      xAxisLabel="Range width"
      yAxisLabel="Net result"
      guide={{ x: widthPct, label: `your width ±${formatPctPoints(widthPct, 0)}` }}
      markers={chart.markers}
      readout={readout}
      summary={
        `Net result against range width on ${poolName}, ${lookbackDays} days, ` +
        "with costs excluded and with costs included."
      }
    />
  );
}

/** The widths the slider may occupy: the ones the sweep actually measured. */
export function widthBounds(
  points: readonly CurvePoint[],
  fallback: { readonly min: number; readonly max: number },
): { readonly min: number; readonly max: number } {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return fallback;

  return { min: first.widthPct, max: last.widthPct };
}
