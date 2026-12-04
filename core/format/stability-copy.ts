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
 * "±15% survived every period we tested" is measured. "Use ±15%" is advice, and
 * the model cannot support advice: the fee term has no width sensitivity beyond
 * `fractionInRange`, so a wider range is never penalised for the capital it
 * locks up. The copy therefore reports the condition the width met and leaves the
 * decision where it belongs.
 *
 * ## Why an unrobust grid names the strongest width it did find
 *
 * When no width clears the target, the honest sentence is not "try a wider
 * range". It is that this pool's recorded history does not contain a width that
 * worked in every period. But a reader who is told only that learns nothing they
 * can act on, so the sentence also reports the **highest worst-period share the
 * grid reached** and the width it was reached at. That is a description of the
 * grid, not a suggestion: it says what the best available number was, which on the
 * committed SPCX snapshot is 49% — a figure that argues against entering rather
 * than for it.
 */
import { formatPctPoints } from "./pct.js";
import type { StabilityGrid } from "../types/stability.js";

/** The heading. It names the axis the reader is about to compare, and nothing else. */
export const STABILITY_HEADING = "How much of this result is the period you picked?";

/**
 * What the chart shows, so the line is never read as a forecast.
 *
 * The lede has to do one job the chart cannot: say that the horizontal axis is
 * **time held**, not time passing. A reader who thinks the x axis is a date reads
 * the line as a price history, which it is not — every point is a complete
 * position, entered on every day the snapshot allows and closed after that many
 * days.
 */
export const STABILITY_LEDE =
  "The same range, entered on every day the snapshot allows and closed after each " +
  "period length below. Each point is one length; the line is the range width you " +
  "have selected. A point is the share of those entries that ended ahead after " +
  "trading costs.";

/**
 * The headline verdict.
 *
 * Four cases, and the third is the one that matters most: a grid with no
 * measurable cell at all must not be described as unstable, because nothing was
 * measured. `null` and a low share are different claims.
 *
 * The second case deliberately prints a figure. "No width held up" alone tells a
 * reader that everything failed without telling them how badly, which makes a grid
 * that reached 49% indistinguishable from one that reached 3%.
 */
export function stabilityVerdict(grid: StabilityGrid): string {
  if (grid.rows.every((row) => row.worstSurvival === null)) {
    return "No width could be measured across these periods on this pool's recorded history.";
  }

  const width = grid.robustWidthPct;
  if (width === null) return strongestFailure(grid);

  return (
    `±${formatPctPoints(width, 0)} held up in every period tested: in all ` +
    `${String(grid.windowDays.length)} period lengths, at least ` +
    `${formatPctPoints(grid.survivalTarget * 100, 0)} of starting points ended ahead.`
  );
}

/**
 * The "nothing cleared the target" sentence, naming the best the grid reached.
 *
 * Kept apart from `stabilityVerdict` so that function stays a flat set of four
 * cases rather than nesting a search inside one of them.
 */
function strongestFailure(grid: StabilityGrid): string {
  const strongest = grid.rows
    .filter((row) => row.worstSurvival !== null)
    .reduce<{ widthPct: number; worstSurvival: number } | null>((best, row) => {
      const share = row.worstSurvival ?? 0;
      return best === null || share > best.worstSurvival
        ? { widthPct: row.widthPct, worstSurvival: share }
        : best;
    }, null);

  if (strongest === null) {
    return "No width here held up in every period tested. Every range measured failed in at least one of them.";
  }

  return (
    "No width here held up in every period tested. The highest worst-period share " +
    `was ${formatPctPoints(strongest.worstSurvival * 100, 0)} at ` +
    `±${formatPctPoints(strongest.widthPct, 0)}.`
  );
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

/** Why a period could not be measured. Stated once so every gap can carry it. */
export function unmeasurableReason(
  windowDays: number,
  windows: number,
  failures: number,
  minWindows: number,
): string {
  const total = windows + failures;

  if (total < minWindows) {
    return (
      `${String(windowDays)}-day periods need ${String(minWindows)} starting points; ` +
      `this snapshot supports ${String(total)}.`
    );
  }

  return (
    `${String(failures)} of ${String(total)} ${String(windowDays)}-day windows could not ` +
    `be simulated, leaving fewer than the ${String(minWindows)} a share needs.`
  );
}
