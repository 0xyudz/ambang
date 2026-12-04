/**
 * Moving the selection around the heatmap with the keyboard.
 *
 * ## Why this is a pure function
 *
 * The chart is focusable and the arrow keys move a cell at a time, so "what does
 * ArrowDown do at the bottom row" is a claim about behaviour that a test can make
 * without rendering React. A component that clamped inline would need a render test
 * for each of the four directions and each of the four edges.
 *
 * ## Why the selection wraps at the edges
 *
 * Clamping is the usual choice and it is wrong here: a reader holding ArrowRight to
 * scan the widest columns would stop at the last one and have to press a different
 * key to reach the first, with no signal that anything had happened. Wrapping makes
 * the grid feel finite, which it is — there are eleven widths and five periods, and
 * going past the end should return to the start.
 *
 * ## Why `null` selects the first cell
 *
 * The first arrow press after the chart receives focus has no current cell. Rather
 * than ignoring the key, it selects the top-left cell, so a keyboard user can always
 * get in with one press.
 */
import type { HeatmapCell } from "./heatmap-types.js";

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

const ARROW_KEYS: ReadonlySet<string> = new Set<ArrowKey>([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export function isArrowKey(key: string): key is ArrowKey {
  return ARROW_KEYS.has(key);
}

/**
 * The cell after pressing `key`.
 *
 * `columns` and `rows` are the grid's dimensions, and the result is always inside
 * them. A selection that was already outside them (a stale selection after the grid
 * shrank) is brought back to the first cell rather than producing `NaN`.
 *
 * ## Why the four directions are a table
 *
 * Each direction is the same operation — step one index, wrap — applied to one of
 * the two axes. Written as four branches that is four copies of the wrapping
 * arithmetic and a complexity score that says the function is doing four things;
 * written as data it is one operation with four entries, and a fifth direction
 * would be one more entry rather than one more branch.
 */
export function moveSelection(
  current: HeatmapCell | null,
  key: ArrowKey,
  columns: number,
  rows: number,
): HeatmapCell {
  if (columns < 1 || rows < 1) {
    throw new RangeError(
      `moveSelection: the grid must have at least one cell, got ${String(columns)}×${String(rows)}.`,
    );
  }

  if (current === null) return { column: 0, row: 0 };
  if (current.column >= columns || current.row >= rows) return { column: 0, row: 0 };

  const step = STEPS[key];
  const size = step.axis === "column" ? columns : rows;
  const from = current[step.axis];

  return { ...current, [step.axis]: (from + step.delta + size) % size };
}

/**
 * One entry per arrow key: which axis it moves and which way.
 *
 * The positive delta is added to `size` before the modulo so that moving backwards
 * from index 0 wraps to the last index rather than to a negative one.
 */
const STEPS: Readonly<Record<ArrowKey, { readonly axis: "column" | "row"; readonly delta: number }>> =
  {
    ArrowRight: { axis: "column", delta: 1 },
    ArrowLeft: { axis: "column", delta: -1 },
    ArrowDown: { axis: "row", delta: 1 },
    ArrowUp: { axis: "row", delta: -1 },
  };
