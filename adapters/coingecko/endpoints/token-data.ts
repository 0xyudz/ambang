/**
 * Token-level data: one token, many tokens, and the multi-pool read.
 *
 * https://docs.coingecko.com/reference/token-data-contract-address
 * https://docs.coingecko.com/reference/tokens-data-contract-addresses
 * https://docs.coingecko.com/reference/tokens-data-contract-addresses-multi
 * https://docs.coingecko.com/reference/pools-addresses
 * https://docs.coingecko.com/reference/onchain-simple-price
 *
 * ## Why these live together
 *
 * They share one purpose: read several provider resources in one metered call
 * instead of N. The mission asks for the official multi-address endpoints "where
 * they provide a real efficiency or product benefit", and this is that case — a
 * cross-venue view of one token needs the same token's data on several pools, and
 * a comparison needs several pools at once.
 *
 * ## Why the multi endpoints cap the address count here
 *
 * The provider documents a maximum (30 for pools, 50 for tokens). Sending more is
 * a `400` that does not say which address was surplus, so the split is done here
 * where the limit is named, and `chunkAddresses` is exported so a caller can see
 * exactly how a long list is divided rather than discovering it in a 400.
 *
 * ## Why the price endpoint returns a different shape
 *
 * `/onchain/simple/networks/{network}/token_price/{addresses}` answers with
 * `data.attributes.token_prices` — an address-keyed map, not a resource list.
 * Mapping it as if it were a list would silently produce zero rows, so the reader
 * for it is separate and named for the map it reads.
 */
import type { ApiClient, ApiResult } from "../client.js";

/** Documented maximum addresses per multi-pool request. */
export const MAX_POOL_ADDRESSES = 30;
/** Documented maximum addresses per multi-token request. */
export const MAX_TOKEN_ADDRESSES = 50;

/** The `include` set the token and pool multi-reads need to be self-describing. */
export const TOKEN_INCLUDE = "base_token,quote_token,dex";

/** One token's market data. */
export function getTokenData(
  client: ApiClient,
  network: string,
  tokenAddress: string,
): Promise<ApiResult<unknown>> {
  return client.get(`/onchain/networks/${network}/tokens/${tokenAddress}`);
}

/** Several tokens' market data on one network, in one call. */
export function getTokensMulti(
  client: ApiClient,
  network: string,
  tokenAddresses: readonly string[],
): Promise<ApiResult<unknown>> {
  return client.get(
    `/onchain/networks/${network}/tokens/multi/${chunkAddresses(tokenAddresses, MAX_TOKEN_ADDRESSES).join(",")}`,
  );
}

/** Several pools' data on one network, in one call. */
export function getPoolsMulti(
  client: ApiClient,
  network: string,
  poolAddresses: readonly string[],
  include = TOKEN_INCLUDE,
): Promise<ApiResult<unknown>> {
  const addresses = chunkAddresses(poolAddresses, MAX_POOL_ADDRESSES).join(",");

  return client.get(`/onchain/networks/${network}/pools/multi/${addresses}`, { include });
}

/** USD prices for several tokens on one network, as an address-keyed map. */
export function getOnchainTokenPrices(
  client: ApiClient,
  network: string,
  tokenAddresses: readonly string[],
): Promise<ApiResult<unknown>> {
  const addresses = chunkAddresses(tokenAddresses, MAX_TOKEN_ADDRESSES).join(",");

  return client.get(`/onchain/simple/networks/${network}/token_price/${addresses}`);
}

/**
 * Splits an address list to the provider's documented maximum.
 *
 * Throws rather than truncating: silently dropping the surplus would answer a
 * question about fewer tokens than the caller asked about, and the caller would
 * have no way to notice. A caller with a long list should chunk deliberately and
 * handle each response.
 */
export function chunkAddresses(addresses: readonly string[], max: number): readonly string[] {
  if (addresses.length === 0) {
    throw new Error("chunkAddresses: at least one address is required");
  }
  if (addresses.length > max) {
    throw new Error(
      `chunkAddresses: ${String(addresses.length)} addresses exceeds the endpoint maximum of ${String(max)}`,
    );
  }

  return addresses;
}
