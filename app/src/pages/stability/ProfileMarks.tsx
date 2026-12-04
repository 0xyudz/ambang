/**
 * The profile chart's marks: the target rule, the line, the points and the labels.
 *
 * ## Why the points are drawn even where the line breaks
 *
 * The line carries the shape and the points carry the evidence. A point that was
 * measured is drawn whether or not its neighbours were, so a single measured period
 * surrounded by gaps still appears — a line-only chart would show nothing at all for
 * it, and the reader would conclude the period was not measured when it was.
 *
 * ## Why an unmeasured period gets a hollow marker on the baseline
 *
 * Leaving the slot empty would make the gap invisible: the reader would see the line
 * stop and resume with no mark saying why. A hollow ring drawn on the slot's floor
 * says "this period exists and was not measured", and the readout names the reason.
 * It is drawn on the floor rather than at the target so it cannot be mistaken for a
 * measurement that happened to land at 0%.
 *
 * ## Why every point prints its own number
 *
 * The same rule the rest of the product's charts follow: colour and position are
 * second cues. A reader on a greyscale screenshot, or one who cannot distinguish
 * the line from the grid, must still be able to read the share. The numbers are
 * placed above the point and flip below it near the top of the plot so they never
 * leave the frame.
 */
import { ANNOTATION_ROW, PLOT } from "../../components/charts/chart-geometry.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { pointX, segments, survivalY, targetY } from "./profile-geometry.js";
import type { PeriodPoint } from "../../../../core/format/period-profile.js";

/** A short label above a point, or below it when the point is near the top. */
const LABEL_OFFSET = 14;

export function ProfileMarks({
  points,
  target,
  selected,
}: {
  readonly points: readonly PeriodPoint[];
  /** The survival target, drawn as a rule so a reader can see what "held up" means. */
  readonly target: number;
  /** The slot the reader is on, or `null`. */
  readonly selected: number | null;
}) {
  const count = points.length;

  return (
    <g>
      <TargetRule target={target} />
      <PeriodGrid count={count} />
      <Line runs={segments(points)} points={points} />
      {points.map((point, index) => (
        <Point
          key={point.windowDays}
          point={point}
          index={index}
          count={count}
          isSelected={selected === index}
        />
      ))}
    </g>
  );
}

/**
 * The target as a dashed rule with its value written at the right.
 *
 * Dashed and muted rather than solid: it is a reference, not a measurement, and a
 * solid line at the same weight as the profile would read as a second data series.
 *
 * The label sits at the **right**, below the rule. At the left it collided with the
 * first point's own value label whenever that share was near the target — which is
 * exactly when a reader is comparing the two. The right edge is the one place no
 * point label reaches: values are drawn above their point.
 */
function TargetRule({ target }: { readonly target: number }) {
  const y = targetY(target);

  return (
    <g className="profile__target">
      <line className="profile__target-line" x1={PLOT.left} y1={y} x2={PLOT.right} y2={y} />
      <text className="profile__target-label" x={PLOT.right} y={y + 14} textAnchor="end">
        target {formatPctPoints(target * 100, 0)}
      </text>
    </g>
  );
}

/** A hairline at every period slot, so the reader can follow a slot down to its label. */
function PeriodGrid({ count }: { readonly count: number }) {
  return (
    <g className="profile__grid">
      {Array.from({ length: count }, (_, index) => {
        const x = pointX(index, count);
        return (
          <line
            key={index}
            className="profile__grid-line"
            x1={x}
            y1={PLOT.top}
            x2={x}
            y2={PLOT.bottom}
          />
        );
      })}
    </g>
  );
}

/**
 * One path per run of consecutive measured points.
 *
 * A run of a single point emits no path at all — an `M` with no `L` draws nothing,
 * and the point itself is drawn by `Point`. Skipping it keeps the markup free of
 * empty paths that a test would have to special-case.
 */
function Line({
  runs,
  points,
}: {
  readonly runs: readonly (readonly number[])[];
  readonly points: readonly PeriodPoint[];
}) {
  const count = points.length;

  return (
    <g className="profile__line">
      {runs.map((run) => {
        if (run.length < 2) return null;

        const d = run
          .map((index, position) => {
            const point = points[index]!;
            const x = pointX(index, count).toFixed(2);
            const y = survivalY(point.survival ?? 0).toFixed(2);
            return `${position === 0 ? "M" : "L"}${x},${y}`;
          })
          .join(" ");

        return <path key={run[0]} className="profile__path" d={d} />;
      })}
    </g>
  );
}

/** One period: a filled point when measured, a hollow ring on the floor when not. */
function Point({
  point,
  index,
  count,
  isSelected,
}: {
  readonly point: PeriodPoint;
  readonly index: number;
  readonly count: number;
  readonly isSelected: boolean;
}) {
  const x = pointX(index, count);
  const classes = isSelected ? "profile__point profile__point--selected" : "profile__point";

  if (point.survival === null) {
    return <MissingPoint x={x} windowDays={point.windowDays} classes={classes} />;
  }

  const y = survivalY(point.survival);
  const nearTop = y < PLOT.top + LABEL_OFFSET * 2;

  return (
    <g className={classes} data-period={point.windowDays}>
      <circle className="profile__dot" cx={x} cy={y} r={isSelected ? 5 : 4} />
      <text
        className="profile__value"
        x={x}
        y={nearTop ? y + LABEL_OFFSET + 6 : y - LABEL_OFFSET + 6}
        textAnchor="middle"
      >
        {formatPctPoints(point.survival * 100, 0)}
      </text>
    </g>
  );
}

/**
 * A period that could not be measured.
 *
 * The ring sits on the plot's floor rather than at the target: drawn at the target it
 * would read as a measurement that happened to land there, and drawn at zero it would
 * read as a measured zero. The floor plus a dashed stroke says "not measured", and
 * the readout names the reason.
 */
function MissingPoint({
  x,
  windowDays,
  classes,
}: {
  readonly x: number;
  readonly windowDays: number;
  readonly classes: string;
}) {
  return (
    <g className={classes} data-period={windowDays}>
      <circle className="profile__point-missing" cx={x} cy={PLOT.bottom - 6} r={4} />
      <text
        className="profile__value profile__value--missing"
        x={x}
        y={ANNOTATION_ROW}
        textAnchor="middle"
      >
        —
      </text>
    </g>
  );
}
