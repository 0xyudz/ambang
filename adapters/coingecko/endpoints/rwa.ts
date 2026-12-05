/**
 * The RWA catalogue: every wrapper of one tokenized asset.
 *
 * https://docs.coingecko.com/reference/rwas-id
 *
 * ## Why `tokens=true` is the whole point of the call
 *
 * Without it the endpoint returns metadata only. The wrapper list is what makes the
 * comparison possible, and each `tokens[].id` is itself a coin id — the same
 * namespace `/simple/price` takes — so this call is what turns "one asset" into "the
 * set of markets that price it".
 *
 * ## Why `tokenized_market_data` is not requested
 *
 * The aggregate price is deliberately unused. The feature compares wrappers against
 * each other, and a figure for "the asset" would invite exactly the premium-over-the-
 * stock reading the copy forbids. Requesting it and not using it would also cost
 * response size for nothing.
 */
import type { ApiClient, ApiResult } from "../client.js";

export function getRwa(client: ApiClient, rwaId: string): Promise<ApiResult<unknown>> {
  return client.get(`/rwas/${rwaId}`, { tokens: true });
}
