/**
 * The recorded day's volume, drawn against price.
 *
 * ## Why this is its own chart and not `Histogram`
 *
 * `Histogram` draws a distribution of *counts* over a value axis — it is what the rolling screen
 * uses for outcomes, and its bars are numbers of samples. Here the vertical axis is **USD
 * volume** and the horizontal axis is a **price**; the bars are contiguous price buckets that
 * tile the day's span rather than a sample of one variable. Reusing `Histogram` would have meant
 * passing volume as a "count" and accepting its integer y-axis formatter, which prints
 * `$412,000` as `412000`.
 *
 * ## Why the position band is drawn behind the bars
 *
 * A reader's question on this screen is almost always "how much of this traded inside *my*
 * range". The band is a region, so it is a shaded rect under the bars: behind them, because the
 * bars are the measurement and the band is the question being asked of it. Drawing it on top
 * would make the band hide the very volume it is meant to be compared against.
 */
import { ChartPlot } from "../../../components/charts/ChartPlot.js";
import { VolumePlotArea } from "./VolumePlotArea.js";
import type { VolumePlot } from "./volume-bars.js";

export type VolumeChartProps = {
  readonly plot: VolumePlot;
  /** The position's band, when the link carried one. */
  readonly band: { readonly lower: number; readonly upper: number } | null;
  /** One sentence naming what the chart shows, for screen readers. */
  readonly summary: string;
};

export function VolumeChart({ plot, band, summary }: VolumeChartProps) {
  return (
    <figure className="chart chart--volume">
      <ChartPlot label={summary}>
        <VolumePlotArea plot={plot} band={band} summary={summary} />
      </ChartPlot>

      <figcaption className="chart__caption">{summary}</figcaption>
    </figure>
  );
}
