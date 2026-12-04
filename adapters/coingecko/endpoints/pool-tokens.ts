/**
 * Token identities and artwork for one pool.
 *
 * https://docs.coingecko.com/reference/pool-address
 *
 * ## Why the pool resource and not the token resource
 *
 * The pool's `included` array carries both sides of the pair in one call, which is
 * exactly what a card needs to draw two logos beside a pool name. Fetching each token
 * separately would be two calls for the same information and could disagree about a
 * symbol if the two requests straddled a rename.
 *
 * ## Why `include` is spelled out
 *
 * Without `include=base_token,quote_token`, `relationships` carries prefixed ids and
 * no `included` array arrives at all — measured live. The `dex` half is not requested
 * here because a logo record has no use for it; the pool's DEX is already in the
 * snapshot.
 */
import type { ApiClient, ApiResult } from "../client.js";

export function getPoolTokens(
  client: ApiClient,
  network: string,
  poolAddress: string,
): Promise<ApiResult<unknown>> {
  return client.get(`/onchain/networks/${network}/pools/${poolAddress}`, {
    include: "base_token,quote_token",
  });
}
