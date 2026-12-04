/**
 * The heatmap's cells: one rectangle and one number per width-period pair.
 *
 * ## Why the cells are not in `HeatmapMarks.tsx`
 *
 * The frame, the headers and the axis names are fixed furniture — they depend only
 * on the grid's dimensions. The cells depend on every measurement in the grid, and
 * they are the only marks whose loop has to get the transpose right. Keeping them
 * apart means the file that can be wrong about indexing is small enough to read in
 * one go.
 *
 * ## Why the loop iterates widths first
 *
 * Columns are widths and rows are periods — that is what the axis headers say and
 * what the lede says. `StabilityGrid.rows` is indexed by **width**, so iterating
 * `grid.rows` and calling the outer index `column` would draw every cell in the
 * right place while attaching it to the wrong width. The indices are therefore named
 * after the screen position they produce, not after the array they came from.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { survivalBand } from "../../../../core/format/survival-band.js";
import { bandClass } from "./heatmap-band.js";
import { cellBox } from "./heatmap-layout.js";
import type { HeatmapCell } from "./heatmap-types.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export function Cells({
  grid,
  selected,
  columns,
  rows,
}: {
  readonly grid: StabilityGrid;
  readonly selected: HeatmapCell | null;
  readonly columns: number;
  readonly rows: number;
}) {
  return (
    <g>
      {grid.widthsPct.map((widthPct, columnIndex) => {
        const row = grid.rows.find((candidate) => candidate.widthPct === widthPct);
        if (row === undefined) return null;

        return grid.windowDays.map((windowDays, rowIndex) => {
          const cell = row.cells[rowIndex];
          if (cell === undefined) return null;

          return (
            <Cell
              key={`${String(widthPct)}-${String(windowDays)}`}
              box={cellBox(columnIndex, rowIndex, columns, rows)}
              survival={cell.survival}
              target={grid.survivalTarget}
              isSelected={isSelected(selected, columnIndex, rowIndex)}
            />
          );
        });
      })}
    </g>
  );
}

/** One cell: its band colour, its number, and a ring when selected. */
function Cell({
  box,
  survival,
  target,
  isSelected,
}: {
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly survival: number | null;
  readonly target: number;
  readonly isSelected: boolean;
}) {
  const band = survivalBand(survival, target);

  return (
    <g className={isSelected ? "heatmap__cell heatmap__cell--selected" : "heatmap__cell"}>
      <rect
        className={bandClass(band)}
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        rx={2}
      />
      <text
        className={band === null ? "heatmap__value heatmap__value--unknown" : "heatmap__value"}
        x={box.x + box.width / 2}
        y={box.y + box.height / 2 + 4}
        textAnchor="middle"
      >
        {survival === null ? "—" : formatPctPoints(survival * 100, 0)}
      </text>
    </g>
  );
}

function isSelected(selected: HeatmapCell | null, column: number, row: number): boolean {
  return selected !== null && selected.column === column && selected.row === row;
}
