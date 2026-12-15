/**
 * The identifier endpoints: which networks exist, and which DEXes each one has.
 *
 * https://docs.coingecko.com/reference/networks-list
 * https://docs.coingecko.com/reference/dexes-list
 *
 * ## Why these two are one module
 *
 * They answer the same kind of question — "what are the legal identifiers for the
 * next call" — and they share a shape: a `data` array of `{id, attributes.name}`
 * resources with no relationships and no pagination beyond `page`. Neither is
 * metered per record, and both exist so the product can offer a real picker
 * instead of a hardcoded list of networks. A hardcoded list is how an asset
 * platform id ("ethereum") ends up in a GeckoTerminal `network` slot ("eth"),
 * which the mission calls out explicitly as a thing not to do.
 *
 * ## Why the asset-platform id is carried through and never derived
 *
 * `/onchain/networks` returns both `id` (the GeckoTerminal network slug, e.g.
 * `eth`) and `coingecko_asset_platform_id` (e.g. `ethereum`). They are different
 * namespaces: one addresses the onchain API, the other addresses the coin API.
 * The response is the only authority on the mapping, so this module passes both
 * fields through and the mapper refuses to invent either.
 *
 * ## Why `page` is exposed but bounded by the caller
 *
 * Both endpoints accept `page` and document no ceiling. They are small lists, so
 * the caller pages until an empty or short page rather than guessing a total. The
 * bridge clamps the page count, because each page is one metered call.
 */
import type { ApiClient, ApiResult } from "../client.js";

/** One `{id, type, attributes}` resource, as both endpoints return it. */
export type RawIdentifierResource = {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly attributes?: unknown;
};

export type RawIdentifierList = {
  readonly data?: unknown;
};

/** https://docs.coingecko.com/reference/networks-list */
export function getNetworks(client: ApiClient, page: number): Promise<ApiResult<RawIdentifierList>> {
  return client.get("/onchain/networks", { page });
}

/**
 * https://docs.coingecko.com/reference/dexes-list
 *
 * `network` is a GeckoTerminal network id, not an asset platform id.
 */
export function getDexes(
  client: ApiClient,
  network: string,
  page: number,
): Promise<ApiResult<RawIdentifierList>> {
  return client.get(`/onchain/networks/${network}/dexes`, { page });
}
