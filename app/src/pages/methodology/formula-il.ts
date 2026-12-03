/**
 * The two impermanent-loss formulas, as text.
 *
 * ## Why the expressions are ASCII arithmetic
 *
 * They are read in a mono font next to code, and `sqrt(k)` survives a copy-paste
 * into a REPL while a stacked fraction does not. The point of publishing a formula
 * is that a reader can evaluate it, not that it looks like a textbook.
 *
 * ## Why the CLMM note names the convergence
 *
 * The piecewise formula alone invites the reading that concentrated liquidity is a
 * different model. It is the same model with bounds, and the note says so — which is
 * also what makes judge-lab check 2 a check of the algebra rather than of a
 * numerical accident.
 */
import type { Formula } from "./formula-types.js";

export function ilFormulas(): readonly Formula[] {
  return [constantProductFormula(), concentratedFormula()];
}

function constantProductFormula(): Formula {
  return {
    id: "constantProductIl",
    label: "Impermanent loss, constant product",
    expression: "IL = 2·sqrt(k) / (1 + k) - 1,  k = priceNow / priceEntry",
    note:
      "A negative fraction: -0.0572 means the position is worth 5.72% less than " +
      "holding the two tokens. It is never clamped to zero, because a move up and a " +
      "move down lose the same amount.",
  };
}

function concentratedFormula(): Formula {
  return {
    id: "concentratedIl",
    label: "Impermanent loss, concentrated liquidity",
    expression:
      "p < lower: x = L·(1/sqrt(lower) - 1/sqrt(upper)), y = 0\n" +
      "p > upper: x = 0, y = L·(sqrt(upper) - sqrt(lower))\n" +
      "otherwise: x = L·(1/sqrt(p) - 1/sqrt(upper)), y = L·(sqrt(p) - sqrt(lower))\n" +
      "IL = (x·p + y) / V_hold - 1",
    note:
      "L is calibrated so the position is worth the deposit at the entry price. As the " +
      "range widens this converges to the constant-product formula above — that " +
      "convergence is one of the six checks in the judge lab.",
  };
}
