/**
 * A wide, short time series drawn as a filled area, with both axes labelled.
 *
 * ## Why the fill starts at zero, and not at the series minimum
 *
 * A filled area is a picture of a quantity measured *from its baseline*. Fill it down to the
 * lowest point in the series and the drawing says "the value fell to the floor of the chart",
 * which is a claim about magnitude that nothing measured — the same defect as a truncated bar
 * axis. So the value axis is anchored at zero whenever the data is positive, and the fill runs
 * to that zero. The one exception is a series that crosses zero: there the axis spans the data
 * on both sides, and the fill runs to zero *inside* the plot, where zero actually is.
 *
 * ## Why this is not `PriceChart`
 *
 * `PriceChart` draws a line and deliberately leaves gaps open, because a price the source never
 * reported must not be bridged. This chart draws a *measured series of contiguous rows* — the
 * engine's own per-candle output — where a missing row cannot occur: `buildDailyRows` emits one
 * row per candle it was given. So a single continuous path is the honest drawing here, and the
 * gap-splitting machinery would be machinery for a case that cannot arise.
 *
 * ## Why the x axis takes its ticks from the caller
 *
 * The horizontal axis is time, and a "nice" numeric tick on an epoch second is a meaningless
 * label. The caller knows what its own timestamps mean (a day, an hour, a bucket) and which
 * ones it wants named, so it passes `{ value, label }` pairs. This component only places them.
 *
 * ## Why the gradient id is derived from `useId` and sanitised
 *
 * The fill needs a `<linearGradient>` and therefore an id. A fixed id would collide the moment
 * two area charts shared a page — and duplicate ids are invalid, with the second chart silently
 * borrowing the first chart's gradient. React 19's `useId` returns characters (`«`, `»`) that
 * are legal in an id but not worth putting inside a `url(#…)` reference, so the non-word
 * characters are stripped before use.
 *
 * ## Why the geometry lives in `area-geometry.ts` and the furniture in `area-parts.tsx`
 *
 * The domains and the fill path are arithmetic a test can check; the axis, gradient and legend
 * are drawing. Splitting them keeps this file to the one job it can state in a screenful:
 * place each series where its scale says it goes.
 */
import { useId } from "react";

import { Axis } from "./Axis.js";
import { ChartPlot } from "./ChartPlot.js";
import { CHART_HEIGHT, CHART_WIDTH, PLOT, linePath, xScaleOf, yScaleOf } from "./chart-geometry.js";
import { Gradient, Legend, XAxis } from "./area-parts.js";
import { areaPath, usableSeries, zeroBasedSpanOf, spanOf } from "./area-geometry.js";
import type { AxisTick } from "./area-parts.js";
import type { AreaSeries } from "./area-geometry.js";
import type { NumericRange } from "../../../../core/format/chart-scale.js";

export type { AreaPoint, AreaSeries } from "./area-geometry.js";

export type AreaChartProps = {
  readonly series: readonly AreaSeries[];
  /** Where the vertical grid lines and their labels go. Supplied by the caller. */
  readonly xTicks: readonly AxisTick[];
  readonly formatY: (value: number) => string;
  readonly yAxisLabel: string;
  readonly xAxisLabel: string;
  /** The chart's accessible name, and the sentence printed under it. */
  readonly summary: string;
};

export function AreaChart(props: AreaChartProps) {
  // Called before any branch: a hook that runs on some renders and not others is the one
  // defect React cannot recover from, and the early return below is a branch.
  const gradientId = `area-${useId().replace(/[^a-zA-Z0-9_-]/gu, "")}`;
  const usable = usableSeries(props.series);
  // One observation is not a shape. A chart drawn from it would be a flat rule that reads as
  // "nothing changed" — a stronger and wronger claim than the absence.
  if (usable.length === 0) return null;

  const xDomain = spanOf(usable, (point) => point.x);
  const yDomain = zeroBasedSpanOf(usable);

  return (
    <figure className="chart chart--area">
      <ChartPlot label={props.summary}>
        <Plot {...props} series={usable} xDomain={xDomain} yDomain={yDomain} gradientId={gradientId} />
      </ChartPlot>

      <Legend series={usable} />
      <figcaption className="chart__caption">{props.summary}</figcaption>
    </figure>
  );
}

/**
 * The drawing itself: both axes, every series, and the frame around them.
 *
 * Split from `AreaChart` because the two are different jobs — the outer component decides whether
 * there is anything to draw and what the drawing is called, and this one places what it is given.
 * Together they were 50 lines of JSX and the budget is 40, which is the right budget for "one
 * thing a reader can hold in their head".
 */
function Plot(props: AreaChartProps & Resolved) {
  return (
    <svg
      className="chart__svg"
      viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={props.summary}
    >
      <Gradient id={props.gradientId} />
      <Axis
        scale={yScaleOf(props.yDomain)}
        targetTicks={4}
        format={props.formatY}
        side="left"
        label={props.yAxisLabel}
        showGrid
      />
      <XAxis ticks={props.xTicks} domain={props.xDomain} label={props.xAxisLabel} />
      {props.series.map((entry) => (
        <DrawnSeries
          key={entry.key}
          entry={entry}
          gradientId={props.gradientId}
          xDomain={props.xDomain}
          yDomain={props.yDomain}
        />
      ))}
      <ZeroLine yDomain={props.yDomain} />
      <Frame />
    </svg>
  );
}

/** What `AreaChart` resolves before it can draw: the usable series, its extents, and the fill id. */
type Resolved = {
  readonly series: readonly AreaSeries[];
  readonly xDomain: NumericRange;
  readonly yDomain: NumericRange;
  readonly gradientId: string;
};

/** The plot's outline. One element, and the reason the drawing has an edge to read against. */
function Frame() {
  return (
    <rect
      className="chart__frame"
      x={PLOT.left}
      y={PLOT.top}
      width={PLOT.right - PLOT.left}
      height={PLOT.bottom - PLOT.top}
    />
  );
}

/** One series: its filled area, then its stroke drawn over the fill's edge. */
function DrawnSeries({
  entry,
  gradientId,
  xDomain,
  yDomain,
}: {
  readonly entry: AreaSeries;
  readonly gradientId: string;
  readonly xDomain: NumericRange;
  readonly yDomain: NumericRange;
}) {
  const xScale = xScaleOf(xDomain);
  const yScale = yScaleOf(yDomain);
  const points = entry.points.map((point) => ({
    x: xScale.at(point.x),
    y: yScale.at(point.y),
  }));

  return (
    <g className={`chart__area chart__area--${String(entry.tone)}`} data-series={entry.key}>
      <path
        className="chart__area-fill"
        fill={`url(#${gradientId})`}
        d={areaPath(points, yScale.at(0))}
      />
      <path className="chart__line" d={linePath(points)} />
    </g>
  );
}

/** Zero, where it falls inside the plot. A series that never reaches it needs no rule. */
function ZeroLine({ yDomain }: { readonly yDomain: NumericRange }) {
  if (yDomain.min >= 0 || yDomain.max <= 0) return null;
  const y = yScaleOf(yDomain).at(0);

  return <line className="chart__zero" x1={PLOT.left} y1={y} x2={PLOT.right} y2={y} />;
}
