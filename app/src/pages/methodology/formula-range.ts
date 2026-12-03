/**
 * The in-range and score formulas, as text.
 *
 * ## Why the score formula is the one that must not be typed
 *
 * The four weights live in `config/config.json`. `scoreExpression` interpolates
 * them, so changing a weight changes the published formula in the same commit that
 * changes the score. A literal `35` in a `<p>` would be a second copy of a number the
 * engine reads from config, and the copy on the page is the one that goes stale.
 *
 * `max` is the sum of the weights rather than a hardcoded 100, matching
 * `position-health.ts`: a reweighting then changes the scale visibly instead of
 * silently changing what "70" means.
 */
import type { ScoreWeights } from "../../../../core/types/config.js";
import type { Formula } from "./formula-types.js";

/**
 * The fraction-in-range formula, on its own.
 *
 * Separate from the score because they belong in different places in the published
 * order: the fraction is a term the fee is built from, and the score is the total
 * everything else feeds. Bundling them would put the total in the middle of the
 * derivation.
 */
export function fractionFormula(): Formula {
  return {
    id: "fractionInRange",
    label: "Fraction of a day inside the range",
    expression:
      "overlap = max(0, min(high, upper) - max(low, lower))\n" +
      "fraction = overlap / (high - low)",
    note:
      "A daily candle gives four prices and one volume, never when the price was at " +
      "each. So time is assumed uniformly distributed across the day's price span. This " +
      "is the largest approximation in the product.",
  };
}

/** The score formula, with the configured weights substituted. */
export function scoreFormula(weights: ScoreWeights): Formula {
  return {
    id: "score",
    label: "Position health score",
    expression: scoreExpression(weights),
    note:
      "Every component is computed from simulation output — never from token data. A " +
      "component with no input is reported as missing and the total is marked " +
      "incomplete, rather than scoring a silent zero.",
  };
}

/** The score formula with its configured weights substituted. */
export function scoreExpression(weights: ScoreWeights): string {
  const total =
    weights.timeInRange + weights.feeCoversCost + weights.drawdown + weights.costRatio;

  return (
    `total = ${weights.timeInRange}·timeInRange + ${weights.feeCoversCost}·feeCoverage + ` +
    `${weights.drawdown}·drawdown + ${weights.costRatio}·costRatio  (max ${total})`
  );
}
