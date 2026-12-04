/**
 * The words for a stability grid. All of them, in one place.
 *
 * ## The subject rule
 *
 * Every sentence here has the **range** as its subject. "This range held up in
 * every period we could test" is a claim about a width. "SPCX is a good pool" is
 * a claim about a token, and this product does not make those — the one-question
 * contract allows verdicts only about the position.
 *
 * ## Why the robust width is phrased as a condition, not a recommendation
 *
 * "±30% survived every period we tested" is measured. "Use ±30%" is advice, and
 * the model cannot support advice: the fee term has no width sensitivity beyond
 * `fractionInRange`, so a wider range is never penalised for the capital it
 * locks up. The copy therefore reports the condition the width met and leaves the
 * decision where it belongs.
 *
 * ## Why an unrobust grid is stated as a finding
 *
 * When no width clears the target, the honest sentence is not "try a wider
 * range". It is that this pool's recorded history does not contain a width that
 * worked in every period — which is information a reader can act on by not
 * entering, by waiting, or by choosing a different pool. That is the urgency the
 * screen exists to create.
 */
import { formatPctPoints } from "./pct.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../types/stability.js";

/** The heading. It names the axis the reader is about to compare, and nothing else. */
export const STABILITY_HEADING = "How much of this result is the period you picked?";

/** What the two axes are, so the grid is never read as a table of returns. */
export const STABILITY_LEDE =
  "Each column is a range width. Each row is a period length. A cell is the share of " +
  "starting points in the recorded history that ended with the position ahead after " +
  "trading costs.";

/**
 * The headline verdict.
 *
 * Four cases, and the third is the one that matters most: a grid with no
 * measurable cell at all must not be described as unstable, because nothing was
 * measured. `null` and a low share are different claims.
 */
export function stabilityVerdict(grid: StabilityGrid): string {
  if (grid.rows.every((row) => row.worstSurvival === null)) {
    return "No width could be measured across these periods on this pool's recorded history.";
  }

  const width = grid.robustWidthPct;
  if (width === null) {
    return (
      "No width here held up in every period tested. Every range in this grid failed " +
      "in at least one of them."
    );
  }

  return (
    `±${formatPctPoints(width, 0)} held up in every period tested: in all ` +
    `${String(grid.windowDays.length)} period lengths, at least ` +
    `${formatPctPoints(grid.survivalTarget * 100, 0)} of starting points ended ahead.`
  );
}

/**
 * The worst-period sentence for one width.
 *
 * Says "worst period" explicitly rather than "average", because the difference is
 * the whole argument and a reader who assumed average would take the opposite
 * conclusion from the same number.
 */
export function worstPeriodLine(grid: StabilityGrid, widthPct: number): string {
  const label = `±${formatPctPoints(widthPct, 0)}`;
  const row = grid.rows.find((candidate) => candidate.widthPct === widthPct);

  if (row === undefined || row.worstSurvival === null) {
    return `${label} could not be measured in any period.`;
  }

  const worst = worstCell(row);
  const share = formatPctPoints(row.worstSurvival * 100, 0);
  const best = formatPctPoints((row.bestSurvival ?? row.worstSurvival) * 100, 0);

  if (worst === null) return `${label}: at least ${share} of starts ended ahead.`;

  return (
    `${label}: its worst period was ${String(worst.windowDays)} days, where ${share} ` +
    `of starts ended ahead. Its best period reached ${best}.`
  );
}

/** The measurable cell with the lowest share, so the sentence can name the failing period. */
function worstCell(row: StabilityRow): StabilityCell | null {
  let found: StabilityCell | null = null;

  for (const cell of row.cells) {
    if (cell.survival === null) continue;
    if (found === null) {
      found = cell;
      continue;
    }
    if (cell.survival < (found.survival ?? 0)) found = cell;
  }

  return found;
}

/**
 * The disclosure that keeps the grid from being read as a forecast.
 *
 * The grid is measured on one snapshot's recorded history. It says what happened
 * across the periods that history contains, not what will happen across the
 * periods that have not happened yet.
 */
export const STABILITY_DISCLOSURE =
  "Measured on this snapshot's recorded history only. A period the snapshot does " +
  "not contain is not represented here, and past survival is not a forecast.";

/** Why a cell is blank, when it is. Stated once so every blank cell can carry it. */
export function unmeasurableReason(cell: StabilityCell, minWindows: number): string {
  if (cell.survival !== null) return "";

  return (
    `${String(cell.windowDays)}-day periods need ${String(minWindows)} starting points; ` +
    `this snapshot supports ${String(cell.windows + cell.failures)}.`
  );
}
