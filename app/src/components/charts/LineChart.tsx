/**
 * A line chart with a keyboard-reachable guide, drawn as plain SVG.
 *
 * ## Why no chart library
 *
 * Two series and a hundred points do not justify a dependency, and every library
 * brings its own colour and typography assumptions that would then have to be
 * fought back to the design tokens. The drawing here is a `<path>` per series plus
 * two axes — less code than the configuration a library would need.
 *
 * ## Why the keyboard is not an afterthought
 *
 * The brief is explicit: this is a data tool, and a chart that only works with a
 * mouse is half-finished. The `<svg>` is focusable, arrow keys move the guide one
 * sample at a time, and Home/End jump to the ends. The readout is **visible text**
 * below the chart rather than a tooltip, because a tooltip is invisible to a
 * keyboard user, invisible to a screen reader, and invisible in a screenshot.
 *
 * ## Why the series are told apart by more than colour
 *
 * Costs-off and costs-on are the same quantity measured two ways, so confusing them
 * inverts the finding. Colour alone fails for a colour-blind reader and in a
 * greyscale print, so each series carries its own dash pattern and its name in a
 * legend generated from the series themselves.
 *
 * ## Why nothing animates
 *
 * An entrance animation delays the number, and the number is the point. There is no
 * transition on the path, no dash-offset reveal, and no mount state.
 */
import { ChartCanvas } from "./ChartCanvas.js";
import { ChartLegend } from "./ChartLegend.js";
import { xScaleOf, yScaleOf } from "./chart-geometry.js";
import { useChartSelection } from "./useChartSelection.js";
import type { ChartGuide, ChartMarker, ChartSeries } from "./chart-series.js";
import type { NumericRange } from "../../../../core/format/chart-scale.js";

export type LineChartProps = {
  readonly series: readonly ChartSeries[];
  readonly xDomain: NumericRange;
  readonly yDomain: NumericRange;
  readonly formatX: (value: number) => string;
  readonly formatY: (value: number) => string;
  readonly xAxisLabel: string;
  readonly yAxisLabel: string;
  /** A vertical line at the user's chosen width. */
  readonly guide?: ChartGuide | null;
  /** Dots at the optimum of each series. */
  readonly markers?: readonly ChartMarker[];
  /** The readout for one sample index. Rendered as text, never a tooltip. */
  readonly readout?: (index: number) => string;
  /** One sentence naming what the chart shows. Required: an unlabelled chart is a guess. */
  readonly summary: string;
};

const IDLE = "Use the arrow keys or hover the chart to read a value.";

export function LineChart(props: LineChartProps) {
  const scales = { x: xScaleOf(props.xDomain), y: yScaleOf(props.yDomain) };
  const xs = (props.series[0]?.points ?? []).map((point) => scales.x.at(point.x));
  const selection = useChartSelection();

  return (
    <figure className="chart">
      <ChartCanvas
        series={props.series}
        scales={scales}
        selection={selection}
        xs={xs}
        guide={props.guide ?? null}
        markers={props.markers ?? []}
        formatX={props.formatX}
        formatY={props.formatY}
        xAxisLabel={props.xAxisLabel}
        yAxisLabel={props.yAxisLabel}
        summary={props.summary}
      />
      <figcaption className="chart__caption">{props.summary}</figcaption>
      <ChartLegend series={props.series} />
      <Readout selected={selection.selected} readout={props.readout} />
    </figure>
  );
}

/**
 * The line under the chart: the selected sample, or the instruction.
 *
 * Visible text, never a `<title>`. The idle sentence is not decoration — it is the
 * only thing on the page that tells a keyboard user the chart can be driven at all.
 */
function Readout({
  selected,
  readout,
}: {
  readonly selected: number | null;
  readonly readout: ((index: number) => string) | undefined;
}) {
  const text = selected === null || readout === undefined ? IDLE : readout(selected);

  return (
    <p className={selected === null ? "chart__readout chart__readout--idle" : "chart__readout"}>
      {text}
    </p>
  );
}
