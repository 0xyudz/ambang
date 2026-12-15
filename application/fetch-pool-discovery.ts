/**
 * Provider-driven discovery: top pools and the megafilter, as normalized records.
 *
 * https://docs.coingecko.com/reference/top-pools-network
 * https://docs.coingecko.com/reference/pools-megafilter
 *
 * ## Why these are separate from the feeds
 *
 * The feeds answer "what is happening right now" and are ranked by the provider's
 * own engagement model. These two answer "what is the deepest / most active", which
 * is a *filterable* question: the megafilter takes ranges on reserve, FDV, volume,
 * age, transaction counts and holder concentration, and sorts by any of 23 fields.
 * That is a capability the provider already has, so this module passes the filter
 * through rather than re-sorting a fetched page locally — a local re-sort of one
 * page cannot find "the deepest pool on Solana", it can only reorder 20 rows.
 *
 * ## Why `networks` is pinned to the product's own network
 *
 * `MarketPoolRecord.network` is `"solana"`, so mapping a row from another chain
 * into it would label that row with the wrong chain. The megafilter is a
 * cross-network endpoint by default, so the scope is sent explicitly using the
 * provider's own `networks` parameter. That is not a local reimplementation of a
 * provider filter — it is the documented parameter, given one value.
 *
 * ## Why the sort enum is validated here as well as in the adapter
 *
 * The adapter's type already restricts it at compile time, but the bridge receives
 * a string from a browser. A value outside the endpoint's documented enum is a
 * `400` upstream that does not name the offending parameter, so the bridge checks
 * it against `DISCOVERY_SORTS` before spending the call, and the caller gets a
 * sentence listing what is accepted.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { getTopPools } from "../adapters/coingecko/endpoints/pools.js";
import type { MegaFilterOptions, MegaFilterSort } from "../adapters/coingecko/endpoints/pools.js";
import { getMegaFilterPools, MEGAFILTER_INCLUDE } from "../adapters/coingecko/endpoints/pools.js";
import { LIST_INCLUDE } from "../adapters/coingecko/endpoints/search.js";
import { pageThrough } from "../adapters/coingecko/endpoints/page-loop.js";
import type { PagedPage, PagedRow } from "../adapters/coingecko/endpoints/page-loop.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import type { Completeness, MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { toMarketProvenance } from "./market-provenance.js";
import { listContext, recordsFromRows } from "./market-pool-list.js";

/**
 * The sorts this product offers, drawn from the megafilter's documented enum.
 *
 * Deliberately a subset: these are the five that answer a question this product
 * actually asks. Offering all 23 would be a control panel nobody needs, and each
 * value here is still a real provider sort rather than a local reordering.
 */
export const DISCOVERY_SORTS = [
  "h6_trending",
  "h24_volume_usd_desc",
  "h24_tx_count_desc",
  "reserve_in_usd_desc",
  "pool_created_at_desc",
] as const;

export type DiscoverySort = (typeof DISCOVERY_SORTS)[number];

/** Which discovery read to run. */
export type DiscoveryKind = "top" | "megafilter";

export type DiscoveryDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network?: MarketNetwork;
  readonly freshForMs?: number;
};

export type DiscoveryOptions = {
  readonly kind: DiscoveryKind;
  /** Pages to fetch at most. Required: no list endpoint here terminates itself. */
  readonly maxPages: number;
  readonly sort?: DiscoverySort;
  /** Megafilter only: minimum reserve in USD, from the provider's own range filter. */
  readonly minReserveUsd?: number;
  /** Megafilter only: minimum pool age in hours, the provider's age filter. */
  readonly minPoolAgeHours?: number;
};

export type DiscoveryResult = {
  readonly kind: DiscoveryKind;
  /** What this list is and what it covers, stated once so a surface cannot invent it. */
  readonly scope: string;
  readonly records: readonly MarketPoolRecord[];
  readonly completeness: Completeness;
};

