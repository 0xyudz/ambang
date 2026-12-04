/**
 * One cell's address in the heatmap grid.
 *
 * ## Why this is a type module of its own
 *
 * The shell, the marks, the keyboard map and the readout all name a cell, and the
 * marks are a `.tsx` module. Importing the type from there would make the keyboard
 * and the readout import a React component just to describe an index pair, and it
 * would make the marks import the shell that renders them. A `.ts` file with one
 * type breaks both cycles and costs nothing.
 *
 * ## Why `column` and `row` are not named after the data
 *
 * They are named after the **screen**, not after the grid: `column` is a width and
 * `row` is a period. That is the mapping a reader sees, and it is the mapping every
 * consumer has to apply. Naming them `widthIndex`/`periodIndex` was tempting and
 * would have been clearer, but the two structures disagree — `StabilityGrid.rows`
 * is indexed by width — so a name that sounds like the data would make the
 * transposition bug that already happened here easier to repeat, not harder.
 */
export type HeatmapCell = {
  /** Index into `grid.widthsPct`, which is the column drawn under that header. */
  readonly column: number;
  /** Index into `grid.windowDays`, which is the row drawn beside that label. */
  readonly row: number;
};
