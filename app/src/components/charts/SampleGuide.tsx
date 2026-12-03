/**
 * The hover/keyboard guide: one vertical line and a dot on each series.
 *
 * ## Why the dots are on every series
 *
 * The two range curves are the same quantity measured two ways, and the whole
 * question a reader has is "what is the gap between them at this width". Showing a
 * dot on one series would answer half of it. So every series gets a dot at the
 * selected sample, each in its own colour, and the readout below the chart names
 * all of them.
 *
 * ## Why this is separate from the slider's marker
 *
 * They look alike and mean different things. The slider's marker is a choice the
 * user made; this is a sample the user is reading. Sharing a component would let
 * the two be confused in a screenshot, and a chart that cannot be read in a still
 * image is a chart that will be misquoted.
 */
import { PLOT } from "./chart-geometry.js";
import type { ChartSeries } from "./chart-series.js";
import type { Scale } from "../../../../core/format/chart-scale.js";

export function SampleGuide({
  selected,
  series,
  xScale,
  yScale,
}: {
  readonly selected: number | null;
  readonly series: readonly ChartSeries[];
  readonly xScale: Scale;
  readonly yScale: Scale;
}) {
  if (selected === null) return null;

  const anchor = series[0]?.points[selected];
  if (anchor === undefined) return null;

  const x = xScale.at(anchor.x);

  return (
    <g className="chart__guide">
      <line className="chart__guide-line" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      {series.map((one) => {
        const point = one.points[selected];
        if (point === undefined) return null;

        return (
          <circle
            key={one.id}
            className="chart__guide-dot"
            cx={x}
            cy={yScale.at(point.y)}
            r={3.5}
            fill={one.colour}
          />
        );
      })}
    </g>
  );
}
