/**
 * The profile chart's fixed furniture: the value axis, the period labels, the frame.
 *
 * ## Why the value axis is drawn by hand
 *
 * `Axis` picks 1/2/5 ticks over a continuous domain. The domain here is exactly
 * `0–100%`, so the ticks are known: 0, 25, 50, 75, 100. Hand-writing them means the
 * gridlines land on round shares and the target rule at 80% is not competing with a
 * tick at 80% for the same pixel row — which is what happens when `niceTicks` lands
 * on a step that includes the target.
 *
 * ## Why the period labels are every slot, not every other slot
 *
 * There are five configured periods. Five labels fit on a 760-unit viewBox with room
 * to spare, and a reader comparing two points needs both labels present. Hiding
 * every other one would be the fix for a crowding problem this axis does not have.
 */
import { PLOT } from "../../components/charts/chart-geometry.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { pointX, survivalY } from "./profile-geometry.js";
import type { PeriodPoint } from "../../../../core/format/period-profile.js";

/** The value ticks, as shares. Chosen so none of them collides with an 80% target. */
const VALUE_TICKS = [0, 0.25, 0.5, 0.75, 1] as const;

/** The horizontal rules and their labels. */
export function ValueAxis() {
  return (
    <g className="axis axis--left">
      {VALUE_TICKS.map((tick) => {
        const y = survivalY(tick);
        return (
          <g key={tick} className="axis__tick">
            <line className="axis__grid" x1={PLOT.left} y1={y} x2={PLOT.right} y2={y} />
            <line className="axis__mark" x1={PLOT.left - 4} y1={y} x2={PLOT.left} y2={y} />
            <text className="axis__text" x={PLOT.left - 10} y={y + 4} textAnchor="end">
              {formatPctPoints(tick * 100, 0)}
            </text>
          </g>
        );
      })}
      <text className="axis__label" x={PLOT.left} y={PLOT.top - 26} textAnchor="start">
        Share that ended ahead
      </text>
    </g>
  );
}

/** One label per period, under its slot. */
export function PeriodAxis({ points }: { readonly points: readonly PeriodPoint[] }) {
  return (
    <g className="axis axis--bottom">
      {points.map((point, index) => (
        <text
          key={point.windowDays}
          className="axis__text"
          x={pointX(index, points.length)}
          y={PLOT.bottom + 18}
          textAnchor="middle"
        >
          {String(point.windowDays)}d
        </text>
      ))}
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 42} textAnchor="end">
        Period length
      </text>
    </g>
  );
}

/** The plot outline, so the drawing area is recognisable as the same chart as elsewhere. */
export function PlotFrame() {
  return (
    <rect
      className="chart__frame"
      x={PLOT.left}
      y={PLOT.top}
      width={PLOT.right - PLOT.left}
      height={PLOT.bottom - PLOT.top}
    />
  );
}
