/**
 * Ticks, grid lines and labels — the one axis both charts draw.
 *
 * ## Why the axis is a component and not four `<line>` elements in each chart
 *
 * Both charts need the same three things and the same decisions about them: how
 * many ticks, which side the labels go on, and whether a grid line runs behind the
 * data. Duplicating that would let the two screens drift, and a chart whose grid
 * does not line up with its labels is a chart that misreads.
 *
 * ## Why the labels are not rotated
 *
 * Rotated axis labels are the usual answer to a crowded axis and they are the wrong
 * one here: the labels are short (`$250`, `15%`), and a reader comparing a dot
 * against a slanted number is doing work the chart should have done. If the ticks
 * would crowd, the tick count is too high — that is fixed at the call site by
 * asking for fewer ticks, not by tilting the text.
 *
 * ## Why ticks are `<text>` and not `<title>`
 *
 * A `<title>` inside an SVG group is a tooltip. The product rule is that a number
 * the reader needs is visible; an axis label behind a hover is a number the reader
 * cannot compare against the line.
 *
 * ## Why the geometry is computed, not branched
 *
 * Every position on this axis is one of two constants and one scaled coordinate, so
 * the arithmetic lives in `tickGeometry` and the components below only place the
 * results. The first draft branched on `side` inside each element, which read as six
 * independent decisions when there are really two.
 */
import { niceTicks } from "../../../../core/format/chart-scale.js";
import { AXIS_NAME_ROW, PLOT } from "./chart-geometry.js";
import type { Scale } from "../../../../core/format/chart-scale.js";

export type AxisSide = "bottom" | "left";

export type AxisProps = {
  /** The scale whose domain the ticks come from. */
  readonly scale: Scale;
  /** How many ticks to aim for. The answer is snapped to a 1/2/5 step. */
  readonly targetTicks: number;
  readonly format: (value: number) => string;
  /** Which edge the labels sit against. */
  readonly side: AxisSide;
  /** A short name for the axis, rendered once at the outer edge. */
  readonly label: string;
  /** Grid lines are for the value axis; the width axis gets a baseline only. */
  readonly showGrid: boolean;
};

export function Axis({ scale, targetTicks, format, side, label, showGrid }: AxisProps) {
  const ticks = niceTicks(scale.domain.min, scale.domain.max, targetTicks);

  return (
    <g className={`axis axis--${side}`}>
      {ticks.map((tick) => (
        <Tick key={tick} geometry={tickGeometry(side, scale.at(tick))} text={format(tick)} showGrid={showGrid} />
      ))}
      <AxisLabel side={side} text={label} />
    </g>
  );
}

/** A line's four coordinates, named so `noUncheckedIndexedAccess` cannot widen them. */
type Segment = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

/** Where one tick's mark, grid line and text go. */
type TickGeometry = {
  readonly grid: Segment;
  readonly mark: Segment;
  readonly text: { readonly x: number; readonly y: number; readonly anchor: "middle" | "end" };
};

/**
 * The two orientations, as two constants plus one coordinate.
 *
 * `along` is the only value that varies per tick; everything else is where a label
 * goes relative to its own edge, which does not. Keeping that split means the axis
 * has one branch (which orientation) rather than one per element.
 */
function tickGeometry(side: AxisSide, along: number): TickGeometry {
  if (side === "bottom") {
    return {
      grid: { x1: along, y1: PLOT.top, x2: along, y2: PLOT.bottom },
      mark: { x1: along, y1: PLOT.bottom, x2: along, y2: PLOT.bottom + 4 },
      text: { x: along, y: PLOT.bottom + 18, anchor: "middle" },
    };
  }

  return {
    grid: { x1: PLOT.left, y1: along, x2: PLOT.right, y2: along },
    mark: { x1: PLOT.left - 4, y1: along, x2: PLOT.left, y2: along },
    text: { x: PLOT.left - 10, y: along + 4, anchor: "end" },
  };
}

/**
 * One tick: its grid line, its tick mark, and its text.
 *
 * The tick mark is a 4-unit stub on the outside of the plot so the label has
 * something to hang from even where the grid line is omitted. Without it, the
 * width axis's labels would float under nothing in particular.
 */
function Tick({
  geometry,
  text,
  showGrid,
}: {
  readonly geometry: TickGeometry;
  readonly text: string;
  readonly showGrid: boolean;
}) {
  return (
    <g className="axis__tick">
      {showGrid ? <line className="axis__grid" {...geometry.grid} /> : null}
      <line className="axis__mark" {...geometry.mark} />
      <text
        className="axis__text"
        x={geometry.text.x}
        y={geometry.text.y}
        textAnchor={geometry.text.anchor}
      >
        {text}
      </text>
    </g>
  );
}

/** The axis name, once, at the outer end of the axis. */
function AxisLabel({ side, text }: { readonly side: AxisSide; readonly text: string }) {
  const isBottom = side === "bottom";

  return (
    <text
      className="axis__label"
      x={isBottom ? PLOT.right : PLOT.left}
      y={isBottom ? PLOT.bottom + 42 : AXIS_NAME_ROW}
      textAnchor={isBottom ? "end" : "start"}
    >
      {text}
    </text>
  );
}
