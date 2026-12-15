/**
 * Dynamic pool search, as normalized records plus an honest completeness verdict.
 *
 * ## What this returns and what it refuses to claim
 *
 * A list of `MarketPoolRecord`s, each mapped from a search row, and the run's
 * `Completeness`. The completeness verdict is returned *beside* the rows rather
 * than folded into them, because it is a fact about the search and not about any
 * one pool: the same rows are complete for a shallow query and partial for a
 * deep one.
 *
 * The endpoint has no last-page marker — measured live, page 20 still returns 20
 * fresh rows — so a caller that renders "no matches" must first read
 * `completeness.status`. A pool absent from a partial result may simply be
 * deeper than the ceiling. This module cannot fix that; it can only refuse to
 * hide it.
 *
 * ## Why search rows are mapped with the search mapper and not the detail mapper
 *
 * Search rows carry a different field set: they include `pool_created_at`,
 * `fdv_usd`, `price_change_percentage`, `transactions` and `volume_usd`, but
 * they carry **no `pool_fee_percentage` and no `locked_liquidity_percentage`**
 * (measured live — the key is absent, not null). They also carry relationships
 * but no `included` array unless `include=dex` was asked for, and even then only
 * DEX objects arrive, not tokens.
 *
 * So a search record's token symbols are genuinely unknown, and the mapper
 * reports that rather than inventing them from `name`.
 *
 * The mapping itself lives in `market-pool-list.ts`, shared with the two
 * discovery feeds, whose rows have the same shape. What is specific to this
 * module is the endpoint and the fact that its completeness is about a *query*.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { searchPools } from "../adapters/coingecko/endpoints/search.js";
import { LIST_INCLUDE } from "../adapters/coingecko/endpoints/search.js";
import type { Completeness, MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { toMarketProvenance } from "./market-provenance.js";
import { listContext, recordsFromRows } from "./market-pool-list.js";

export type SearchMarketPoolsDeps = {
  readonly client: ApiClient;
  readonly now: () => string;
  readonly network?: MarketNetwork;
  readonly freshForMs?: number;
};

export type SearchMarketPoolsOptions = {
  readonly query: string;
  /** Pages to fetch at most. Required: the endpoint never terminates on its own. */
  readonly maxPages: number;
};

export type SearchMarketPoolsResult = {
  readonly records: readonly MarketPoolRecord[];
  readonly completeness: Completeness;
};

/**
 * Searches, maps, and reports completeness.
 *
 * The recording client wraps the real client once, so the provenance list is a
 * record of the requests that were made rather than a reconstruction.
 *
 * ## Why an empty address result is not retried in another spelling
 *
 * A `solana_`-prefixed retry was tried and removed. Its motivating measurement was
 * `query=<JUP token address>` returning zero rows, but that address was one character short:
 * the provider's own pool detail names `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`, and
 * the raw query returns twenty rows for it. Measured across 76 token addresses harvested from
 * the provider's top-pools feed, the raw query returned rows for every one — zero empty
 * results, so nothing for a fallback to rescue.
 *
 * The prefixed form is also unsafe as a general retry: `query=solana_1111…1111` returned 20
 * unrelated pools, so a blind fallback would convert a genuine empty into false positives.
 * A filter on the returned token addresses would make it sound, but there is no measured case
 * left for it to serve. Adding an extra metered request per empty address search to fix a
 * defect that does not exist would be worse than the empty result.
 */
export async function searchMarketPools(
  deps: SearchMarketPoolsDeps,
  options: SearchMarketPoolsOptions,
): Promise<SearchMarketPoolsResult> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);

  const result = await runSearch(recorder, network, options.query, options.maxPages);

  return finish(deps, network, recorder, result);
}

/** One search, at the query the reader typed. */
function runSearch(
  recorder: ReturnType<typeof createRecordingClient>,
  network: MarketNetwork,
  query: string,
  maxPages: number,
) {
  return searchPools(recorder.client, { query, network, maxPages, include: LIST_INCLUDE });
}

/** The mapping context for a run, from the requests the recorder saw. */
function contextFor(
  deps: SearchMarketPoolsDeps,
  network: MarketNetwork,
  recorder: ReturnType<typeof createRecordingClient>,
  result: Awaited<ReturnType<typeof searchPools>>,
) {
  return listContext({
    network,
    included: result.included,
    provenance: toMarketProvenance(recorder.calls()),
    now: deps.now,
    ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
  });
}

/** The result for a completed search: the mapped rows and the run's completeness. */
function finish(
  deps: SearchMarketPoolsDeps,
  network: MarketNetwork,
  recorder: ReturnType<typeof createRecordingClient>,
  result: Awaited<ReturnType<typeof searchPools>>,
): SearchMarketPoolsResult {
  return {
    records: recordsFromRows(result.rows, contextFor(deps, network, recorder, result)),
    completeness: result.completeness,
  };
}
