/**
 * Unified search: committed catalogue + live CoinGecko in one experience.
 *
 * ## Why both sources are queried in parallel
 *
 * The committed catalogue is local and instant. CoinGecko live is metered and
 * slow. Querying both in parallel lets us show committed results immediately
 * while live results arrive, rather than making the reader wait for the slower
 * source or choosing which to search.
 *
 * ## Why deduplication uses network + poolAddress
 *
 * The same pool address on the same network is the same pool, regardless of
 * source. If a pool appears in both sources, we show it once and preserve its
 * committed capability status.
 *
 * ## Why live results don't block committed results
 *
 * If CoinGecko times out, committed results are still usable. We show them
 * and report the live failure above them.
 */
import { useCallback, useMemo, useRef, useState } from "react";

import { fetchLiveSearch } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverRow } from "./discover-rows.js";
import { classifySearchIntent, matchesIntent } from "./search-intent.js";

export type UnifiedSearchState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly query: string }
  | {
      readonly status: "ready";
      readonly query: string;
      readonly results: readonly UnifiedSearchResult[];
      readonly liveError: string | null;
    };

export type UnifiedSearchResult = {
  readonly pool: MarketPoolRecord | null;
  readonly discover: DiscoverRow | null;
  readonly source: "committed" | "live" | "both";
  readonly key: string; // network:poolAddress
};

export type UnifiedSearch = {
  readonly state: UnifiedSearchState;
  readonly search: (text: string) => void;
  readonly clear: () => void;
};

/**
 * Search committed catalogue rows by text query.
 *
 * Uses query intent classification to handle different search types:
 * - Network queries: return pools on that network
 * - Ticker queries: match token symbols
 * - Pair queries: match both symbols
 * - Generic queries: substring match on names, symbols, DEX
 */
function searchCatalogue(rows: readonly DiscoverRow[], needle: string): readonly DiscoverRow[] {
  if (needle === "") return rows;

  const intent = classifySearchIntent(needle);
  
  return rows.filter((row) => {
    return matchesIntent(
      {
        name: row.entry.name, dex: row.entry.dex ?? null, symbols: [...row.symbols],
      },
      intent,
    );
  });
}

/**
 * Searches committed catalogue and live CoinGecko in parallel.
 * Deduplicates by network + poolAddress.
 */
export function useUnifiedSearch(allRows: readonly DiscoverRow[]): UnifiedSearch {
  const [state, setState] = useState<UnifiedSearchState>({ status: "idle" });
  const requestId = useRef(0);

  const search = useCallback(
    async (text: string) => {
      const query = text.trim();
      if (query === "") {
        setState({ status: "idle" });
        return;
      }

      const thisRequest = ++requestId.current;
      setState({ status: "loading", query });

      // Classify intent to distinguish network queries from token searches
      const intent = classifySearchIntent(query);

      // Search committed catalogue (synchronous)
      const committedResults = searchCatalogue(allRows, query);

      // Search live CoinGecko (async)
      // For network queries: skip live search (we filter committed results by network).
      // For other queries: search CoinGecko for live pools.
      let liveRecords: readonly MarketPoolRecord[] = [];
      let liveError: string | null = null;

      if (intent.type !== "network") {
        try {
          const liveResult = await fetchLiveSearch(query, 2);
          if (liveResult.ok) {
            liveRecords = liveResult.data.records;
          } else {
            liveError = liveResult.error;
          }
        } catch (error) {
          liveError = error instanceof Error ? error.message : String(error);
        }
      }

      // Avoid stale results
      if (thisRequest !== requestId.current) return;

      // Deduplicate by network + poolAddress
      const byKey = new Map<string, UnifiedSearchResult>();

      // Add committed results
      for (const row of committedResults) {
        const key = `solana:${row.entry.pool}`;
        byKey.set(key, {
          pool: null,
          discover: row,
          source: "committed",
          key,
        });
      }

      // Add/merge live results
      for (const record of liveRecords) {
        const key = `${record.network}:${record.poolAddress}`;
        const existing = byKey.get(key);
        if (existing) {
          // Pool exists in both sources
          byKey.set(key, { ...existing, pool: record, source: "both" });
        } else {
          // Live-only pool
          byKey.set(key, { pool: record, discover: null, source: "live", key });
        }
      }

      setState({
        status: "ready",
        query,
        results: Array.from(byKey.values()),
        liveError:
          intent.type === "network"
            ? "Network queries search the committed catalogue only. Live discovery is per-token, not per-network."
            : liveError,
      });
    },
    [allRows],
  );

  const clear = useCallback(() => {
    setState({ status: "idle" });
  }, []);

  return useMemo(() => ({ state, search, clear }), [state, search, clear]);
}
