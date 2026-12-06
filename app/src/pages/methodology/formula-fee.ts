/**
 * The fee, cost and score formulas, as text.
 *
 * ## Why the score expression is built from config
 *
 * The weights in `config/config.json` decide the score. Publishing them as a typed
 * string would be a second copy of a number the engine reads, and the copy on the
 * page is the one that would go stale. `scoreExpression` interpolates the configured
 * weights, so reweighting the score changes the published formula in the same commit
 * that changes the behaviour.
 *
 * ## Why the fee note carries the band factors
 *
 * A fee figure is the most uncertain number on any screen, and the band is the
 * mitigation. Naming the factors in the note means a reader can see what "a band"
 * means without opening `config/config.json`.
 */
import type { Formula } from "./formula-types.js";

export type FeeFormulaInput = {
  readonly lowFactor: number;
  readonly highFactor: number;
};

export function feeFormulas(input: FeeFormulaInput): readonly Formula[] {
  return [feeRevenueFormula(input), costFormula()];
}

function feeRevenueFormula(input: FeeFormulaInput): Formula {
  return {
    id: "feeRevenue",
    label: "Fee revenue",
    expression:
      "fee_t = volumeUsd_t · feeTier · share · fractionInRange_t\n" +
      "share = size / (tvl + size)",
    note:
      `Volume is taken from the snapshot as recorded; it is never projected from range ` +
      `width. TVL is a single snapshot, so every fee figure is a band from ` +
      `${input.lowFactor}× to ${input.highFactor}× the observed TVL — a larger TVL means a ` +
      `smaller share, and therefore less fee.`,
  };
}

function costFormula(): Formula {
  return {
    id: "costModel",
    label: "Costs",
    expression:
      "swapCost = size · (swapFee · swappedFraction + slippagePct) + gasUsd\n" +
      "slippagePct = min(coefficient · size / tvl, cap)\n" +
      "rebalanceCost = swapCost · 2 · exits\n" +
      "net = fee - |il| - entryCost - exitCost - rebalanceCost",
    note:
      "A rebalance is an exit followed by an entry, so it pays two swap costs. `entryCost` " +
      "and `exitCost` are the same expression with the same assumed conversion fraction, " +
      "not two independently measured execution costs — a real exit converts more than a " +
      "real entry when the position ends one-sided. `swappedFraction` is an internal " +
      "assumed conversion fraction, not an observation of what a deposit does: adding " +
      "liquidity pays no pool trading fee on Orca, Raydium CLMM or PancakeSwap V3, because " +
      "the fee is charged in the swap instruction. Slippage is a depth-based estimate, not " +
      "a quote: it has the right order of magnitude for a shallow pool and the wrong shape " +
      "for anything else. Potential LP self-rebate is excluded, and depends on whether the " +
      "conversion route actually executes through this pool.",
  };
}
