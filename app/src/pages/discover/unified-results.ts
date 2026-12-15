/**
 * Composing a search with the filters, as pure functions.
 *
 * ## Why this is not inside the hook
 *
 * "A search plus a venue filter returns the intersection" is the acceptance
 * criterion for D-2, and a rule that can only be observed by rendering a hook in
 * a browser is a rule that quietly stops being true. So the composition is a
 * function over values, the hook is a thin wrapper around it, and a test calls it
 * directly.
 *
 * ## Why the filters are applied to the committed rows and not to the merged list
 *
 * The four filters read facts only a committed row carries: a recorded venue, a
 * snapshot's mechanism, a capability classification, a coverage catalogue. A live
 * record has none of them, so filtering the merged list would silently drop every
 * live result for every filter value — including "All", if the comparison were
 * written carelessly. The filters narrow the catalogue; the live half is added
 * afterwards, and the count line says so.
 */
import { EMPTY_QUERY, filterRows } from "./discover-filters.js";
import type { DiscoverQuery } from "./discover-filters.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { MarketPoolRecord } from "../../state/market-client.js";

export type ComposedResult = {
  readonly pool: MarketPoolRecord | null;
  readonly discover: DiscoverRow | null;
  readonly source: "committed" | "live" | "both";
  readonly key: string; // network:poolAddress
};

/** The query with its text clause removed, so only the four selects apply. */
export function selectFilters(query: DiscoverQuery): DiscoverQuery {
  return { ...query, text: "" };
}

/**
 * The committed matches, narrowed by the selects, then the live records merged in.
 *
 * Deduplication is by network + address: the same pool from both sources is one
 * result that keeps its committed capability. Committed rows keep the catalogue's
 * order, so a pool sits in the same place whether it was reached by search or by
 * browsing.
 */
export function composeResults(
  committed: readonly DiscoverRow[],
  live: readonly MarketPoolRecord[],
  query: DiscoverQuery,
): readonly ComposedResult[] {
  const byKey = new Map<string, ComposedResult>();

  for (const row of filterRows(committed, selectFilters(query))) {
    const key = `solana:${row.entry.pool}`;
    byKey.set(key, { pool: null, discover: row, source: "committed", key });
  }

  for (const record of live) {
    const key = `${record.network}:${record.poolAddress}`;
    const existing = byKey.get(key);
    if (existing) {
      byKey.set(key, { ...existing, pool: record, source: "both" });
      continue;
    }
    byKey.set(key, { pool: record, discover: null, source: "live", key });
  }

  return Array.from(byKey.values());
}

/** Whether the selects narrow anything, so a screen can word its count line. */
export function hasSelects(query: DiscoverQuery): boolean {
  return (
    query.dex !== EMPTY_QUERY.dex ||
    query.mechanism !== EMPTY_QUERY.mechanism ||
    query.capability !== EMPTY_QUERY.capability ||
    query.coverage !== EMPTY_QUERY.coverage
  );
}
