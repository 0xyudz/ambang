/**
 * The heatmap's fixed furniture: the hatch, the frame, the axis headers and names.
 *
 * ## Why this is its own module
 *
 * The shell in `StabilityHeatmap.tsx` owns the `<figure>`, the `<svg>` element, the
 * pointer and keyboard wiring and the legend. Everything here depends only on the
 * grid's **dimensions** — never on a measurement — so it can be read without
 * thinking about the data. The cells, which do depend on the measurements, live in
 * `heatmap-cells.tsx`.
 *
 * ## Why the axes are drawn by hand rather than with `Axis`
 *
 * `Axis` maps a continuous domain to positions and picks 1/2/5 ticks. Both axes here
 * are **categorical** — `[1, 2, 3, 5, 7, 10, …]` is not evenly spaced — so a tick
 * generator would either label the wrong values or label them in the wrong places.
 * The headers are the arrays themselves, placed by `heatmap-layout.ts`.
 */
import { PLOT } from "../../components/charts/chart-geometry.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { columnCentre, rowCentre } from "./heatmap-layout.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

/**
 * The hatch that marks a cell which could not be measured.
 *
 * A pattern rather than a flat colour, because a flat grey reads as "a very low
 * share" and this cell means "no share exists". Defined once and referenced by the
 * `--unknown` class, so every unmeasured cell is drawn identically.
 */
export function UnknownHatch() {
  return (
    <defs>
      <pattern
        id="heatmap-unknown"
        width="6"
        height="6"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width="6" height="6" fill="var(--chart-band-0)" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--chart-axis)" strokeWidth="2" />
      </pattern>
    </defs>
  );
}

/** The outline every chart in this product draws, so the plot area is recognisable. */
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

/** The two categorical axes: the widths along the top, the periods down the left. */
export function Headers({
  grid,
  columns,
  rows,
}: {
  readonly grid: StabilityGrid;
  readonly columns: number;
  readonly rows: number;
}) {
  return (
    <g className="heatmap__headers">
      {grid.widthsPct.map((widthPct, column) => (
        <text
          key={`w-${String(widthPct)}`}
          className="heatmap__header"
          x={columnCentre(column, columns)}
          y={PLOT.top - 12}
          textAnchor="middle"
        >
          ±{formatPctPoints(widthPct, 0)}
        </text>
      ))}
      {grid.windowDays.map((days, index) => (
        <text
          key={`d-${String(days)}`}
          className="heatmap__header"
          x={PLOT.left - 10}
          y={rowCentre(index, rows) + 4}
          textAnchor="end"
        >
          {String(days)}d
        </text>
      ))}
    </g>
  );
}

/** The two axis names, in the same rows the other charts use. */
export function AxisNames() {
  return (
    <g className="heatmap__axis-names">
      <text className="axis__label" x={PLOT.left} y={PLOT.top - 32} textAnchor="start">
        Range width
      </text>
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 30} textAnchor="end">
        Period length
      </text>
    </g>
  );
}