/**
 * What each list covers, in a sentence a surface prints verbatim.
 *
 * Kept beside the endpoint call for the same reason `feedLabel` is: these are
 * properties of the endpoint, not of a screen, and a screen that composed its own
 * wording would eventually claim an exhaustiveness the API never promised.
 */
export function discoveryLabel(kind: DiscoveryKind): string {
  if (kind === "top") {
    return (
      "Top pools on this network, ranked by CoinGecko's own 24h volume. Paging is " +
      "page-based with no last-page marker, so a short list means the page ceiling " +
      "was reached, not that the network has no more pools."
    );
  }

  return (
    "Pools matching the filter, ranked by the chosen provider sort. The filter runs " +
    "before paging, so a page can return fewer than 20 rows without the result set " +
    "being exhausted."
  );
}

/** Reads one discovery list, normalized, with the run's completeness verdict. */
export async function fetchDiscovery(
  deps: DiscoveryDeps,
  options: DiscoveryOptions,
): Promise<DiscoveryResult> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);

  const paged = await pageThrough({
    maxPages: options.maxPages,
    fetchPage: (page) => readDiscoveryPage(recorder.client, network, options, page),
  });

  const context = listContext({
    network,
    included: paged.included,
    provenance: toMarketProvenance(recorder.calls()),
    now: deps.now,
    ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
  });

  return {
    kind: options.kind,
    scope: discoveryLabel(options.kind),
    records: recordsFromRows(paged.rows, context),
    completeness: paged.completeness,
  };
}

/** One page of whichever list was asked for, reduced to rows and included resources. */
async function readDiscoveryPage(
  client: ApiClient,
  network: MarketNetwork,
  options: DiscoveryOptions,
  page: number,
): Promise<PagedPage> {
  const result =
    options.kind === "top"
      ? await getTopPools(client, network, {
          page,
          sort: topSortOf(options.sort),
          include: LIST_INCLUDE,
        })
      : await getMegaFilterPools(client, megaFilterOf(network, options, page));

  if (!result.ok) {
    throw new Error(
      `fetchDiscovery: page ${String(page)} failed with status ${String(result.status)}: ${result.error}`,
    );
  }

  const body = result.data as { readonly data?: unknown; readonly included?: unknown };
  return {
    rows: readRows(body.data),
    included: Array.isArray(body.included) ? body.included : [],
  };
}

/**
 * The `data` array, filtered to objects.
 *
 * A row that is not an object has no `id`, so `pageThrough` would skip it anyway;
 * dropping it here keeps the type honest instead of casting an `unknown[]`.
 */
function readRows(data: unknown): readonly PagedRow[] {
  if (!Array.isArray(data)) return [];

  return data.filter((row): row is PagedRow => typeof row === "object" && row !== null);
}

/**
 * The top-pools endpoint accepts only two sorts.
 *
 * A `reserve_in_usd_desc` request against *this* endpoint would be a 400, so the
 * megafilter-only sorts collapse to the volume ranking here rather than being sent
 * and refused. That is a real limitation of the endpoint, and it is why the
 * surface offers the reserve ranking under the megafilter only.
 */
function topSortOf(sort: DiscoverySort | undefined): "h24_volume_usd_desc" | "h24_tx_count_desc" {
  return sort === "h24_tx_count_desc" ? "h24_tx_count_desc" : "h24_volume_usd_desc";
}

/** Builds the megafilter request, using only the provider's documented filters. */
function megaFilterOf(
  network: MarketNetwork,
  options: DiscoveryOptions,
  page: number,
): MegaFilterOptions {
  return {
    networks: network,
    page,
    sort: options.sort ?? "h6_trending",
    include: MEGAFILTER_INCLUDE,
    ...(options.minReserveUsd === undefined
      ? {}
      : { reserveInUsd: { min: options.minReserveUsd } }),
    ...(options.minPoolAgeHours === undefined
      ? {}
      : { poolCreatedHour: { min: options.minPoolAgeHours } }),
  };
}

/** Re-exported so a caller does not reach into `adapters/` for the include list. */
export { LIST_INCLUDE, MEGAFILTER_INCLUDE };
export type { MegaFilterSort };
