/**
 * Completeness: whether a caller has seen the whole result set.
 *
 * ## The measurement this module exists for
 *
 * `search/pools` has no termination signal. Measured live on the Analyst plan:
 * pages 1, 2, 8, 9, 10, 11 and 20 each returned 20 rows, 140 rows in total, all
 * 140 distinct, with no overlap and no short final page. There is no page at
 * which the API says "that is everything". A paging loop therefore cannot know
 * it finished; it can only know it *stopped*.
 *
 * Those are different claims, and the difference is the whole reason this file
 * exists. "Stopped after 5 pages because the budget ran out" reported as
 * "complete" would tell a reader that a pool is absent from a search when it is
 * merely deeper than page 5. So a loop that hits its own cap reports
 * `incomplete` and names the cap.
 *
 * ## Why `pages` is recorded even when complete
 *
 * Because it is the evidence for the claim. A `complete` result that took one
 * page and a `complete` result that took forty are the same word and very
 * different work, and a reader checking the quota cost of a run needs the count.
 *
 * ## Why an empty first page is complete
 *
 * A nonsense query returns zero rows — measured live. Zero rows in one page is
 * an exhausted result set, not a truncated one, and reporting it as incomplete
 * would make "no such pool" indistinguishable from "I gave up looking".
 */
import type { Completeness } from "../types/market-data.js";

export type CompletenessInput = {
  /** Pages actually fetched. */
  readonly pages: number;
  /** Rows the caller accumulated, after de-duplication. */
  readonly rows: number;
  /**
   * The loop's own page ceiling, when it had one.
   *
   * `null` means the loop was bounded by something else — an empty page, a
   * cursor that stopped moving, or a documented target it reached.
   */
  readonly pageCap: number | null;
  /**
   * True when the loop ended because a page came back empty.
   *
   * The only condition that supports a `complete` claim on a paginated endpoint
   * with no explicit last-page marker.
   */
  readonly endedOnEmptyPage: boolean;
};

/**
 * Classifies a paging run.
 *
 * The order is the order of confidence: an exhausted page set is the only
 * positive evidence available, so it is checked first and everything else is a
 * named limitation.
 */
export function classifyCompleteness(input: CompletenessInput): Completeness {
  if (input.pages === 0) {
    return incomplete(0, "No page was fetched, so nothing is known about the result set.");
  }

  if (input.endedOnEmptyPage) {
    return { status: "complete", reason: null, pages: input.pages };
  }

  if (input.pageCap !== null) {
    return incomplete(
      input.pages,
      `Stopped at the caller's ${String(input.pageCap)}-page ceiling. ` +
        "CoinGecko returns no last-page marker, so more rows may exist.",
    );
  }

  return incomplete(
    input.pages,
    "The loop stopped without an empty page, so the end of the result set was never observed.",
  );
}

function incomplete(pages: number, reason: string): Completeness {
  return { status: "incomplete", reason, pages };
}

/**
 * The sentence a surface prints for a completeness verdict.
 *
 * Co-located with the classifier so the wording cannot drift from the rule that
 * produced it: a screen that printed "all results" for `incomplete` would be
 * contradicting this file.
 */
export function completenessSentence(completeness: Completeness): string {
  if (completeness.status === "complete") {
    return `Complete: the last page came back empty after ${String(completeness.pages)} page(s).`;
  }

  return `Incomplete after ${String(completeness.pages)} page(s). ${completeness.reason ?? ""}`.trim();
}
