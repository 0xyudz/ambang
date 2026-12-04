/**
 * Every sentence the exit-dependency panel can print.
 *
 * ## Why the copy lives in `core/format` and not in the component
 *
 * Two rules are enforced by having one place for the words:
 *
 *   1. The subject is the **position's venue**, never the token. "This pool holds
 *      most of the stable exit" is a statement about a place you put money. "This
 *      token is illiquid" would be a verdict on an asset, which the product's
 *      one-question contract forbids everywhere else and must not make an exception
 *      for here.
 *   2. The share is a bound. Every sentence that prints it says "at most", because
 *      the scan is bounded and the endpoint's ordering makes the computed share an
 *      upper bound. A component that decided to print the number alone would be
 *      overstating the fetch's knowledge.
 */
import { formatPctPoints } from "./pct.js";
import type { ExitDependency } from "../types/exit-dependency.js";

export const EXIT_HEADING = "How much of the exit runs through this pool?";

export const EXIT_LEDE =
  "Your range lives in one pool. This counts the pools that pair the token against a " +
  "stablecoin and asks what share of that reserve sits in this one. A pool that holds " +
  "most of the stable exit is a venue where leaving depends on one place staying open.";

/**
 * The headline. Always a bound, never an exact share.
 *
 * `at most` is load-bearing: the scan is bounded, so the denominator is a lower
 * bound and the share is an upper bound. Saying "holds 87%" would claim a precision
 * the fetch does not have.
 *
 * A `null` share with no reason attached is treated as unstatable rather than as
 * zero. The two fields are produced together, so this cannot happen today — but
 * printing `At most 0.0%` would be the most misleading output the panel could
 * produce, so the fallback is a sentence rather than a number.
 */
export function exitVerdict(reading: ExitDependency): string {
  if (reading.unavailable !== null) return unavailableSentence(reading.unavailable);
  if (reading.sharePct === null) return UNSTATED;

  return `At most ${formatPctPoints(reading.sharePct, 1)} of this token's stable exit sits in this pool.`;
}

const UNSTATED =
  "A share of the stable exit could not be stated for this pool, so none is reported.";

/** The sentence beside the headline, which says what the index adds. */
export function exitSpreadLine(reading: ExitDependency): string {
  if (reading.effectiveVenues === null) {
    return "The exit route could not be measured, so its spread is not reported.";
  }

  const venues = reading.effectiveVenues.toFixed(2);
  return (
    `The stable exit behaves like ${venues} equally-sized venues, so the share above ` +
    "is one pool against a set of alternatives rather than against a single rival."
  );
}

/**
 * What the count covers, stated so a reader can check it.
 *
 * The excluded count is printed rather than hidden: "we counted only stable exits"
 * changes the denominator, and a reader comparing two pools deserves to know that
 * the same rule was applied to both.
 */
export function exitCoverageLine(reading: ExitDependency): string {
  const counted = reading.stableRoutes.length;
  const excluded = reading.excludedRoutes.length;
  const base = `${counted} stable-exit ${counted === 1 ? "pool" : "pools"} counted, ${excluded} other ${excluded === 1 ? "pool" : "pools"} excluded.`;

  if (!reading.truncated) return base;

  return (
    `${base} The scan stopped at its page limit, so pools beyond it exist and are ` +
    "smaller than the smallest one counted — which is why the share is a maximum."
  );
}

/**
 * The disclosure under the panel.
 *
 * Says what the number is not. Reserve is not depth: a pool can hold a large reserve
 * in a narrow band and still move on a modest trade, and this product has no
 * tick-level data to tell the difference. That limitation is the reason there is no
 * price-impact or stress figure anywhere in this panel.
 */
export const EXIT_DISCLOSURE =
  "Counted from the reserve the API publishes for each pool. Reserve is not depth, so " +
  "this is not a price-impact estimate and no stress scenario is computed from it. " +
  "Measured on the snapshot's recorded day; a pool's reserve changes after it.";

function unavailableSentence(reason: NonNullable<ExitDependency["unavailable"]>): string {
  return UNAVAILABLE[reason];
}

/**
 * One sentence per reason, as a table rather than a `switch`.
 *
 * A `switch` over four members would be within the complexity limit, but a table
 * makes it impossible to add a reason and forget a sentence: the record is typed
 * against the union, so `tsc` rejects the build when a case is missing.
 */
const UNAVAILABLE: Readonly<Record<NonNullable<ExitDependency["unavailable"]>, string>> = {
  "no-routes":
    "The API returned no pools for this token, so there is nothing to compare this pool against.",
  "no-stable-route":
    "No pool pairs this token against a stablecoin in the pools observed, so a stable exit share cannot be stated.",
  "this-pool-not-stable":
    "This pool pairs the token against a non-stable asset, so it is not on the token's stable exit path. Its reserve is not compared against a set it is not part of.",
  "this-pool-not-scanned":
    "This pool was not among the pools the scan reached, so nothing was learned about its share of the stable exit. That is a gap in the fetch, not a finding about the venue.",
};
