/**
 * The trading-hours chart: volume per candle, by UTC hour.
 *
 * ## Why a bar per hour rather than a line
 *
 * The hours are 24 discrete slots, not a continuous axis. A line would imply
 * interpolation between 23:00 and 00:00 — that hour 23.5 exists — and the whole
 * point of the panel is that the day has a shape with edges.
 *
 * ## Why the busiest hours are filled and the rest are not
 *
 * The panel's sentence names four hours by clock time, and the chart has to show
 * which four without a legend the reader has to cross-reference. Filling exactly
 * those bars makes the sentence and the picture the same claim. The highlight set
 * comes from the same `topHours` the sentence uses, so the two cannot disagree.
 *
 * ## Why the drawing lives in `HoursChartLayers.tsx`
 *
 * The bars and the axis are props-driven and stateless; only the composition and
 * the scales belong here. Splitting them keeps each function inside the
 * readability budget, and it means the bar geometry can be asserted without
 * rendering a whole `<figure>`.
 */
import { Axis } from "../../components/charts/Axis.js";
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  PLOT,
  yScaleOf,
} from "../../components/charts/chart-geometry.js";
import { HourAxis, HourBarLayer } from "./HoursChartLayers.js";
import { hourBars, hourDomain } from "./hour-bars.js";
import { ChartPlot } from "../../components/charts/ChartPlot.js";
import { formatUsdCompact } from "../../../../core/format/usd.js";
import type { TradingHoursProfile } from "../../../../core/types/trading-hours.js";

export type HoursChartProps = {
  readonly profile: TradingHoursProfile;
  /** One sentence naming what the chart shows, for screen readers. */
  readonly summary: string;
};

export function HoursChart({ profile, summary }: HoursChartProps) {
  const yScale = yScaleOf(hourDomain(profile.buckets));
  const bars = hourBars(profile.buckets, profile.topHours);

  return (
    <figure className="chart chart--hours">
      <ChartPlot label={summary}>
        <svg
          className="chart__svg"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={summary}
        >
          <Axis
            scale={yScale}
            targetTicks={4}
            format={(value) => formatUsdCompact(value)}
            side="left"
            label="volume per candle"
            showGrid
          />
          <HourAxis />
          <HourBarLayer bars={bars} />
          <rect
            className="chart__frame"
            x={PLOT.left}
            y={PLOT.top}
            width={PLOT.right - PLOT.left}
            height={PLOT.bottom - PLOT.top}
          />
        </svg>
      </ChartPlot>

      <figcaption className="chart__caption">{summary}</figcaption>
    </figure>
  );
}
