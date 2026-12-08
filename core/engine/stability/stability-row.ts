/**
 * One width, measured across every period length.
 *
 * ## What "survived" means, stated exactly
 *
 * A window survives when its `netUsd > 0` with costs included. Not "beat holding",
 * not "beat the pool average" — those are different questions with different
 * answers, and a grid that quietly used one of them while its heading said
 * "profitable" would be the kind of near-miss this codebase treats as a bug.
 *
 * Zero is **not** a survival. A position that exactly broke even returned the
 * reader's capital and no more; counting it as a win would inflate every share on
 * the screen, and inflating this particular number is the one thing the screen
 * cannot afford.
 *
 * ## Why a refused window is counted separately
 *
 * `simulate` throws on a window it cannot model — a zero close in the series, for
 * instance. Dropping those silently would bias the share upward, and the windows
 * that fail are not random: they cluster in the violent periods, which are exactly
 * the periods a range is most likely to be tested by. So failures are returned
 * beside the share, and a cell with too few usable windows is `null` rather than a
 * share over a sample nobody would accept.
 */
import { simulate } from "../simulate.js";
import { requireRun } from "../gate/require-run.js";
import { enumerateWindowStarts } from "./window-starts.js";
import type { Candle } from "../../types/candle.js";
import type { RunGate } from "../../types/authorization.js";
import type { SimulateInput } from "../../types/simulate-io.js";
import type { StabilityCell, StabilityRow } from "../../types/stability.js";

export type RowInput = {
  /**
   * The gate this row may be measured behind.
   *
   * Required here, not only on `StabilityRequest`, because this function is exported and
   * is the *only* caller of `simulate` in the Stability path. A gate checked one level
   * up would leave a caller that reached `computeRow` directly with an unguarded engine —
   * which is the shape of bypass §7.7 forbids. `stabilityRowAt` therefore passes its
   * request's gate down rather than checking and then discarding it.
   */
  readonly gate: RunGate;
  readonly base: SimulateInput;
  readonly candles: readonly Candle[];
  readonly widthPct: number;
  readonly windowDays: readonly number[];
  readonly minWindows: number;
};

export function computeRow(input: RowInput): StabilityRow {
  // Before the first window, and before any arithmetic: a refused gate means there is no
  // authorized position whose survival could be measured.
  requireRun(input.gate);

  const cells = input.windowDays.map((windowDays) => cellAt(input, windowDays));
  const shares = cells
    .map((cell) => cell.survival)
    .filter((share): share is number => share !== null);

  return {
    widthPct: input.widthPct,
    cells,
    worstSurvival: shares.length === 0 ? null : Math.min(...shares),
    bestSurvival: shares.length === 0 ? null : Math.max(...shares),
  };
}

function cellAt(input: RowInput, windowDays: number): StabilityCell {
  const starts = enumerateWindowStarts(input.candles, windowDays);
  let wins = 0;
  let windows = 0;
  let failures = 0;

  for (const start of starts) {
    const slice = input.candles.slice(start.index, start.index + windowDays);

    try {
      const { summary } = simulate({
        ...input.base,
        candles: slice,
        params: { ...input.base.params, widthPct: input.widthPct, lookbackDays: windowDays },
      });
      if (summary.netUsd > 0) wins += 1;
      windows += 1;
    } catch {
      failures += 1;
    }
  }

  // Too few usable windows to support a share. `null`, never a zero: a zero would
  // claim every window lost money, when the truth is that the period could not be
  // measured on this series at all.
  const survival = windows < input.minWindows ? null : wins / windows;

  return { widthPct: input.widthPct, windowDays, survival, windows, failures };
}
