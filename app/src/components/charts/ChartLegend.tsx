/**
 * The series legend, drawn from the series themselves.
 *
 * ## Why it is not a hand-written caption
 *
 * A caption is a second description of the chart, and the two drift: a series gets
 * renamed, or a third is added, and the caption still describes the old set. The
 * legend is generated from the same array the paths are drawn from, so it cannot
 * list a series that is not there or omit one that is.
 *
 * Each entry carries the series' own dash pattern, which is the part that survives
 * greyscale and colour blindness. Colour alone would make the two range curves
 * indistinguishable in exactly the reproduction a judge is most likely to see.
 */
import type { ChartSeries } from "./chart-series.js";

export function ChartLegend({ series }: { readonly series: readonly ChartSeries[] }) {
  return (
    <ul className="chart__legend">
      {series.map((one) => (
        <li key={one.id} className="chart__legend-item">
          <svg className="chart__swatch" viewBox="0 0 24 8" aria-hidden="true">
            <line
              x1="0"
              y1="4"
              x2="24"
              y2="4"
              stroke={one.colour}
              strokeDasharray={one.dash}
              strokeWidth="2"
            />
          </svg>
          <span className="chart__legend-label">{one.label}</span>
        </li>
      ))}
    </ul>
  );
}
