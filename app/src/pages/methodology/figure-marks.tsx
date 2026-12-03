/**
 * The marks inside the CLMM figure: both curves, the two range bounds, the entry.
 *
 * ## Why the bounds are visible rules and not a shaded band
 *
 * A shaded band says "the range is a region". The figure's claim is about the *shape
 * of the value curve* in three regions — linear below, concave inside, flat above —
 * and two rules let a reader see where the curve changes character. A fill would sit
 * behind the curves and hide the very thing it was marking.
 *
 * ## Why the bound labels are anchored outward
 *
 * At a narrow range the two labels would collide on the same side. Anchoring the
 * lower one to the right of its rule and the upper one to the left of its rule keeps
 * them apart for any range the figure is ever given.
 */
import { formatUsdPrice } from "../../../../core/format/usd.js";
import { PLOT, linePath } from "../../components/charts/chart-geometry.js";
import type { ClmmFigure } from "./curve-points.js";
import type { FigureScales, ScreenPoint } from "./figure-scale.js";

/** One curve, as a stroked path. */
export function Curve({
  className,
  points,
}: {
  readonly className: string;
  readonly points: readonly ScreenPoint[];
}) {
  return <path className={className} d={linePath(points)} fill="none" />;
}

/** Both curves, drawn from the same sample list so they cannot diverge. */
export function Curves({ figure, scales }: { readonly figure: ClmmFigure; readonly scales: FigureScales }) {
  return (
    <>
      <Curve
        className="formula__curve formula__curve--hold"
        points={figure.samples.map((sample) => ({
          x: scales.x.at(sample.price),
          y: scales.y.at(sample.holdUsd),
        }))}
      />
      <Curve
        className="formula__curve formula__curve--position"
        points={figure.samples.map((sample) => ({
          x: scales.x.at(sample.price),
          y: scales.y.at(sample.positionUsd),
        }))}
      />
    </>
  );
}

/** The two range bounds, as dashed vertical rules with visible labels. */
export function RangeBounds({ figure, scale }: { readonly figure: ClmmFigure; readonly scale: FigureScales["x"] }) {
  return (
    <g className="formula__bounds">
      <BoundRule
        x={scale.at(figure.lower)}
        label={`lower ${formatUsdPrice(figure.lower)}`}
        anchor="start"
      />
      <BoundRule
        x={scale.at(figure.upper)}
        label={`upper ${formatUsdPrice(figure.upper)}`}
        anchor="end"
      />
    </g>
  );
}

function BoundRule({
  x,
  label,
  anchor,
}: {
  readonly x: number;
  readonly label: string;
  readonly anchor: "start" | "end";
}) {
  const offset = anchor === "start" ? 6 : -6;

  return (
    <g>
      <line className="formula__bound" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      <text className="formula__bound-label" x={x + offset} y={PLOT.top + 14} textAnchor={anchor}>
        {label}
      </text>
    </g>
  );
}

/**
 * The entry price: the one price where the two curves meet.
 *
 * The dot sits on the held-value curve at the entry price, which is also the position
 * value there — the equality is the point of the mark, so it is drawn once rather
 * than twice.
 */
export function EntryMark({ figure, scales }: { readonly figure: ClmmFigure; readonly scales: FigureScales }) {
  const x = scales.x.at(figure.entryPrice);

  return (
    <g className="formula__entry">
      <line className="formula__entry-line" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      <circle className="formula__entry-dot" cx={x} cy={scales.y.at(figure.sizeUsd)} r={4} />
      <text className="formula__entry-label" x={x + 8} y={PLOT.bottom - 8}>
        entry
      </text>
    </g>
  );
}
