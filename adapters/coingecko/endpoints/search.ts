/**
 * Pool search: `/onchain/search/pools`.
 *
 * https://docs.coingecko.com/reference/search-pools
 *
 * ## What was verified live, and what it changes
 *
 * `query` and `network` are the parameters that matter; a nonsense query returns
 * zero rows rather than an error, which is why "no results" is a complete answer
 * and not a failure. `include` accepts the same comma-separated list the feeds use:
 * measured on one pool, `include=dex` returned one `included` resource and a row
 * whose token relationships resolved to nothing, while
 * `include=base_token,quote_token,dex` returned three and resolved both tokens.
 * `LIST_INCLUDE` is that list.
 *
 * ## The pagination finding this module is built around
 *
 * There is **no last-page signal**. Measured on the Analyst plan: pages 1, 2, 8,
 * 9, 10, 11 and 20 each returned 20 rows, 140 rows total, all 140 distinct, no
 * overlap, and no short final page. The API will happily serve page 20 forever.
 *
 * The reference page states one constraint the measurement cannot see: "Pagination
 * beyond 10 pages requires Analyst plan or above". A Basic key therefore fails at page
 * 11 with an authorization error rather than returning an empty page, which would
 * otherwise be indistinguishable from exhaustion. This module does not need to enforce
 * it — `application/market-api/validate.ts` clamps `MAX_SEARCH_PAGES` to 3, well inside
 * the limit — but the ceiling is a plan constraint, not only a quota one, so a future
 * increase past 10 would silently start failing on Basic keys. That is why the number
 * is documented here rather than left as a bare constant.
 *
 * So `searchPools` does not claim to have found everything. It fetches up to a
 * caller-supplied page ceiling, de-duplicates by id, and reports the run through
 * `classifyCompleteness`, which can only say `complete` when a page came back
 * empty. A caller that needs "is this pool in the search results?" must read the
 * completeness verdict before treating a miss as absence — a pool can simply be
 * deeper than the ceiling.
 *
 * The loop itself lives in `page-loop.ts`, shared with `new_pools` and
 * `trending_pools`, which were measured to page identically. What is specific to
 * this endpoint is the path, the two parameters, and the `include` list.
 *
 * ## Why de-duplication is by `id` and not by address
 *
 * `id` is `solana_`-prefixed and is what the endpoint actually keys on; two rows
 * for one pool would be an API inconsistency, not a legitimate duplicate. Keying
 * on the raw address would also merge rows the API considers distinct, which
 * would hide exactly that inconsistency.
 */
import type { ApiClient, ApiResult } from "../client.js";
import type { Completeness } from "../../../core/types/market-data.js";
import { pageThrough } from "./page-loop.js";
import type { PagedPage } from "./page-loop.js";

/**
 * The `include` list every list read asks for.
 *
 * Measured on `/onchain/search/pools` for one pool: `include=dex` returned **one**
 * `included` resource and a row whose token relationships resolved to nothing, while
 * `include=base_token,quote_token,dex` returned **three** and resolved both tokens. The
 * pair is classified by mint address and never by display name, so without the token
 * resources every row would carry `baseToken: absent` and a surface would have to guess
 * the pair from `name` — which is how a ticker collision becomes a comparison.
 *
 * One constant, used by search and both feeds, because the three endpoints were measured
 * to accept the same list.
 */
export const LIST_INCLUDE = "base_token,quote_token,dex";

/** One row as the endpoint returns it. `attributes` is validated by the mapper. */
export type RawSearchRow = {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly attributes?: unknown;
  readonly relationships?: unknown;
};

export type RawSearchResponse = {
  readonly data?: unknown;
  readonly included?: unknown;
};

export type SearchPoolsOptions = {
  readonly query: string;
  readonly network: string;
  /**
   * How many pages to fetch at most.
   *
   * Required rather than defaulted: the endpoint never terminates, so the
   * ceiling is a decision the caller has to make and be able to explain. A
   * default here would let a caller believe it had asked for everything.
   */
  readonly maxPages: number;
  /**
   * The related resources to ask for, as the endpoint's `include` list.
   *
   * Absent means none. This is a string rather than a boolean because the endpoint
   * accepts the same comma-separated list the feeds use, and the token resources are
   * what let a result be classified by mint address instead of by display name —
   * measured: `include=dex` returns one `included` resource and a row whose token
   * relationships resolve to nothing, while `include=base_token,quote_token,dex`
   * returns three and resolves both.
   */
  readonly include?: string;
};

export type SearchPoolsResult = {
  readonly rows: readonly RawSearchRow[];
  readonly included: readonly unknown[];
  readonly completeness: Completeness;
};

export function getSearchPools(
  client: ApiClient,
  options: SearchPoolsOptions,
  page: number,
): Promise<ApiResult<RawSearchResponse>> {
  const params: Record<string, string | number | boolean> = {
    query: options.query,
    network: options.network,
    page,
  };
  if (options.include !== undefined) params.include = options.include;

  return client.get("/onchain/search/pools", params);
}

/**
 * Pages through search results up to `maxPages`, de-duplicating by id.
 *
 * Throws on a failed request rather than returning a partial result with no
 * explanation: a caller that received `rows: []` plus a `429` would have to
 * inspect a status field to learn the search never ran, and the natural mistake
 * is to render the empty list as "no such pool".
 */
export async function searchPools(
  client: ApiClient,
  options: SearchPoolsOptions,
): Promise<SearchPoolsResult> {
  const result = await pageThrough({
    maxPages: options.maxPages,
    fetchPage: (page) => readPage(client, options, page),
  });

  return {
    rows: result.rows as readonly RawSearchRow[],
    included: result.included,
    completeness: result.completeness,
  };
}

/** Fetches one page, turning a transport failure into a thrown error. */
async function readPage(
  client: ApiClient,
  options: SearchPoolsOptions,
  page: number,
): Promise<PagedPage> {
  const result = await getSearchPools(client, options, page);
  if (!result.ok) {
    throw new Error(
      `searchPools: page ${String(page)} failed with status ${String(result.status)}: ${result.error}`,
    );
  }

  return {
    rows: readRows(result.data),
    included: Array.isArray(result.data.included) ? result.data.included : [],
  };
}

function readRows(body: RawSearchResponse): readonly RawSearchRow[] {
  if (!Array.isArray(body.data)) {
    throw new Error("searchPools: response has no `data` array");
  }

  return body.data.filter((row): row is RawSearchRow => typeof row === "object" && row !== null);
}
