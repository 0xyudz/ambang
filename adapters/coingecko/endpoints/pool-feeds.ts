/**
 * The two discovery feeds: newest pools and trending pools.
 *
 * https://docs.coingecko.com/reference/latest-pools-network
 * https://docs.coingecko.com/reference/trending-pools-network
 *
 * ## The two paths, and the slug that is a 404
 *
 * New pools is `GET /onchain/networks/{network}/new_pools` and its reference page
 * is `latest-pools-network`. The obvious slug `new-pools-network` is a **404** —
 * checked, not assumed — so the citation above is the one that resolves. Trending
 * is `GET /onchain/networks/{network}/trending_pools` at `trending-pools-network`.
 *
 * ## What was measured live (Solana, Analyst plan)
 *
 * Both endpoints return `{ data: [...], included: [...] }`, where each row has the
 * **same resource shape as a search row**: `attributes` carries `address`, `name`,
 * `base_token_price_usd`, `reserve_in_usd`, `volume_usd.h24`, `transactions.h24`,
 * `fdv_usd`, `market_cap_usd`, `price_change_percentage` and `pool_created_at`, and
 * `relationships` carries `base_token`, `quote_token` and `dex`. Neither carries
 * `pool_fee_percentage` or `locked_liquidity_percentage` (the keys are absent, not
 * null). That is why these rows are mapped with `mapPoolRecord` — the same mapper
 * the search path uses — rather than with a third row mapper that would drift.
 *
 * Paging, measured: 20 rows per page on both, with **no total, no cursor and no
 * last-page marker**. `new_pools` page 2 and page 40 both returned 20 rows;
 * `trending_pools` page 2 and page 20 both returned 20 rows. Pages 1 and 2 of each
 * shared zero ids. So the loop is `pageThrough`, which can only report `complete`
 * when a page comes back empty, and `incomplete` when it stopped at the caller's
 * ceiling.
 *
 * ## The `duration` parameter, which is an enum and not a range
 *
 * `trending_pools` accepts `duration` ∈ `5m`, `1h`, `6h`, `24h`. Measured:
 * `duration=1h` → 200, `duration=7d` → **400**. An unsupported value is rejected
 * rather than ignored, so this module only ever sends a member of that set.
 *
 * ## The one thing `new_pools` is not
 *
 * Its reference page states it includes pools created within the past **48 hours**.
 * A pool absent from this feed has therefore not been disproved to exist — it is
 * either older than 48 hours or deeper than the page ceiling. Nothing here reports
 * absence as a finding.
 *
 * ## Why `include` asks for tokens and the dex
 *
 * The pair is classified by mint address, never by the display name, so the token
 * resources have to arrive in `included`. Without them every row would carry
 * `baseToken: absent` and the surface would have to guess the pair from `name`.
 */
import type { ApiClient, ApiResult } from "../client.js";
import type { Completeness } from "../../../core/types/market-data.js";
import { pageThrough } from "./page-loop.js";
import { LIST_INCLUDE } from "./search.js";
import type { PagedPage } from "./page-loop.js";
/** `trending_pools` durations, exactly as the endpoint accepts them. */
export const TRENDING_DURATIONS = ["5m", "1h", "6h", "24h"] as const;
export type TrendingDuration = (typeof TRENDING_DURATIONS)[number];

/**
 * The `include` set both feeds are read with.
 *
 * The same list search uses — `LIST_INCLUDE` in `search.ts`, where the measurement that
 * makes it load-bearing is recorded. Aliased rather than re-declared so the two cannot
 * drift into asking for different resources and producing records that cannot be compared.
 */
export const FEED_INCLUDE = LIST_INCLUDE;

/** One row as either feed returns it. `attributes` is validated by the mapper. */
export type RawFeedRow = {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly attributes?: unknown;
  readonly relationships?: unknown;
};

export type RawFeedResponse = {
  readonly data?: unknown;
  readonly included?: unknown;
};

export type FeedPoolsOptions = {
  readonly network: string;
  /** Required: neither feed terminates on its own, so the ceiling is the caller's decision. */
  readonly maxPages: number;
};

export type TrendingPoolsOptions = FeedPoolsOptions & {
  /** Absent means the endpoint's own default, which is not documented as a value here. */
  readonly duration?: TrendingDuration;
};

export type FeedPoolsResult = {
  readonly rows: readonly RawFeedRow[];
  readonly included: readonly unknown[];
  readonly completeness: Completeness;
};

export function getNewPools(
  client: ApiClient,
  options: FeedPoolsOptions,
  page: number,
): Promise<ApiResult<RawFeedResponse>> {
  return client.get(`/onchain/networks/${options.network}/new_pools`, {
    page,
    include: FEED_INCLUDE,
  });
}

export function getTrendingPools(
  client: ApiClient,
  options: TrendingPoolsOptions,
  page: number,
): Promise<ApiResult<RawFeedResponse>> {
  const params: Record<string, string | number | boolean> = { page, include: FEED_INCLUDE };
  if (options.duration !== undefined) params.duration = options.duration;

  return client.get(`/onchain/networks/${options.network}/trending_pools`, params);
}

/** Pages the newest-pools feed up to `maxPages`. Throws on a failed page. */
export function fetchNewPools(
  client: ApiClient,
  options: FeedPoolsOptions,
): Promise<FeedPoolsResult> {
  return readFeed((page) => getNewPools(client, options, page), options.maxPages, "new_pools");
}

/** Pages the trending feed up to `maxPages`. Throws on a failed page. */
export function fetchTrendingPools(
  client: ApiClient,
  options: TrendingPoolsOptions,
): Promise<FeedPoolsResult> {
  return readFeed(
    (page) => getTrendingPools(client, options, page),
    options.maxPages,
    "trending_pools",
  );
}

/**
 * The shared half: page, and reduce each page to rows plus included resources.
 *
 * `label` is the upstream feed name and appears only in the thrown message, so a
 * failed page says which feed failed without quoting the response body.
 */
async function readFeed(
  getPage: (page: number) => Promise<ApiResult<RawFeedResponse>>,
  maxPages: number,
  label: string,
): Promise<FeedPoolsResult> {
  const result = await pageThrough({
    maxPages,
    fetchPage: (page) => readFeedPage(getPage, page, label),
  });

  return {
    rows: result.rows as readonly RawFeedRow[],
    included: result.included,
    completeness: result.completeness,
  };
}

async function readFeedPage(
  getPage: (page: number) => Promise<ApiResult<RawFeedResponse>>,
  page: number,
  label: string,
): Promise<PagedPage> {
  const result = await getPage(page);
  if (!result.ok) {
    throw new Error(
      `${label}: page ${String(page)} failed with status ${String(result.status)}: ${result.error}`,
    );
  }

  return {
    rows: readRows(result.data, label),
    included: Array.isArray(result.data.included) ? result.data.included : [],
  };
}

function readRows(body: RawFeedResponse, label: string): readonly RawFeedRow[] {
  if (!Array.isArray(body.data)) {
    throw new Error(`${label}: response has no \`data\` array`);
  }

  return body.data.filter((row): row is RawFeedRow => typeof row === "object" && row !== null);
}
