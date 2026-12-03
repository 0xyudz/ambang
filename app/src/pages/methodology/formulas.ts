/**
 * The six formulas this product is built from, in the order the page lists them.
 *
 * ## Why this is a thin index over three modules
 *
 * The formulas are grouped by subject — impermanent loss, money, range and score —
 * because that is how they are read and how they are tested. This module exists only
 * so the page has one call, and so the order is stated once rather than assembled at
 * the call site from three imports.
 *
 * ## Why the order is not the order of the modules
 *
 * The published order is the order of the computation: what the position loses, how
 * much of the time it was earning, what it earned, what that cost, and how those
 * combine into a score. Fee revenue depends on `fractionInRange`, so the fraction is
 * published first — the page then reads as a derivation rather than as a list. The
 * score is last because it is the total everything else feeds.
 */
import { feeFormulas } from "./formula-fee.js";
import { ilFormulas } from "./formula-il.js";
import { fractionFormula, scoreFormula } from "./formula-range.js";
import type { Formula } from "./formula-types.js";
import type { ScoreWeights } from "../../../../core/types/config.js";

export type { Formula, FormulaId } from "./formula-types.js";
export { scoreExpression } from "./formula-range.js";

export type FormulaInput = {
  readonly weights: ScoreWeights;
  readonly tvlBand: { readonly lowFactor: number; readonly highFactor: number };
};

/** Impermanent loss, fraction in range, fee revenue, costs, score. */
export function formulas(input: FormulaInput): readonly Formula[] {
  return [
    ...ilFormulas(),
    fractionFormula(),
    ...feeFormulas(input.tvlBand),
    scoreFormula(input.weights),
  ];
}
