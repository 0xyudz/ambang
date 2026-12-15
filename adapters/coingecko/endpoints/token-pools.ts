/**
 * Pools for one token, for the exit-dependency scan.
 *
 * https://docs.coingecko.com/reference/top-pools-contract-address
 *
 * ## Why `include=base_token,quote_token` is not optional
 *
 * The exit figure is classified by **mint address**, never by symbol, so the scan
 * needs each route's counterparty mint. That only arrives through `relationships`,
 * which is populated by `include`. A version of this call without it would return
 * pool rows whose counterparty is unknown, and classifying those by parsing the
 * pool's `name` string would be the symbol-matching mistake the whole design avoids.
 *
 * ## Why paging has no "last page" signal
 *
 * The endpoint returns 20 rows per page and reports no total and no cursor. The only
 * way to know the list is exhausted is to receive fewer than 20 rows. `fetchAllTokenPools`
 * therefore stops on a short page, and a full last page means the list **may**
 * continue — which the engine records as `truncated` rather than guessing either way.
 */
import type { ApiClient, ApiResult } from "../client.js";

/** Rows the endpoint returns per page. Measured, not documented. */
export const TOKEN_POOLS_PAGE_SIZE = 20;

export function getTokenPools(
  client: ApiClient,
  network: string,
  tokenAddress: string,
  page: number,
): Promise<ApiResult<unknown>> {
  return client.get(`/onchain/networks/${network}/tokens/${tokenAddress}/pools`, {
    page,
    include: "base_token,quote_token,dex",
  });
}
