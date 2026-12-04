/**
 * The grid read **down the period axis**, which is where its signal is.
 *
 * ## Why this module exists, stated as the measurement that forced it
 *
 * The shipped screen drew the grid as a heatmap: columns were widths, rows were
 * periods. Measured across all five fee-tier pools on the committed snapshots, the
 * width axis is **monotone in every single row** — 0% at ±1%, rising without a
 * single reversal to 89–100% at ±50%. A reader looking left to right sees one
 * gradient, and the only sentence it supports is "wider", which the product refuses
 * to say because the model cannot support it: the fee term has no width sensitivity
 * beyond `fractionInRange`, so a wider range is never charged for the capital it
 * locks up.
 *
 * The period axis is the opposite. On the Orca SOL/USDC pool, ±15% runs
 * 94% → 88% → 83% → 82% → 96%: it dips, and the dip is at 60 days. On MU at ±10%
 * the same axis rises 82% → 98%. A width can survive one period and fail another,
 * and that is a thing a reader can be wrong about, because they will live through
 * **one** period.
 *
 * So this module demotes the width to a **selector** and promotes the period to the
 * axis. For one width it returns the share at each period length — a profile a line
 * chart can draw.
 *
 * ## Why the profile is not a row of the grid
 *
 * `StabilityRow` is one width's cells and its min/max. A profile needs more than
 * that: which period was worst, which was best, how far apart they are, and how
 * many periods were measurable at all. Deriving those in the component would put
 * the screen's claim in a `.tsx` file; deriving them here keeps every sentence
 * testable without React, which is the rule `core/format` already follows.
 */
import type { StabilityCell, StabilityGrid } from "../types/stability.js";

/** One point on the profile: a period length and the share measured over it. */
export type PeriodPoint = {
  readonly windowDays: number;
  /** `null` when this period could not be measured on this snapshot. */
  readonly survival: number | null;
  /** Starting points behind the share, so the reader can weigh it. */
  readonly windows: number;
  /** Windows the engine refused. Counted, never folded into `windows`. */
  readonly failures: number;
};

/** One width's survival across every configured period length. */
export type PeriodProfile = {
  readonly widthPct: number;
  /** One entry per configured period, in ascending length. Never reordered. */
  readonly points: readonly PeriodPoint[];
  /** The measurable point with the lowest share, or `null` when none was measurable. */
  readonly worst: PeriodPoint | null;
  /** The measurable point with the highest share, or `null` when none was measurable. */
  readonly best: PeriodPoint | null;
  /** How many periods could be measured at all. */
  readonly measured: number;
  /**
   * The distance between the best and worst measurable period, in percentage
   * points. This is the screen's headline quantity: it is *how much* of the
   * result the period was responsible for, in the same units the shares use.
   */
  readonly spreadPct: number;
};

/**
 * The profile for one width, or `null` when the grid has no row for it.
 *
 * `null` is the honest answer for a width that was never simulated. A link can
 * name any width and the grid only holds the configured ones, so the screen must
 * be able to say "this grid did not measure that width" rather than fall back to
 * a neighbour's numbers.
 */
export function periodProfile(grid: StabilityGrid, widthPct: number): PeriodProfile | null {
  const row = grid.rows.find((candidate) => candidate.widthPct === widthPct);
  if (row === undefined) return null;

  const points = row.cells.map(toPoint);
  const worst = extreme(points, "low");
  const best = extreme(points, "high");

  return {
    widthPct,
    points,
    worst,
    best,
    measured: points.filter((point) => point.survival !== null).length,
    spreadPct:
      worst === null || best === null
        ? 0
        : Math.round(((best.survival ?? 0) - (worst.survival ?? 0)) * 100),
  };
}

/**
 * Whether the profile only ever rises as the period lengthens.
 *
 * ## Why the screen asks this
 *
 * A monotone profile means the period did not change the *direction* of the answer
 * and the honest sentence is "a longer period did at least as well". A profile with
 * a dip means the period did matter, and the sentence names where the dip is.
 * Without this distinction the screen would have to assert one or the other for
 * every pool, and on this data it would be wrong roughly half the time: two of the
 * five fee-tier pools are monotone at the width they call robust, three are not.
 *
 * Unmeasured periods are skipped rather than treated as zero. A gap in the sample
 * is not a fall in the share, and folding it in would invent a dip.
 */
export function isMonotoneProfile(profile: PeriodProfile): boolean {
  const shares = profile.points
    .map((point) => point.survival)
    .filter((share): share is number => share !== null);

  for (let index = 1; index < shares.length; index += 1) {
    if (shares[index]! < shares[index - 1]!) return false;
  }

  return true;
}

/** One cell, reduced to what the profile needs. */
function toPoint(cell: StabilityCell): PeriodPoint {
  return {
    windowDays: cell.windowDays,
    survival: cell.survival,
    windows: cell.windows,
    failures: cell.failures,
  };
}

/**
 * The lowest or highest measurable point.
 *
 * Ties keep the **first** one in period order, which is the shortest. Two periods
 * with the same share are equally bad (or good), and naming the shorter one keeps
 * the sentence's sample size the larger of the two.
 */
function extreme(points: readonly PeriodPoint[], which: "low" | "high"): PeriodPoint | null {
  let found: PeriodPoint | null = null;

  for (const point of points) {
    if (point.survival === null) continue;
    if (found === null) {
      found = point;
      continue;
    }

    const better =
      which === "low"
        ? point.survival < (found.survival ?? 0)
        : point.survival > (found.survival ?? 0);
    if (better) found = point;
  }

  return found;
}
