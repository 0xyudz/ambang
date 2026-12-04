/**
 * The window-stability grid: one cell per (width, period length).
 *
 * ## The question this answers, and the one it refuses
 *
 * It answers *"if I had started this position on a different day, would the
 * answer have changed?"* It refuses *"which width is best?"*, because on this
 * data there is no interior optimum to name - see `core/engine/fees/daily-fee.ts`
 * for the measurement that establishes that.
 *
 * The grid is a full Cartesian product even though the screen shows one width at a
 * time: the width selector's options come from `rows`, and the verdict's
 * `robustWidthPct` is a claim about every row. Only the presentation is a single
 * profile - see `core/format/period-profile.ts` for why the period became the axis.
 *
 * ## Why the cell is a share and not a number
 *
 * A cell could report the median `netPct` of the windows it covered. That number
 * would be real but unreadable across a grid: medians in different windows are
 * not comparable without also knowing their spread, and a grid of medians invites
 * the reader to pick the biggest cell, which is the "one number is enough"
 * mistake the whole product exists to argue against.
 *
 * A **survival share** — the fraction of windows that ended with a positive net —
 * is comparable across cells by construction. It is bounded, it has no units, and
 * it answers the only question a reader actually has: *how often does this work?*
 *
 * ## Why a cell can be unknown
 *
 * A 120-day window needs 120 candles before it can start even once. On the
 * committed stock snapshots the shortest series is 146 candles, so a 120-day
 * cell has at most 27 starting points. Where a cell cannot reach
 * `minWindowsPerCell` it is `null` and the screen draws an em dash with a reason —
 * never a zero, which would read as "this never worked".
 */
export type StabilityCell = {
  readonly widthPct: number;
  readonly windowDays: number;
  /**
   * `count(netUsd > 0) / count`. `null` when the cell had too few windows to
   * support a share. Zero is a real measurement and is distinct from `null`.
   */
  readonly survival: number | null;
  /** Starting points actually simulated for this cell. */
  readonly windows: number;
  /** Windows that `simulate` refused. Counted, never folded into `windows`. */
  readonly failures: number;
};

/** One width, read across every period length. */
export type StabilityRow = {
  readonly widthPct: number;
  readonly cells: readonly StabilityCell[];
  /**
   * The lowest survival share across the row's measurable cells — the worst
   * period the reader could have picked. `null` when no cell in the row was
   * measurable.
   *
   * This is the number the screen leads with, because it is the one that cannot
   * be improved by choosing a luckier period.
   */
  readonly worstSurvival: number | null;
  /** The highest share across the row. `null` when nothing was measurable. */
  readonly bestSurvival: number | null;
};

export type StabilityGrid = {
  readonly widthsPct: readonly number[];
  readonly windowDays: readonly number[];
  readonly rows: readonly StabilityRow[];
  /**
   * The narrowest width whose **worst** period still cleared `survivalTarget`,
   * or `null` when no width cleared it.
   *
   * This is deliberately the worst period and not the median one. A width that
   * only works on average is a width that fails in the period the reader happens
   * to live through, and averaging that away is the exact error this screen was
   * built to expose.
   */
  readonly robustWidthPct: number | null;
  /** The target the verdict was measured against, so the UI cannot restate it wrong. */
  readonly survivalTarget: number;
};
