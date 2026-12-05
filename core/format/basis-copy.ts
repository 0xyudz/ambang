/**
 * Every sentence the wrapper-basis panel can print.
 *
 * ## Why the copy lives in `core/format` and not in the component
 *
 * Three rules are enforced by having one place for the words:
 *
 *   1. The subject is the **venue**, never the asset. "This pool's unit of account is
 *      priced above its cheapest sibling" is a statement about a place you put money.
 *      "This stock is mispriced" would be a verdict on an asset, which the product's
 *      one-question contract forbids everywhere else.
 *   2. The figure is a **spread between wrappers**, never a premium over the share
 *      price. Coingecko states that RWA values reflect the aggregated onchain
 *      tokenized market rather than the underlying asset's spot market, so no "true"
 *      price exists in this data. Calling the gap a premium over the stock would be
 *      a claim the source explicitly disclaims.
 *   3. The figure is a **lower bound**. The catalogue pages and the price set is
 *      filtered by volume, so an unread cheaper wrapper can only shrink the measured
 *      spread. Every sentence that prints it says "at least".
 */
import { formatPctPoints } from "./pct.js";
import { formatUsdCompact, formatUsdPrice } from "./usd.js";
import type { WrapperBasis, WrapperBasisUnavailable } from "../types/wrapper-basis.js";

export const BASIS_HEADING = "Is this pool quoting the asset, or one wrapper of it?";

export const BASIS_LEDE =
  "A tokenized stock is not one token: the same underlying is issued as several " +
  "wrappers, each priced by its own market. This pool holds one of them. The figures " +
  "below are that wrapper against its siblings, so a reader can see whether the range " +
  "was drawn around the asset or around one issuer's unit of account.";

/**
 * The headline.
 *
 * `at least` is load-bearing for the reason in the header: both bounds compose in the
 * same direction, so the measured gap can only be smaller than the true one. Saying
 * "trades 1.07% above" would claim a precision the fetch does not have.
 *
 * A `null` spread with no reason attached is treated as unstatable rather than as
 * zero — printing "0.0%" would claim the wrappers agree.
 */
export function basisVerdict(reading: WrapperBasis): string {
  if (reading.unavailable !== null) return unavailableSentence(reading.unavailable);
  if (reading.spreadPct === null) return UNSTATED;
  if (reading.spreadPct === 0) return cheapestSentence(reading);

  return (
    `At least ${formatPctPoints(reading.spreadPct, 2)} above the cheapest wrapper of ` +
    "the same asset that traded enough to be priced."
  );
}

const UNSTATED = "A spread between wrappers could not be stated for this pool, so none is reported.";

/** The honest sentence when this pool *is* the cheapest: a measurement, not an absence. */
function cheapestSentence(reading: WrapperBasis): string {
  const others = reading.countedCount - 1;
  return (
    "This pool's wrapper is the cheapest of the wrappers that traded enough to be " +
    `priced — ${others} ${others === 1 ? "sibling is" : "siblings are"} dearer.`
  );
}

/**
 * How wide the whole set is, beside the headline.
 *
 * Printed because a single gap says nothing about whether the wrapper market agrees
 * with itself. On the tracked assets the full range is 1.1% to 2.8%, which is the
 * context that makes a 1.07% reading interpretable rather than alarming.
 */
export function basisRangeLine(reading: WrapperBasis): string {
  const { cheapest, dearest } = reading;
  if (cheapest === null || dearest === null || cheapest.priceUsd === null || dearest.priceUsd === null) {
    return "The spread across wrappers is not reported, because fewer than two were priced.";
  }

  const width = (dearest.priceUsd / cheapest.priceUsd - 1) * 100;
  return (
    `Across ${reading.countedCount} priced wrappers the full range is ${formatPctPoints(width, 2)}, ` +
    `from ${formatUsdPrice(cheapest.priceUsd)} to ${formatUsdPrice(dearest.priceUsd)}.`
  );
}

/**
 * What the count covers, stated so a reader can check it.
 *
 * The excluded count and the floor are printed rather than hidden: the floor changes
 * which rows count, and a reader comparing two wrappers deserves to know the same
 * rule was applied to both.
 */
export function basisCoverageLine(reading: WrapperBasis): string {
  const total = reading.quotes.length;
  const excluded = total - reading.countedCount;
  const floor = formatUsdCompact(reading.minLiquidityUsd);
  const base =
    `${reading.countedCount} of ${total} ${total === 1 ? "wrapper" : "wrappers"} cleared the ` +
    `${floor} 24-hour volume floor; ` +
    (excluded === 0
      ? "every wrapper is counted."
      : `the other ${excluded} are listed but not counted, because they traded less or the API published no price.`);

  if (!reading.truncated) return base;

  return (
    `${base} The wrapper catalogue stopped at its page limit, so further wrappers may exist — ` +
    "which is why the spread is a minimum rather than a measurement."
  );
}

/**
 * The disclosure under the panel.
 *
 * Says what the number is not, in the order a reader would otherwise assume wrongly:
 * not a premium over the share price, not a signal, not executable.
 */
export const BASIS_DISCLOSURE =
  "Both prices are the aggregated onchain tokenized market that Coingecko publishes, not the " +
  "underlying share's spot price, so this is dispersion between wrappers and not a premium over " +
  "the stock. Nothing here says which wrapper is the right one to hold: the gap may reflect " +
  "redemption terms, transfer restrictions or venue depth that this data does not contain, and " +
  "it is not executable as an arbitrage across chains or issuers. Measured on the recorded day.";

function unavailableSentence(reason: WrapperBasisUnavailable): string {
  return UNAVAILABLE[reason];
}

/**
 * One sentence per reason, as a table rather than a `switch`.
 *
 * The record is typed against the union, so `tsc` rejects the build when a reason is
 * added without a sentence.
 */
const UNAVAILABLE: Readonly<Record<WrapperBasisUnavailable, string>> = {
  "not-a-tokenized-asset":
    "This pool's token is not a tokenized real-world asset, so it has no wrapper market to compare against. Most pairs have no second wrapper, and this panel says so rather than implying a basis of zero.",
  "no-sibling-wrapper":
    "This asset is issued as a single wrapper on this network, so there is no sibling to price it against.",
  "this-pool-not-counted":
    "The wrapper this pool holds did not trade enough in the last 24 hours to be priced, so a spread computed from its siblings would not describe the position you are actually in.",
  "too-few-quotes":
    "This pool's wrapper was priced, but no other wrapper of the same asset cleared the liquidity floor, so there is nothing to compare it against.",
};
