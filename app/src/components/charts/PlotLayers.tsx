/**
 * Everything drawn inside the plot, in back-to-front order.
 *
 * ## Why the order is a component and not a list in the canvas
 *
 * The stacking order is a claim: the grid and guide go behind the data, the data
 * goes behind its own markers, and the frame goes on top so it is never hidden under
 * a line that leaves the plot. Getting that order wrong is how a chart ends up with a
 * line drawn over its own axis. Naming the layers here means the order is stated once
 * and cannot be shuffled by a JSX edit in the canvas.
 *
 * ## Why the guide is drawn before the series
 *
 * The guide is a reading aid, not data. Drawn on top it would cut a visible gap
 * through both curves at exactly the width the reader is trying to inspect.
 */
import { GuideBand } from "./GuideBand.js";
import { MarkerDots, PlotFrame, SeriesPaths } from "./chart-layers.js";
import { SampleGuide } from "./SampleGuide.js";
import type { PlotScales } from "./chart-layers.js";
import type { ChartGuide, ChartMarker, ChartSeries } from "./chart-series.js";
import type { ChartSelection } from "./useChartSelection.js";

export function PlotLayers({
  series,
  scales,
  selection,
  guide,
  markers,
}: {
  readonly series: readonly ChartSeries[];
  readonly scales: PlotScales;
  readonly selection: ChartSelection;
  readonly guide: ChartGuide | null;
  readonly markers: readonly ChartMarker[];
}) {
  return (
    <>
      <GuideBand guide={guide} at={scales.x.at} />
      <SampleGuide
        selected={selection.selected}
        series={series}
        xScale={scales.x}
        yScale={scales.y}
      />
      <SeriesPaths series={series} scales={scales} />
      <MarkerDots markers={markers} series={series} scales={scales} />
      <PlotFrame />
    </>
  );
}
