/**
 * Resolving a mint to the coin id that names it.
 *
 * https://docs.coingecko.com/reference/token-info-contract-address
 *
 * ## Why this endpoint and not `/coins/list?include_platform=true`
 *
 * Both work, and the list was measured: 21,071 rows, and the tracked mint resolved to
 * `micron-technology-backpack-securities`. But that call downloads every token
 * Coingecko knows to answer a question about one, which is 21,071 rows of quota for a
 * single lookup. This endpoint answers the same question for one address and returns
 * the id in a field named for it.
 *
 * ## Why the id is read from `coingecko_coin_id` and not reconstructed from the name
 *
 * The name is `Micron Technology - Backpack Securities`. Deriving
 * `micron-technology-backpack-securities` from it happens to work today and would
 * break on the first asset whose display name differs from its slug. The field exists,
 * so it is read.
 */
import type { ApiClient, ApiResult } from "../client.js";

export function getTokenInfo(
  client: ApiClient,
  network: string,
  tokenAddress: string,
): Promise<ApiResult<unknown>> {
  return client.get(`/onchain/networks/${network}/tokens/${tokenAddress}/info`);
}
