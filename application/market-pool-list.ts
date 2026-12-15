/**
 * Rows from a CoinGecko list endpoint, as normalized records.
 *
 * ## Why this exists as its own module
 *
 * Three list endpoints return the same pool resource shape — `search/pools`,
 * `new_pools` and `trending_pools` — and all three are read by the same product
 * rule: each row becomes a `MarketPoolRecord` whose completeness is about the
 * *list*, not about the row. Writing that mapping three times would be three
 * copies of the "a row that cannot be attributed is dropped" decision, and the
 * copy that drifts is the one that starts inventing an address.
 *
 * So the mapping is here once. `search-market-pools.ts` and `fetch-pool-feed.ts`
 * differ only in which endpoint they call and how they word their own provenance.
 *
 * ## Why a row that fails to map is dropped rather than thrown
 *
 * A malformed row in a result list is one bad row. A search that returned nothing
 * because of it would be a worse outcome than a search that returned everything
 * else. The drop is not silent: `records.length` against the raw row count is
 * what a caller would notice, and the completeness verdict is about pages.
 *
 * ## Why a row's own completeness is `complete`
 *
 * The verdict belongs to the list, and it travels beside the records. A row's own
 * resource arrived whole in the response that carried it, so calling it
 * `incomplete` would attach the list's limitation to every record in it — and a
 * card reading that field would then say "partial" about a pool whose fields are
 * all present.
 */
import { mapPoolRecord } from "../adapters/coingecko/mappers/pool-record.js";
import type { RawIncluded, RawPoolResource } from "../adapters/coingecko/mappers/pool-record.js";
import { classifyFreshness } from "../core/market/freshness.js";
import type { MarketNetwork, MarketPoolRecord } from "../core/types/market-data.js";
import { latestRetrievedAt } from "./market-provenance.js";

/** What every row in one list response has in common. */
export type ListContext = {
  readonly network: MarketNetwork;
  readonly included: readonly RawIncluded[];
  readonly freshness: MarketPoolRecord["freshness"];
  readonly provenance: MarketPoolRecord["provenance"];
  readonly origin: MarketPoolRecord["origin"];
};

/**
 * Builds the context for one list response from its recorded calls.
 *
 * The retrieval instant is the *latest* contributing call, so a multi-page list
 * is only as fresh as its newest page. Freshness is classified against the
 * caller's clock, which is injected: `core/` may not read it.
 */
export function listContext(input: {
  readonly network: MarketNetwork;
  readonly included: readonly unknown[];
  readonly provenance: MarketPoolRecord["provenance"];
  readonly now: () => string;
  readonly freshForMs?: number;
}): ListContext {
  const retrievedAt = latestRetrievedAt(input.provenance) ?? input.now();

  return {
    network: input.network,
    included: input.included as readonly RawIncluded[],
    freshness: classifyFreshness({
      retrievedAt,
      now: input.now(),
      ...(input.freshForMs === undefined ? {} : { freshForMs: input.freshForMs }),
    }),
    provenance: input.provenance,
    origin: "live",
  };
}

/** Maps every usable row, in the order the endpoint returned them. */
export function recordsFromRows(
  rows: readonly unknown[],
  context: ListContext,
): readonly MarketPoolRecord[] {
  return rows.flatMap((row) => {
    const mapped = tryMapRow(row, context);
    return mapped === null ? [] : [mapped];
  });
}

/** Maps one row, or reports that it was unusable. */
function tryMapRow(row: unknown, context: ListContext): MarketPoolRecord | null {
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
