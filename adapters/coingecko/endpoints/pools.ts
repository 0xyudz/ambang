/**
 * Pool discovery and lookup.
 *
 * Thin on purpose: each function builds a path, calls the client, and returns
 * the raw body. No mapping happens here, so a mapping bug can never look like a
 * transport bug.
 *
 * Shapes below were verified against the live API, not only the docs. Where the
 * two differ, the comment says so — the `data.id` prefix is the important one.
 */
import type { ApiClient, ApiResult } from "../client.js";

/**
 * https://docs.coingecko.com/reference/pools-list
 *
 * `sort` accepts **only** `h24_volume_usd_desc` and `h24_tx_count_desc` on this
 * endpoint. Any other value returns a 400, not a silently unsorted page — this
 * was measured live in Phase 0 and is not stated on the reference page.
 */
export type TopPoolsSort = "h24_volume_usd_desc" | "h24_tx_count_desc";

export type TopPoolsOptions = {
  readonly page?: number;
  readonly sort?: TopPoolsSort;
  /** `include=dex` adds the DEX objects to `included`. */
  readonly includeDex?: boolean;
};

export function getTopPools(
  client: ApiClient,
  network: string,
  options: TopPoolsOptions = {},
): Promise<ApiResult<unknown>> {
  const params: Record<string, string | number | boolean> = {
    page: options.page ?? 1,
    sort: options.sort ?? "h24_volume_usd_desc",
  };
  if (options.includeDex === true) params.include = "dex";

  return client.get(`/onchain/networks/${network}/pools`, params);
}

/**
 * https://docs.coingecko.com/reference/pool-address
 *
 * `pool` is the **raw on-chain address**, not the `solana_`-prefixed `data.id`
 * that the list endpoint returns. Passing the prefixed id yields a 404 —
 * measured live while recording the fixtures. Callers should take
 * `attributes.address`, never `id`.
 */
export function getPool(
  client: ApiClient,
  network: string,
  pool: string,
  includeDex = true,
): Promise<ApiResult<unknown>> {
  return client.get(`/onchain/networks/${network}/pools/${pool}`, includeDex ? { include: "dex" } : {});
}

export type MegaFilterOptions = {
  readonly networks?: string;
  readonly page?: number;
  readonly sort?: TopPoolsSort;
  /** Only pools with at least this much reserve, in USD. */
  readonly reserveInUsdMin?: number;
};

/**
 * https://docs.coingecko.com/reference/pools-megafilter
 *
 * Useful for discovery by liquidity rather than volume. The filter runs before
 * paging, so a high threshold can return fewer rows than `per_page` without
 * meaning the result set is exhausted.
 */
export function getMegaFilterPools(
  client: ApiClient,
  options: MegaFilterOptions = {},
): Promise<ApiResult<unknown>> {
  const params: Record<string, string | number | boolean> = {
    page: options.page ?? 1,
    sort: options.sort ?? "h24_volume_usd_desc",
  };
  if (options.networks !== undefined) params.networks = options.networks;
  if (options.reserveInUsdMin !== undefined) params.reserve_in_usd_min = options.reserveInUsdMin;

  return client.get("/onchain/pools/megafilter", params);
}
