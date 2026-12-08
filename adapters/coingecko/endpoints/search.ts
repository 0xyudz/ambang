/**
 * Pool search: `/onchain/search/pools`.
 *
 * https://docs.coingecko.com/reference/pools-search
 *
 * ## What was verified live, and what it changes
 *
 * `query` and `network` are the parameters that matter; a nonsense query returns
 * zero rows rather than an error, which is why "no results" is a complete answer
 * and not a failure. `include=dex` works and adds a `included` array of DEX
 * objects.
 *
 * ## The pagination finding this module is built around
 *
 * There is **no last-page signal**. Measured on the Analyst plan: pages 1, 2, 8,
 * 9, 10, 11 and 20 each returned 20 rows, 140 rows total, all 140 distinct, no
 * overlap, and no short final page. The API will happily serve page 20 forever.
 *
 * So `searchPools` does not claim to have found everything. It fetches up to a
 * caller-supplied page ceiling, de-duplicates by id, and reports the run through
 * `classifyCompleteness`, which can only say `complete` when a page came back
 * empty. A caller that needs "is this pool in the search results?" must read the
 * completeness verdict before treating a miss as absence — a pool can simply be
 * deeper than the ceiling.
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
import { classifyCompleteness } from "../../../core/market/completeness.js";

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
  readonly includeDex?: boolean;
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
  if (options.includeDex === true) params.include = "dex";

  return client.get("/onchain/search/pools", params);
}

/**
 * Pages through search results up to `maxPages`, de-duplicating by id.
 *
 * Stops early on an empty page — the only condition that supports a `complete`
 * verdict — or on a page whose ids are all already seen, which means the API
 * started repeating itself and further pages cannot add anything.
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
  const seen = new Map<string, RawSearchRow>();
  const included: unknown[] = [];
  const run = { pages: 0, endedOnEmptyPage: false };

  while (run.pages < options.maxPages) {
    const page = await fetchPage(client, options, run.pages + 1);
    run.pages += 1;

    const rows = readRows(page);
    if (rows.length === 0) {
      run.endedOnEmptyPage = true;
      break;
    }

    if (!absorb(rows, seen)) break;
    included.push(...readIncluded(page));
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

/** Fetches one page, turning a transport failure into a thrown error. */
async function fetchPage(
  client: ApiClient,
  options: SearchPoolsOptions,
  page: number,
): Promise<RawSearchResponse> {
  const result = await getSearchPools(client, options, page);
  if (result.ok) return result.data;

  throw new Error(
    `searchPools: page ${String(page)} failed with status ${String(result.status)}: ${result.error}`,
  );
}

/** Adds rows, reporting false when the page added nothing new. */
function absorb(rows: readonly RawSearchRow[], seen: Map<string, RawSearchRow>): boolean {
  let added = 0;

  for (const row of rows) {
    const id = typeof row.id === "string" ? row.id : null;
    if (id === null || seen.has(id)) continue;
    seen.set(id, row);
    added += 1;
  }

  return added > 0;
}

function readRows(body: RawSearchResponse): readonly RawSearchRow[] {
  if (!Array.isArray(body.data)) {
    throw new Error("searchPools: response has no `data` array");
  }

  return body.data.filter((row): row is RawSearchRow => typeof row === "object" && row !== null);
}

function readIncluded(body: RawSearchResponse): readonly unknown[] {
  return Array.isArray(body.included) ? body.included : [];
}
