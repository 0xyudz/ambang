/**
 * The per-wrapper rules: is this quote usable, and what is one wrapper worth
 * against another.
 *
 * ## Why the counting rule is here and not in the mapper
 *
 * The mapper's job is to turn JSON into numbers without judging them. Whether a
 * quote is *usable as evidence* is a rule about the market, and it belongs beside
 * the arithmetic that consumes it so the two cannot drift: a mapper that quietly
 * dropped thin wrappers would leave the panel unable to say how many it excluded.
 *
 * ## Why an untraded wrapper is excluded rather than zero-weighted
 *
 * One tracked asset had a wrapper reporting a zero 24-hour volume. Its price is not
 * a lie, but it is not a market either — it is the last value someone left behind.
 * Averaging it in would let the least meaningful row in the table set the widest
 * spread the feature can report, which is the opposite of what the floor is for.
 *
 * ## Why a null price is not a zero price
 *
 * The API returns wrappers it has no price for. Treating that as `0` would make every
 * such wrapper the cheapest by an enormous margin and make the spread meaningless.
 * `null` propagates as "not counted" instead.
 */
import type { WrapperBasisUnavailable } from "../../types/wrapper-basis.js";

/**
 * One wrapper as the engine sees it.
 *
 * Deliberately free of the API's shape and of the recorded file's shape: both the
 * recorder and the browser map into this, so a change in either never reaches the
 * arithmetic.
 */
export type RawWrapperQuote = {
  readonly coinId: string;
  readonly symbol: string;
  readonly name: string;
  readonly issuerId: string | null;
  readonly issuerName: string | null;
  readonly priceUsd: number | null;
  readonly volumeUsd: number | null;
  /** The mint on this network, or `null` when the wrapper does not exist here. */
  readonly mint: string | null;
};

/**
 * Whether a quote may anchor or be compared in the basis.
 *
 * Both conditions are required. A price with no volume is a stale mark; a volume
 * with no price is a trade the API could not value. Neither is evidence of what the
 * asset is worth, so neither counts.
 */
export function isCounted(quote: RawWrapperQuote, minLiquidityUsd: number): boolean {
  if (quote.priceUsd === null || !Number.isFinite(quote.priceUsd) || quote.priceUsd <= 0) return false;
  if (quote.volumeUsd === null || !Number.isFinite(quote.volumeUsd)) return false;

  return quote.volumeUsd >= minLiquidityUsd;
}

/**
 * Cheapest first, unpriced last.
 *
 * Unpriced wrappers are sorted to the bottom rather than dropped, because "this
 * wrapper exists but the API has no price for it" is a fact the table should show.
 * Sorting them to the top by treating their price as zero would put the least
 * informative rows where the reader looks first.
 */
export function sortQuotes(quotes: readonly RawWrapperQuote[]): readonly RawWrapperQuote[] {
  return [...quotes].sort(compareQuotes);
}

function compareQuotes(left: RawWrapperQuote, right: RawWrapperQuote): number {
  if (left.priceUsd === null && right.priceUsd === null) return left.coinId.localeCompare(right.coinId);
  if (left.priceUsd === null) return 1;
  if (right.priceUsd === null) return -1;

  return left.priceUsd - right.priceUsd;
}

/**
 * One wrapper's price against the cheapest counted wrapper, as a percentage.
 *
 * `null` rather than `0` when the denominator is unusable: a zero cheapest price is
 * a broken reading, and reporting `0%` would claim the two wrappers agree when
 * nothing was measured.
 *
 * A genuine `0` is returned when the wrapper under test *is* the cheapest — that is a
 * measurement, not an absence, and the copy distinguishes the two.
 */
export function spreadPctOf(thisPriceUsd: number | null, cheapestPriceUsd: number | null): number | null {
  if (thisPriceUsd === null || cheapestPriceUsd === null) return null;
  if (!(cheapestPriceUsd > 0)) return null;

  return (thisPriceUsd / cheapestPriceUsd - 1) * 100;
}

/**
 * The reason a basis could not be stated, or `null` when it could.
 *
 * The order is the order in which the facts become knowable, and each earlier reason
 * explains the later ones:
 *
 *   1. Not a tokenized asset — nothing downstream exists.
 *   2. Fewer than two wrappers — there is no sibling to compare against.
 *   3. This wrapper was not priced — a spread computed without it would not describe
 *      the position the reader is actually in.
 *   4. Fewer than two counted wrappers — this one is priced, but alone.
 *
 * `this-pool-not-counted` deliberately outranks `too-few-quotes`: when the reader's
 * own wrapper is the one that failed the floor, that is the finding, and reporting
 * "too few quotes" would hide the row that explains why.
 */
export function basisUnavailable(input: {
  readonly hasCoin: boolean;
  readonly quoteCount: number;
  readonly thisCounted: boolean;
  readonly countedCount: number;
}): WrapperBasisUnavailable | null {
  if (!input.hasCoin) return "not-a-tokenized-asset";
  if (input.quoteCount < 2) return "no-sibling-wrapper";
  if (!input.thisCounted) return "this-pool-not-counted";
  if (input.countedCount < 2) return "too-few-quotes";

  return null;
}
