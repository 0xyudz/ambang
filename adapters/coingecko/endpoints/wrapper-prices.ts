/**
 * Multi-asset price lookup, for the wrapper basis.
 *
 * https://docs.coingecko.com/reference/simple-price
 *
 * ## Why one call instead of one per wrapper
 *
 * The tracked assets have 10, 11 and 14 wrappers. Asking for them one at a time would
 * multiply the quota by an order of magnitude for numbers that must be read at the
 * *same instant* to be comparable. `/simple/price` takes a comma-separated id list and
 * returns one cache timestamp for the batch, which is the property that makes a
 * cross-venue spread meaningful rather than an artefact of when each request landed.
 *
 * ## Why volume is requested alongside price
 *
 * The liquidity floor needs a 24-hour volume per wrapper, and asking for it in the
 * same call keeps the price and the volume describing the same moment.
 */
import type { ApiClient, ApiResult } from "../client.js";

export function getWrapperPrices(
  client: ApiClient,
  coinIds: readonly string[],
): Promise<ApiResult<unknown>> {
  return client.get("/simple/price", {
    ids: coinIds.join(","),
    vs_currencies: "usd",
    include_market_cap: true,
    include_24hr_vol: true,
    include_last_updated_at: true,
  });
}
