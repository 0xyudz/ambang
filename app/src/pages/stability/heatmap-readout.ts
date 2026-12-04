/**
 * What the readout says for the cell the reader is on.
 *
 * ## Why the readout repeats the cell's number
 *
 * The cell already prints its share. The readout exists for a different job: to name
 * the two things the position of the cell only implies — which width and which
 * period — and to say how many windows the share was computed over. A reader
 * comparing two cells needs the sample size, because a share over 27 windows and a
 * share over 507 are not equally strong evidence and the grid draws them the same
 * size.
 *
 * ## Why an unmeasured cell says why
 *
 * "—" in a cell is a refusal, and a refusal without a reason is indistinguishable
 * from a bug. The readout is the one place with room for the sentence, so the reason
 * lives here and is built from the cell's own counts.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import type { HeatmapCell } from "./heatmap-types.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

/** The instruction shown before the reader has chosen a cell. */
export const HEATMAP_IDLE =
  "Hover a cell, or focus the grid and use the arrow keys, to read the sample behind it.";

export function cellReadout(
  grid: StabilityGrid,
  selection: HeatmapCell | null,
  minWindows: number,
): string {
  if (selection === null) return HEATMAP_IDLE;

  // Columns are widths and rows are periods, so the row of the grid is the
  // selection's column. Indexing the other way would print one cell's share under
  // another cell's label — a number that is real, from the wrong cell.
  const row = grid.rows[selection.column];
  const cell = row?.cells[selection.row];
  if (row === undefined || cell === undefined) return HEATMAP_IDLE;

  const label = `±${formatPctPoints(row.widthPct, 0)} over ${String(cell.windowDays)} days`;

  if (cell.survival === null) return unmeasured(label, cell.windows, cell.failures, minWindows);

  const share = formatPctPoints(cell.survival * 100, 0);
  const windows = `${String(cell.windows)} starting ${cell.windows === 1 ? "point" : "points"}`;
  const failures =
    cell.failures === 0
      ? ""
      : ` ${String(cell.failures)} could not be simulated and are not counted.`;

  return `${label}: ${share} of ${windows} ended ahead after costs.${failures}`;
}

/**
 * Why a cell could not be measured.
 *
 * Two different reasons, and they mean different things: either the snapshot does
 * not contain enough of the period, or it does but the engine refused too many
 * windows. Naming which one is the difference between "this pool is too young" and
 * "this pool's history broke the model".
 */
function unmeasured(
  label: string,
  windows: number,
  failures: number,
  minWindows: number,
): string {
  const total = windows + failures;

  if (total < minWindows) {
    return (
      `${label}: not measured. A share needs ${String(minWindows)} starting points and ` +
      `this snapshot supports ${String(total)}.`
    );
  }

  return (
    `${label}: not measured. ${String(failures)} of ${String(total)} windows could not ` +
    `be simulated, leaving fewer than the ${String(minWindows)} a share needs.`
  );
}
