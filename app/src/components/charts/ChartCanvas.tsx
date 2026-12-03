/**
 * The SVG canvas: axes, layers and the interaction surface.
 *
 * ## Why the canvas is separate from `LineChart`
 *
 * `LineChart` owns the figure, the caption, the legend and the readout — the parts a
 * reader reads as prose. The canvas owns the pixels and the events. Splitting them
 * keeps each function inside the size budget without splitting anything that has to
 * change together, and it means the canvas can be rendered alone in a test that is
 * about geometry rather than about copy.
 *
 * ## Why the selection is passed in rather than owned here
 *
 * The readout under the chart has to show the same sample the guide is on, and the
 * readout is outside the `<svg>`. So the state lives above both, in
 * `useChartSelection`, and this component is a view over it.
 */
import { ChartAxes } from "./ChartAxes.js";
import { PlotLayers } from "./PlotLayers.js";
import { canvasHandlers } from "./canvas-handlers.js";
import { CHART_HEIGHT, CHART_WIDTH } from "./chart-geometry.js";
import type { PlotScales } from "./chart-layers.js";
import type { ChartGuide, ChartMarker, ChartSeries } from "./chart-series.js";
import type { ChartSelection } from "./useChartSelection.js";

export type ChartCanvasProps = {
  readonly series: readonly ChartSeries[];
  readonly scales: PlotScales;
  readonly selection: ChartSelection;
  /** ViewBox x positions of the first series' samples, for pointer lookup. */
  readonly xs: readonly number[];
  readonly guide: ChartGuide | null;
  readonly markers: readonly ChartMarker[];
  readonly formatX: (value: number) => string;
  readonly formatY: (value: number) => string;
  readonly xAxisLabel: string;
  readonly yAxisLabel: string;
  readonly summary: string;
};

export function ChartCanvas({
  series,
  scales,
  selection,
  xs,
  guide,
  markers,
  formatX,
  formatY,
  xAxisLabel,
  yAxisLabel,
  summary,
}: ChartCanvasProps) {
  return (
    <svg
      className="chart__svg"
      viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={summary}
      tabIndex={0}
      {...canvasHandlers(selection, xs)}
    >
      <ChartAxes
        xScale={scales.x}
        yScale={scales.y}
        formatX={formatX}
        formatY={formatY}
        xAxisLabel={xAxisLabel}
        yAxisLabel={yAxisLabel}
      />
      <PlotLayers series={series} scales={scales} selection={selection} guide={guide} markers={markers} />
    </svg>
  );
}
