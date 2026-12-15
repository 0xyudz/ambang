/**
 * A histogram with p5/median/p95 markers, drawn as plain SVG.
 *
 * ## Why the bars are anchored at zero
 *
 * The distribution of `netPct` runs from about −15% to +38%, and a bar chart whose
 * baseline was the minimum would make every bar look large and the sign of the
 * distribution invisible. Anchoring the value axis at zero puts the losing entries
 * below the axis line and the winning ones above it, which is the one comparison a
 * reader is actually making.
 *
 * ## Why the markers are lines and not bars
 *
 * p5, the median and p95 are positions in the distribution, not quantities of it.
 * Drawing them as bars would make three summary statistics look like three more
 * bins. They are vertical rules with labels, drawn over the bars, and each label is
 * visible text — the numbers a reader must be able to read without a pointer.
 *
 * ## Why the zero line is always drawn
 *
 * If it is absent a reader cannot tell whether the bars start at zero or at the
 * minimum. A histogram whose baseline is ambiguous is a histogram that can be read
 * two ways, and this one is about whether entries made money.
 */
import { Axis } from "./Axis.js";
import { ANNOTATION_ROW, CHART_HEIGHT, CHART_WIDTH, PLOT, xScaleOf, yScaleOf } from "./chart-geometry.js";
import { ChartPlot } from "./ChartPlot.js";
import type { HistogramBin } from "../../../../core/format/histogram-bins.js";

export type HistogramMarker = {
  readonly value: number;
  readonly label: string;
  readonly text: string;
};

export type HistogramProps = {
  readonly bins: readonly HistogramBin[];
  /** The bin-count axis, from zero to the tallest bin. */
  readonly countDomain: { readonly min: number; readonly max: number };
  /** The value axis the bins span, which is where the markers sit. */
  readonly valueDomain: { readonly min: number; readonly max: number };
  readonly formatValue: (value: number) => string;
  readonly markers: readonly HistogramMarker[];
  readonly xAxisLabel: string;
  readonly yAxisLabel: string;
  readonly summary: string;
};

/**
 * The markers are placed on the **value** axis and the bars on the same one, so
 * this chart has two scales that share a horizontal axis: bins across, count up.
 */
export function Histogram(props: HistogramProps) {
  const xScale = xScaleOf(props.valueDomain);
  const yScale = yScaleOf(props.countDomain);

  return (
    <figure className="chart chart--histogram">
      <ChartPlot label={props.summary}>
        <svg
          className="chart__svg"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={props.summary}
        >
          <Axis scale={yScale} targetTicks={4} format={(value) => String(Math.round(value))} side="left" label={props.yAxisLabel} showGrid />
          <Axis scale={xScale} targetTicks={6} format={props.formatValue} side="bottom" label={props.xAxisLabel} showGrid={false} />

          {props.bins.map((bin) => (
            <Bar key={bin.from} bin={bin} xScale={xScale} yScale={yScale} />
          ))}

          <ZeroLine xScale={xScale} />
          {props.markers.map((marker) => (
            <Marker key={marker.label} marker={marker} x={xScale.at(marker.value)} />
          ))}

          <rect className="chart__frame" x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={PLOT.bottom - PLOT.top} />
        </svg>
      </ChartPlot>

      <figcaption className="chart__caption">{props.summary}</figcaption>
    </figure>
  );
}

/**
 * One bar, spanning the interval it counts.
 *
 * Both edges come from the value scale, so a bar sits exactly over its own
 * interval and can be checked against the axis labels. A fixed slot width would
 * be right only while the bins happened to be equal — which they are, but deriving
 * the width from the data means the chart cannot silently disagree with its axis if
 * that ever changes.
 *
 * The two-unit inset keeps a zero-count bin visible as a gap rather than as a
 * hairline that reads like a count of one.
 */
function Bar({
  bin,
  xScale,
  yScale,
}: {
  readonly bin: HistogramBin;
  readonly xScale: ReturnType<typeof xScaleOf>;
  readonly yScale: ReturnType<typeof yScaleOf>;
}) {
  const left = xScale.at(bin.from);
  const right = xScale.at(bin.to);
  const top = yScale.at(bin.count);

  return (
    <rect
      className="chart__bar"
      x={left + 1}
      y={top}
      width={Math.max(1, right - left - 2)}
      height={Math.max(0, PLOT.bottom - top)}
      data-count={bin.count}
    />
  );
}

/** Zero is the boundary the whole distribution is read against. */
function ZeroLine({ xScale }: { readonly xScale: ReturnType<typeof xScaleOf> }) {
  const x = xScale.at(0);
  if (!Number.isFinite(x) || x < PLOT.left || x > PLOT.right) return null;

  return <line className="chart__zero" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />;
}

/** One summary statistic, as a vertical rule with its value written above it. */
function Marker({ marker, x }: { readonly marker: HistogramMarker; readonly x: number }) {
  if (!Number.isFinite(x)) return null;

  return (
    <g className="chart__stat" data-stat={marker.label}>
      <line className="chart__stat-line" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      <text className="chart__stat-label" x={x} y={ANNOTATION_ROW} textAnchor="middle">
        {marker.text}
      </text>
    </g>
  );
}
