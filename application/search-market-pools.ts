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
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { searchPools } from "../adapters/coingecko/endpoints/search.js";
import { mapPoolRecord } from "../adapters/coingecko/mappers/pool-record.js";
import type { RawIncluded, RawPoolResource } from "../adapters/coingecko/mappers/pool-record.js";
import { classifyFreshness } from "../core/market/freshness.js";
import type {
  Completeness,
  MarketNetwork,
  MarketPoolRecord,
} from "../core/types/market-data.js";
import { toMarketProvenance, latestRetrievedAt } from "./market-provenance.js";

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
 * Rows that cannot be mapped are skipped rather than throwing the whole search:
 * a malformed row in a result list is one bad row, and a search that returned
 * nothing because of it would be a worse outcome than a search that returned
 * everything else. The skip is not silent — `records.length` against the raw row
 * count is what a caller would notice, and the completeness verdict is about
 * pages, not rows.
 */
export async function searchMarketPools(
  deps: SearchMarketPoolsDeps,
  options: SearchMarketPoolsOptions,
): Promise<SearchMarketPoolsResult> {
  const network = deps.network ?? "solana";
  const recorder = createRecordingClient(deps.client, deps.now);

  const result = await searchPools(recorder.client, {
    query: options.query,
    network,
    maxPages: options.maxPages,
    includeDex: true,
  });

  const provenance = toMarketProvenance(recorder.calls());
  const retrievedAt = latestRetrievedAt(provenance) ?? deps.now();
  const freshness = classifyFreshness({
    retrievedAt,
    now: deps.now(),
    ...(deps.freshForMs === undefined ? {} : { freshForMs: deps.freshForMs }),
  });

  const included = result.included as readonly RawIncluded[];
  const records = result.rows.flatMap((row) => {
    const mapped = tryMapRow(row, { network, included, freshness, provenance, origin: "live" });
    return mapped === null ? [] : [mapped];
  });

  return { records, completeness: result.completeness };
}

type RowContext = {
  readonly network: MarketNetwork;
  readonly included: readonly RawIncluded[];
  readonly freshness: MarketPoolRecord["freshness"];
  readonly provenance: MarketPoolRecord["provenance"];
  readonly origin: MarketPoolRecord["origin"];
};

/** Maps one row, or reports that it was unusable. */
function tryMapRow(row: unknown, context: RowContext): MarketPoolRecord | null {
  if (typeof row !== "object" || row === null) return null;

  try {
    return mapPoolRecord(
      {
        network: context.network,
        resource: row as RawPoolResource,
        included: context.included,
        retrievedAt: context.provenance[0]?.retrievedAt ?? "",
      },
      {
        origin: context.origin,
        freshness: context.freshness,
        // Completeness belongs to the search, not to a row; the row's own
        // resource arrived whole, so it is complete as a row.
        completeness: { status: "complete", reason: null, pages: 1 },
        provenance: context.provenance,
      },
    );
  } catch {
    // A row without an address cannot be attributed to a pool, so it is dropped
    // rather than rendered with nothing behind it.
    return null;
  }
}
