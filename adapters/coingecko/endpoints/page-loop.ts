/**
 * The paging loop every CoinGecko list endpoint in this repo shares.
 *
 * ## Why this is one module
 *
 * Three endpoints are read as lists — `search/pools`, `new_pools` and
 * `trending_pools` — and all three were measured to behave identically in the way
 * that matters: **20 rows per page, no total, no cursor, and no last-page marker**.
 * Page 20 of `search/pools` returned 20 fresh rows; page 40 of `new_pools`
 * returned 20; page 20 of `trending_pools` returned 20. None of them ever says
 * "that was everything".
 *
 * A loop written three times would be three chances to terminate on a row count
 * instead of on an empty page, and the mistake is silent: a truncated list renders
 * as a complete one. So the loop lives here once, and each endpoint supplies only
 * its own page fetch.
 *
 * ## What `complete` is allowed to mean
 *
 * `classifyCompleteness` can only answer `complete` when a page came back empty.
 * A loop that stopped at its own ceiling reports `incomplete` and names the
 * ceiling, because "I stopped looking" and "there is nothing more" are different
 * findings and only one of them is about the market.
 *
 * ## Why de-duplication is by `id`
 *
 * `id` is what each endpoint keys on, and it is the value the API considers
 * distinct. Keying on a derived field would merge rows the API treats as separate
 * and hide exactly the inconsistency a reader would want to know about.
 */
import { classifyCompleteness } from "../../../core/market/completeness.js";
import type { Completeness } from "../../../core/types/market-data.js";

/** The only field this loop reads from a row. Each endpoint's row type satisfies it. */
export type PagedRow = { readonly id?: unknown };

/** One page, already reduced to the two arrays a caller can use. */
export type PagedPage = {
  readonly rows: readonly PagedRow[];
  readonly included: readonly unknown[];
};

export type PageThroughOptions = {
  /** How many pages to fetch at most. Required: no endpoint here terminates itself. */
  readonly maxPages: number;
  /**
   * Fetches one page, 1-based.
   *
   * Must **throw** on a failed request rather than returning an empty page. A page
   * that failed and a page that was empty are indistinguishable to the loop, and
   * reading the first as the second would report a truncated list as complete.
   */
  readonly fetchPage: (page: number) => Promise<PagedPage>;
};

export type PageThroughResult = {
  readonly rows: readonly PagedRow[];
  readonly included: readonly unknown[];
  readonly completeness: Completeness;
};

/**
 * Pages until the ceiling, an empty page, or a page that adds nothing.
 *
 * The third stop condition is not defensive padding: an endpoint that begins
 * repeating itself cannot be paged past, and continuing would spend metered quota
 * for rows already held. It is reported as `incomplete` by the classifier, which
 * is correct — the end of the list was never observed.
 */
export async function pageThrough(options: PageThroughOptions): Promise<PageThroughResult> {
  const seen = new Map<string, PagedRow>();
  const included: unknown[] = [];
  const run = { pages: 0, endedOnEmptyPage: false };

  while (run.pages < options.maxPages) {
    const page = await options.fetchPage(run.pages + 1);
    run.pages += 1;

    if (page.rows.length === 0) {
      run.endedOnEmptyPage = true;
      break;
    }

    if (!absorb(page.rows, seen)) break;
    included.push(...page.included);
  }

  return {
    rows: [...seen.values()],
    included,
    completeness: classifyCompleteness({
      pages: run.pages,
      rows: seen.size,
      pageCap: options.maxPages,
      endedOnEmptyPage: run.endedOnEmptyPage,
    }),
  };
}

/** Adds rows, reporting false when the page added nothing new. */
function absorb(rows: readonly PagedRow[], seen: Map<string, PagedRow>): boolean {
  let added = 0;

  for (const row of rows) {
    const id = typeof row.id === "string" ? row.id : null;
    if (id === null || seen.has(id)) continue;
    seen.set(id, row);
    added += 1;
  }

  return added > 0;
}
