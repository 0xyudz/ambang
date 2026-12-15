/**
 * The plot inside the Volume by Price chart: axes, band, bars, frame.
 *
 * ## Why the drawing is its own component
 *
 * `VolumeChart` is the `<figure>` around it — the caption, the accessible name, the scroll frame.
 * This is the geometry, and it is a function of the plot and the band only. Splitting them keeps
 * the chart under the per-function budget and, more usefully, puts every coordinate in one place:
 * a reader checking whether a bar sits over its own price interval reads this file and nothing
 * else.
 *
 * ## Why the frame is drawn last
 *
 * `chart__frame` is a stroke with no fill, drawn after the bars so its top and right edges are
 * not covered by a bar that reaches the plot's edge. Every other chart in the product draws it in
 * the same position for the same reason.
 */
import { PLOT, xScaleOf, yScaleOf } from "../../../components/charts/chart-geometry.js";
import { VolumeAxes, VolumeBand, VolumeBar } from "./VolumeChartLayers.js";
import type { VolumePlot } from "./volume-bars.js";

export function VolumePlotArea({
  plot,
  band,
  summary,
}: {
  readonly plot: VolumePlot;
  readonly band: { readonly lower: number; readonly upper: number } | null;
  readonly summary: string;
}) {
  const xScale = xScaleOf(plot.valueDomain);
  const yScale = yScaleOf(plot.volumeDomain);

  return (
    <svg
      className="chart__svg"
      viewBox={`0 0 ${String(PLOT.right + 24)} 360`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={summary}
    >
      <VolumeAxes xScale={xScale} yScale={yScale} bucketPrice={plot.bucketPrice} />
      <VolumeBand band={band} xScale={xScale} />
      {plot.bins.map((bin) => (
        <VolumeBar key={bin.from} bin={bin} xScale={xScale} yScale={yScale} />
      ))}
      <rect
        className="chart__frame"
        x={PLOT.left}
        y={PLOT.top}
        width={PLOT.right - PLOT.left}
        height={PLOT.bottom - PLOT.top}
      />
    </svg>
  );
}
