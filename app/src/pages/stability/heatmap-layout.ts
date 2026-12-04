/**
 * Where each cell of the heatmap sits, as arithmetic.
 *
 * ## Why this is not `xScaleOf` / `yScaleOf`
 *
 * The line and bar charts map a **continuous** value onto a position, so a scale
 * with an `at(value)` function is the right shape. The heatmap's two axes are
 * **categorical**: the widths are `[1, 2, 3, 5, 7, 10, …]`, not evenly spaced, and
 * the periods are `[7, 14, 30, 60, 120]`, not evenly spaced either. Running them
 * through a linear scale would put ±1% and ±2% almost on top of each other and give
 * ±50% half the chart, which would misrepresent the grid: every cell is one
 * measurement and deserves one column.
 *
 * So each cell is a rectangle at an index, and the only arithmetic is `index →
 * offset`. That also makes the pointer mapping exact, because a cell is a bucket
 * rather than a point.
 *
 * ## Why the gaps are drawn out of the cell's own box
 *
 * A cell's rect is inset by `CELL_GAP` on every side rather than the grid being laid
 * out with gaps between cells. One inset per cell means the outer edge of the grid
 * lines up with the plot exactly, so the axis labels attach to the real boundary
 * instead of to a gap.
 */
import { PLOT } from "../../components/charts/chart-geometry.js";

/** Space between two cells, in viewBox units. */
export const CELL_GAP = 2;

export type CellBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** The plot's usable box. */
const PLOT_WIDTH = PLOT.right - PLOT.left;
const PLOT_HEIGHT = PLOT.bottom - PLOT.top;

/**
 * The column width for `columns` columns, and the row height for `rows` rows.
 *
 * Exported because the column headers and row labels need the same numbers, and two
 * copies of "how wide is a column" would let a label drift off its column.
 */
export function columnWidth(columns: number): number {
  assertCount(columns, "columns");
  return PLOT_WIDTH / columns;
}

export function rowHeight(rows: number): number {
  assertCount(rows, "rows");
  return PLOT_HEIGHT / rows;
}

/**
 * The box for the cell at `(column, row)`, inset by the gap.
 *
 * Column 0 is at the left and row 0 at the **top**, which is the order the rows
 * arrive in: `widthsPct` ascending runs left to right, and `windowDays` ascending
 * runs top to bottom, so the narrowest width against the shortest period is the
 * top-left cell.
 */
export function cellBox(
  column: number,
  row: number,
  columns: number,
  rows: number,
): CellBox {
  const width = columnWidth(columns);
  const height = rowHeight(rows);

  return {
    x: PLOT.left + column * width + CELL_GAP,
    y: PLOT.top + row * height + CELL_GAP,
    width: width - CELL_GAP * 2,
    height: height - CELL_GAP * 2,
  };
}

/** The centre of a column, for a header label. */
export function columnCentre(column: number, columns: number): number {
  return PLOT.left + (column + 0.5) * columnWidth(columns);
}

/** The vertical centre of a row, for a row label. */
export function rowCentre(row: number, rows: number): number {
  return PLOT.top + (row + 0.5) * rowHeight(rows);
}

/**
 * Which cell a pointer is over, or `null` when it is outside the plot.
 *
 * Used by the keyboard-free path: hovering a cell names it in the readout. The
 * arithmetic is a division because the cells tile the plot exactly, so there is no
 * search and no per-cell listener.
 */
export function cellAtPosition(
  x: number,
  y: number,
  columns: number,
  rows: number,
): { readonly column: number; readonly row: number } | null {
  if (x < PLOT.left || x > PLOT.right || y < PLOT.top || y > PLOT.bottom) return null;

  const column = Math.min(columns - 1, Math.floor((x - PLOT.left) / columnWidth(columns)));
  const row = Math.min(rows - 1, Math.floor((y - PLOT.top) / rowHeight(rows)));

  return { column, row };
}

function assertCount(count: number, name: string): void {
  if (Number.isInteger(count) && count > 0) return;

  throw new RangeError(`heatmap-layout: ${name} must be a positive integer, got ${String(count)}.`);
}
