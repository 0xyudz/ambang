/**
 * The Rebalance Tax, as sentences.
 *
 * ## Why this line has to name its two unmeasured inputs
 *
 * The ratio `rebalanceCost / fee.mid` looks like a measurement and is not. Two of
 * its inputs are assumptions rather than readings:
 *
 *   - `config.costs.slippageCoefficient` turns position size into a price impact.
 *     Nothing in the Coingecko API reports price impact, so this is a modelled
 *     number, and it is the largest unmeasured term in the cost model.
 *   - The fee tier is **venue-typical** when the pool does not report one. Gate G2
 *     measured 0 of 12 pools exposing a fee field, so on the tracked pools the
 *     0.25% used here is a config default and not this pool's tier.
 *
 * A ratio whose inputs are assumptions is an assumption. The screen may show it —
 * it is more informative than hiding it — but only with the sentence that says
 * which parts were not observed. `fee-source.ts` already carries the fee half of
 * that wording; this module carries the slippage half and the ratio itself.
 *
 * ## Why the band is named in words as well as shown as a number
 *
 * `114%` is a number a reader has to interpret. "The fee does not cover the cost of
 * staying in range" is the interpretation, and it is the sentence that decides
 * whether the position is worth opening. Both appear: the number because it is
 * checkable, the sentence because it is the finding.
 */
import { labelledLine } from "./labelled-line.js";
import { formatPct } from "./pct.js";
import { formatUsd } from "./usd.js";
import type { RebalanceTax, RebalanceTaxBand } from "../engine/resolution/rebalance-tax.js";

/**
 * What each band means, in the words a reader needs.
 *
 * `undefined` is not `covered`: a pool that earned no fee has no ratio, and
 * reporting that as the best possible band would call a position free to maintain
 * when the truth is that there was nothing to maintain it from.
 */
const BAND_CLAIM: Readonly<Record<RebalanceTaxBand, string>> = {
  undefined:
    "undefined: the position earned no fee in this window, so there is nothing to measure the cost against",
  covered: "the fee covers the cost of staying in range",
  strained: "more than half of everything earned goes back out as rebalance cost",
  negative: "the fee does not cover the cost of staying in range",
};

/** `Tax` — the ratio, its two terms, and the band it falls in. */
export function rebalanceTaxLine(tax: RebalanceTax): string {
  if (tax.ratio === null) {
    return labelledLine("Tax", BAND_CLAIM.undefined);
  }

  const terms =
    `${formatUsd(tax.rebalanceCost)} of rebalance cost against ${formatUsd(tax.feeMid)} of fee`;
  return labelledLine("Tax", `${formatPct(tax.ratio, 0)} \u2014 ${BAND_CLAIM[tax.band]} (${terms})`);
}

/**
 * `Model` — which parts of the ratio were assumed rather than measured.
 *
 * Always emitted, never conditional on the band. A reader who only sees this line
 * when the ratio looks bad would learn that the disclosure is a warning rather than
 * a description, and the next ratio would be trusted more than it should be.
 */
export function rebalanceTaxAssumption(): string {
  return labelledLine(
    "Model",
    "slippage from a config coefficient, not a measurement \u00b7 fee tier is venue-typical when the pool does not report one",
  );
}
