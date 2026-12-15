/**
 * The Rebalance Tax: how much of the fee the position earns goes straight back out
 * as the cost of keeping it in range.
 *
 * ## Why this is a ratio and not a dollar figure
 *
 * `rebalanceCost` is already on the card as a term inside Net, and a second dollar
 * amount would read as a second cost. The question a reader actually has is
 * different: *is the fee paying for the maintenance?* That is a share of the fee,
 * and `rebalanceCost / fee.mid` answers it in the unit the answer belongs in.
 *
 * At `0.5` the position spends half of everything it earns putting itself back in
 * range; at `1.0` it earns nothing for the trouble. Above `1.0` the range is
 * actively destroying the fee it captures, which is the finding worth surfacing —
 * measured at ±1% on all three tracked pools, and **114%** on PancakeSwap
 * USDT/USDC once the hourly series reveals nine exits a daily series cannot see.
 *
 * ## Why the denominator is `fee.mid` and not `fee.low`
 *
 * `fee.mid` is the band's centre, which is the observed TVL — the only TVL that
 * was actually measured. Using an edge would make the ratio inherit the band's
 * uncertainty on one side only, and the ratio would then be wrong in a direction
 * nobody could see.
 *
 * ## What this ratio rests on, and why that has to travel with it
 *
 * Two inputs are not measured from the snapshot:
 *
 *   - `config.costs.slippageCoefficient`, which converts position size into a
 *     price impact. It is an assumption, not a reading, and it is the largest
 *     unmeasured term in the whole cost model.
 *   - The fee tier, which is a venue-typical tier when the pool does not report
 *     one (G2 failed: 0 of 12 pools expose a fee field).
 *
 * So the ratio is a **model output**, not an observation, and the screen must say
 * so. `rebalanceTaxAssumption` in `core/format/rebalance-tax-copy.ts` is the sentence.
 */
import type { Summary } from "../../types/simulate-io.js";

export type RebalanceTax = {
  /** `rebalanceCost / fee.mid`. `null` when the fee is zero, where the ratio is undefined. */
  readonly ratio: number | null;
  /** The two terms, so a reader can check the division. */
  readonly rebalanceCost: number;
  readonly feeMid: number;
  /** Which way the ratio leans, as a value so the copy is not a chain of comparisons. */
  readonly band: RebalanceTaxBand;
};

/**
 * Four bands rather than a threshold and its absence.
 *
 * `undefined` is a real state and not a low one: a pool with no fee has no ratio,
 * and rendering it as `0%` would report the best possible maintenance cost for a
 * position that earned nothing to maintain.
 */
export type RebalanceTaxBand = "undefined" | "covered" | "strained" | "negative";

/** At or above this the fee no longer covers the cost of staying in range. */
const NEGATIVE_THRESHOLD = 1;

/** At or above this half of everything earned goes back out. */
const STRAINED_THRESHOLD = 0.5;

export function rebalanceTax(summary: Summary): RebalanceTax {
  const feeMid = summary.fee.mid;
  const rebalanceCost = summary.rebalanceCost;

  if (!Number.isFinite(feeMid) || feeMid <= 0) {
    return { ratio: null, rebalanceCost, feeMid, band: "undefined" };
  }

  const ratio = rebalanceCost / feeMid;
  return { ratio, rebalanceCost, feeMid, band: bandOf(ratio) };
}

function bandOf(ratio: number): RebalanceTaxBand {
  if (ratio >= NEGATIVE_THRESHOLD) return "negative";
  if (ratio >= STRAINED_THRESHOLD) return "strained";
  return "covered";
}
