/**
 * The grid, assembled from rows that may arrive one at a time.
 *
 * ## Why the grid is the answer to a question the curve could not answer
 *
 * The range curve swept width and held the window fixed, and on this data it was
 * monotonically increasing on all six committed pools — so it could only ever say
 * "wider". Sweeping the **period** as well turns the single curve into a surface,
 * and the surface has structure the curve did not: a width that works in one
 * period and fails in another is visibly different from one that works in all of
 * them. That difference is the product.
 *
 * ## Why the summary is the worst period, not the average
 *
 * `worstSurvival` is the minimum across measurable cells in a row. It is what the
 * screen leads with, and it is deliberately pessimistic. Averaging across periods
 * answers "on average over all the periods I did not choose", which is not the
 * situation any reader is in: a reader will live through **one** period, and the
 * question is what happens if it is a bad one.
 *
 * ## Why `robustWidthPct` is the narrowest qualifying width
 *
 * Among widths whose worst period clears the target, the narrowest is reported. A
 * wider width usually clears it more easily — a full-range position survives
 * almost any period — so reporting the widest would be the "go as wide as
 * possible" advice the curve already gave and which the model cannot support.
 * Narrower is the harder claim, and it is the one a reader wants: the tightest
 * range that still held up.
 *
 * When nothing clears the target the answer is `null`, not the widest width that
 * came closest. A grid where every row failed has no recommendation to make, and
 * saying so is the finding.
 */
import { computeRow } from "./stability-row.js";
import { requireRun } from "../gate/require-run.js";
import type { Candle } from "../../types/candle.js";
import type { AmbangConfig } from "../../types/config.js";
import type { SimParams } from "../../types/sim-params.js";
import type { SimulateInput } from "../../types/simulate-io.js";
import type { RunGate } from "../../types/authorization.js";
import type { StabilityGrid, StabilityRow } from "../../types/stability.js";

export type StabilityRequest = {
  /**
   * The gate this grid may be built behind.
   *
   * Required, and required to be a `RunGate` rather than an `Authorization`, so a
   * caller has to answer the classification question to build a request at all. A
   * refused gate is a request the grid refuses: `stabilityRowAt` calls `requireRun`
   * before the first simulation, so no row can be computed from a pool nobody
   * classified.
   */
  readonly gate: RunGate;
  readonly base: SimulateInput;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
};

/** One width across every period. Exported so the screen can compute row by row. */
export function stabilityRowAt(request: StabilityRequest, widthPct: number): StabilityRow {
  // Before the row, not inside it. `computeRow` runs one simulation per window start,
  // so a gate checked inside the loop would be checked thousands of times and a gate
  // checked after the loop would be checked after the numbers existed.
  requireRun(request.gate);

  return computeRow({
    gate: request.gate,
    base: request.base,
    candles: request.candles,
    widthPct,
    windowDays: request.config.stability.windowDays,
    minWindows: request.config.stability.minWindowsPerCell,
  });
}

/** Every row at once. Used by tests and by anything that does not render progress. */
export function computeStabilityGrid(request: StabilityRequest): StabilityGrid {
  return assembleGrid(request, request.config.stability.widthsPct.map((width) => stabilityRowAt(request, width)));
}

/**
 * The grid from a set of rows, which may be a prefix while the screen is still
 * working. `robustWidthPct` is only reported once every configured width has
 * arrived: a "narrowest robust width" computed over half a grid would name a width
 * that a narrower, not-yet-computed width might beat.
 */
export function assembleGrid(
  request: StabilityRequest,
  rows: readonly StabilityRow[],
): StabilityGrid {
  const { widthsPct, windowDays, survivalTarget } = request.config.stability;
  const complete = rows.length === widthsPct.length;

  return {
    widthsPct: [...widthsPct],
    windowDays: [...windowDays],
    rows: [...rows],
    robustWidthPct: complete ? narrowestRobust(rows, survivalTarget) : null,
    survivalTarget,
  };
}

/**
 * The first width, in ascending order, whose worst period clears the target.
 *
 * Iterating the configured order rather than sorting here: `widthsPct` is
 * validated as strictly ascending at load time, so the configured order *is*
 * ascending order and re-sorting would hide a config that is not.
 */
function narrowestRobust(rows: readonly StabilityRow[], target: number): number | null {
  for (const row of rows) {
    if (row.worstSurvival !== null && row.worstSurvival >= target) return row.widthPct;
  }

  return null;
}
