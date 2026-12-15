/**
 * The discovery feeds — newest pools and trending pools — as normalized records.
 *
 * ## What this adds that search does not
 *
 * Search answers "where is this pool". These answer "what is happening now", and
 * they are the two doors a reader needs before they know any address: a pool that
 * was created an hour ago cannot be found by searching for its name, and a pool
 * that is trending is not necessarily the deepest. Both are read live and neither
 * consults the committed catalogue, because a pool does not have to be in the
 * catalogue to exist.
 *
 * ## The completeness verdict is the load-bearing part
 *
 * Both feeds page at 20 rows with no total, no cursor and no last-page marker —
 * measured: `new_pools` page 40 and `trending_pools` page 20 both returned a full
 * 20 rows. So a reader who sees "20 new pools" has seen 20 of an unknown number,
 * and the verdict says `incomplete` with the ceiling that stopped it. A surface
 * that printed the count without the verdict would be making an exhaustiveness
 * claim the API never made.
 *
 * ## Why a feed row is not a search row in one respect
 *
 * It is the same resource shape — same attributes, same relationships — so it is
 * mapped by the same mapper. What differs is what the *feed* means: `new_pools`
 * covers only pools created within the past 48 hours (stated on its reference
 * page), so absence from it is not evidence that a pool does not exist. That is a
 * fact about this module's output, and `feedLabel` carries it to the surface so
 * the wording cannot drift from the endpoint.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { fetchNewPools, fetchTrendingPools } from "../adapters/coingecko/endpoints/pool-feeds.js";
import type { FeedPoolsResult, TrendingDuration } from "../adapters/coingecko/endpoints/pool-feeds.js";
import type { Completeness, MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { toMarketProvenance } from "./market-provenance.js";
import { listContext, recordsFromRows } from "./market-pool-list.js";

/** Which feed a result came from. A closed set, so a surface cannot invent one. */
export type FeedKind = "new" | "trending";

/**
 * The sentence a surface prints about what a feed covers.
 *
 * Kept here, beside the endpoint call, because it is a property of the feed and
 * not of any screen: `new_pools` is documented as "pools created within the past
 * 48 hours", so a pool missing from it has not been shown not to exist. A screen
 * that composed its own wording would eventually say "no such pool".
 */
export function feedLabel(kind: FeedKind): string {
  if (kind === "new") {
    return (
      "Newest pools on this network. CoinGecko includes pools created within the past " +
      "48 hours, so a pool absent from this list may simply be older than that."
    );
  }

  return (
    "Trending pools on this network. The ranking is CoinGecko's own (GeckoTerminal " +
    "engagement, volume, transactions and pool security), not an Ambang measurement."
  );
}

export type FeedDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network?: MarketNetwork;
  readonly freshForMs?: number;
};

export type FeedOptions = {
  /** Pages to fetch at most. Required: neither feed terminates on its own. */
  readonly maxPages: number;
  /** Trending only. A value outside the endpoint's enum would be a 400 upstream. */
  readonly duration?: TrendingDuration;
};

export type FeedResult = {
  readonly kind: FeedKind;
  /** What the feed covers, stated once so a surface cannot paraphrase it into a claim. */
  readonly scope: string;
  readonly records: readonly MarketPoolRecord[];
  readonly completeness: Completeness;
};

/** The newest pools, normalized, with the run's completeness verdict. */
export function fetchNewPoolFeed(deps: FeedDeps, options: FeedOptions): Promise<FeedResult> {
  return runFeed(deps, options, "new", (client, maxPages) =>
    fetchNewPools(client, { network: deps.network ?? "solana", maxPages }),
  );
}

/** The trending pools, normalized, with the run's completeness verdict. */
export function fetchTrendingPoolFeed(deps: FeedDeps, options: FeedOptions): Promise<FeedResult> {
  return runFeed(deps, options, "trending", (client, maxPages) =>
    fetchTrendingPools(client, {
      network: deps.network ?? "solana",
      maxPages,
      ...(options.duration === undefined ? {} : { duration: options.duration }),
    }),
  );
}

/** One feed: record the calls, map the rows, attach provenance and freshness. */
async function runFeed(
  deps: FeedDeps,
  options: FeedOptions,
  kind: FeedKind,
  read: (client: ApiClient, maxPages: number) => Promise<FeedPoolsResult>,
): Promise<FeedResult> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);

  const result = await read(recorder.client, options.maxPages);
  const context = listContext({
    network,
    included: result.included,
    provenance: toMarketProvenance(recorder.calls()),
    now: deps.now,
    ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
  });

  return {
    kind,
    scope: feedLabel(kind),
    records: recordsFromRows(result.rows, context),
    completeness: result.completeness,
  };
}

/** Re-exported so a caller does not have to reach into `adapters/` for the enum. */
export type { TrendingDuration };
