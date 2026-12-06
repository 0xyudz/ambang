/**
 * What the cost model assumes, in sentences the card can print.
 *
 * Four disclosures live here, and they share a reason: each one describes an
 * assumption a reader would otherwise infer wrongly from a number that looks
 * measured. They are separated from the breakdown because the breakdown says
 * *how much*, and these say *what kind of claim that amount is*.
 *
 * ## Why these are in `core/format/` and not in a component
 *
 * The same rule as every other assumption line: the wording is domain knowledge,
 * and a component that could phrase it itself is a component that can phrase it
 * differently in two places. The result card and the methodology page must agree.
 *
 * ## Why a label and a sentence, rather than a pre-padded line
 *
 * The other assumption lines use `labelledLine`, which pads the label to a fixed
 * column so the block scans vertically. That does not work here: every label below
 * is ten characters or longer, so the column is already full and the padding never
 * applies. Pretending to align them would be a comment describing a layout the
 * output does not have. A label and a sentence are returned separately, and the
 * view lays them out.
 *
 * ## What none of these may say
 *
 * Not one of them may imply the figures are measured execution costs. The engine
 * measures nothing about execution: it applies a configured rate to an assumed
 * fraction and adds an estimate. Every sentence below is written to keep that
 * visible, and the specific forbidden framings are named in each function so a
 * later edit has to argue with a comment rather than a memory.
 */
import { formatPct } from "./pct.js";
import { formatUsd } from "./usd.js";

/** One disclosure: a short label, and the claim it makes. */
export type CostDisclosure = {
  readonly id: string;
  readonly label: string;
  readonly text: string;
};

/**
 * Entry and exit are the same expression, not two measurements.
 *
 * `simulate.ts` assigns `entryCost` and `exitCost` from the same local
 * `swapCost`, so they are equal by construction. A reader who sees two figures
 * is entitled to assume two independent estimates were made, and on the committed
 * pools that inference is wrong in a specific way: four of the five end fully
 * one-sided, so a real exit converts more than a real entry does.
 *
 * The sentence therefore says the legs share an expression and a fraction, and
 * stops short of claiming the total is wrong — because it is not. The two legs'
 * errors run in opposite directions and cancel in the sum, which is why the card
 * prints one combined `entry/exit` figure in the first place.
 */
export function entryExitDisclosure(swappedFraction: number, entryCostUsd: number): CostDisclosure {
  return {
    id: "entry-exit",
    label: "Entry and exit",
    text:
      `${formatUsd(entryCostUsd)} each \u00b7 the same expression and the same assumed ` +
      `${formatPct(swappedFraction)} conversion fraction \u00b7 not two independently ` +
      "measured execution costs",
  };
}

/**
 * The rebalance assumption.
 *
 * `rebalanceCount` counts range-exit **transitions**, not days outside — the
 * distinction `rebalance-cost.ts` argues for and the card's own Exits line
 * already states. What is added here is the part that line leaves implicit: two
 * legs per transition is a count of transactions, while the *fraction* converted
 * on each leg is an assumption.
 *
 * The closing sentence is the one that must not be dropped. A reader who took
 * the rebalance figure as calibrated would be reading a modelled quantity as a
 * measured one, and on the committed pools the assumption runs in the opposite
 * direction to the one that flatters the model: a rebalance starts fully
 * one-sided and re-enters needing about half converted, while the model charges
 * the same fraction on both legs.
 */
export function rebalanceDisclosure(rebalanceCount: number, swappedFraction: number): CostDisclosure {
  const transitions =
    rebalanceCount === 1 ? "1 range-exit transition" : `${rebalanceCount} range-exit transitions`;

  return {
    id: "rebalance",
    label: "Rebalances",
    text:
      `${transitions}, not days outside the range \u00b7 each transition assumes two ` +
      `conversion legs at an assumed ${formatPct(swappedFraction)} fraction \u00b7 the real ` +
      "requirement depends on the position's token composition and the range it re-enters " +
      "into, and this estimate is neither calibrated nor universally accurate",
  };
}

/**
 * Self-rebate is excluded, and why it is not a simple omission.
 *
 * An LP who swaps through their own pool earns back their pro-rata share of the
 * fee they paid. Adding it to the revenue line would be wrong twice over: it
 * requires the conversion to execute through the target pool, which the recorded
 * routes do not (`routeUsesThePool = false` on both committed SOL/USDC pools),
 * and the revenue line already credits the position with the pool's fee stream —
 * so crediting the rebate too would count one fee from two directions.
 *
 * The sentence is therefore a disclosure of an exclusion, not a promise that the
 * cost is understated. Whether the exclusion flatters or penalises the position
 * depends on a routing outcome this product does not observe.
 */
export function selfRebateDisclosure(): CostDisclosure {
  return {
    id: "self-rebate",
    label: "Self-rebate",
    text:
      "excluded \u00b7 an LP swapping through its own pool would earn back part of the fee " +
      "it paid, but only if the conversion actually routes through that pool, and the " +
      "revenue line already credits the position with this pool's fee stream",
  };
}

/**
 * The conversion cost is an assumption about a conversion that may not happen.
 *
 * This is the sentence the owner's authorization requires most precisely: the
 * figure must never read as a deposit fee, a withdrawal fee, a measured pool fee
 * paid by the LP, or an actual swap execution cost. The wording names the two
 * operations that genuinely cost nothing and the one venue that is different,
 * because "deposits are free" is a claim that is false on Meteora.
 *
 * It names the row the way the row names itself — "the configured conversion cost"
 * — rather than "the pool-fee term", because a disclosure that refers to a row by
 * a label the reader cannot see is a disclosure they have to translate.
 */
export function conversionDisclosure(): CostDisclosure {
  return {
    id: "conversion",
    label: "Conversion",
    text:
      "the configured conversion cost assumes tokens are converted to reach the deposit " +
      "shape \u00b7 adding or removing liquidity pays no pool trading fee on Orca, Raydium " +
      "CLMM or PancakeSwap V3 \u2014 the fee is charged in the swap instruction \u00b7 Meteora " +
      "DLMM is the exception, charging a composition fee on an imbalanced active-bin " +
      "deposit, which this model does not represent",
  };
}
