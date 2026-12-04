/**
 * The x axis and the bars, as separate render units.
 *
 * ## Why these are their own file
 *
 * `HoursChart` is one `<figure>` around one `<svg>`, and putting the axis labels,
 * the bars and the frame in it made a single function long enough to be hard to
 * scan. The three pieces below are independently meaningless — a bar without the
 * plot area, an axis without the scale — so they are props-driven components with
 * no state of their own. The chart composes them.
 *
 * ## Why the bars take their highlight from a boolean
 *
 * `hourBars` decides which hours are peaks, from the same `topHours` list the
 * sentence above the chart uses. If this file re-derived the top four it could
 * highlight a different set and both would look internally consistent. The
 * boolean is the whole contract.
 */
import { PLOT, xScaleOf } from "../../components/charts/chart-geometry.js";
import { hourLabel } from "../../../../core/format/trading-hours-copy.js";
import type { HourBar } from "./hour-bars.js";

/** Every sixth hour plus the last, so the labels never crowd. */
export const LABELLED_HOURS = [0, 6, 12, 18, 23] as const;

/** The 24 bars, drawn from zero. */
export function HourBarLayer({ bars }: { readonly bars: readonly HourBar[] }) {
  return (
    <>
      {bars.map((bar) => (
        <rect
          key={bar.hour}
          className={bar.highlighted ? "chart__bar chart__bar--peak" : "chart__bar"}
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={Math.max(0, PLOT.bottom - bar.y)}
          data-hour={bar.hour}
          data-highlighted={bar.highlighted ? "true" : "false"}
        />
      ))}
    </>
  );
}

/**
 * The clock axis: hour labels plus a name.
 *
 * The x axis is a clock, so it is labelled in hours rather than in volume units.
 * A reader comparing two bars is comparing hours, and the axis has to say so.
 */
export function HourAxis() {
  const xScale = xScaleOf({ min: 0, max: 23 });

  return (
    <>
      {LABELLED_HOURS.map((hour) => (
        <text
          key={hour}
          className="axis__text"
          x={xScale.at(hour)}
          y={PLOT.bottom + 18}
          textAnchor="middle"
        >
          {hourLabel(hour)}
        </text>
      ))}
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 42} textAnchor="end">
        UTC hour
      </text>
    </>
  );
}
