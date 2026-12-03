/**
 * The vertical marker a slider moves, and the label above it.
 *
 * ## Why it is its own component
 *
 * Two things draw a vertical line: the slider's marker and the hover guide. They
 * look alike and mean different things — one is "the width you have chosen", the
 * other is "the sample you are reading" — so they are styled apart and never share
 * a class that would make them indistinguishable. This is the first of the two.
 *
 * The label sits above the plot rather than inside it, because inside the plot is
 * where the data is. A label on top of the curve is a label that hides the point it
 * is naming.
 */
import { ANNOTATION_ROW, PLOT } from "./chart-geometry.js";
import type { ChartGuide } from "./chart-series.js";

export function GuideBand({
  guide,
  at,
}: {
  readonly guide: ChartGuide | null;
  /** Maps the guide's x into viewBox units. */
  readonly at: (x: number) => number;
}) {
  if (guide === null) return null;

  const x = at(guide.x);
  if (!Number.isFinite(x)) return null;

  return (
    <g className="chart__guide-band">
      <line className="chart__guide-line" x1={x} y1={PLOT.top} x2={x} y2={PLOT.bottom} />
      <text className="chart__guide-label" x={x} y={ANNOTATION_ROW} textAnchor="middle">
        {guide.label}
      </text>
    </g>
  );
}
