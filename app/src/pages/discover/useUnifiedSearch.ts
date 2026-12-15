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
 * ## Why live results don't block committed results
 *
 * If CoinGecko times out, committed results are still usable. We show them and
 * report the live failure above them.
 *
 * ## Why the select filters are applied at render and not at submit
 *
 * A search and a filter are two clauses of one question, so they must be applied
 * to one list, and a filter changed *after* a search must narrow the results
 * already on screen. Applying them inside `search()` would bake the query into
 * the result set, and a later filter change would do nothing until the reader
 * searched again. So the hook stores what the text matched and composes the
 * filtered list on every render.
 *
 * ## Why `state.query` and the filter query are separate
 *
 * `state.query` is the text that was submitted; `query` is the page's filter
 * state. Clearing the search must not reset the filters, and changing a filter
 * must not erase the search text. Two values, two lifetimes, no coupling.
 */
import { useCallback, useMemo, useRef, useState } from "react";

import { fetchLiveSearch } from "../../state/market-client.js";
import { EMPTY_QUERY } from "./discover-filters.js";
import { classifySearchIntent, matchesIntent } from "./search-intent.js";
import { composeResults } from "./unified-results.js";
import type { MarketPoolRecord } from "../../state/market-client.js";
import type { DiscoverQuery } from "./discover-filters.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { ComposedResult } from "./unified-results.js";

/**
 * How the live half of a search ended, in the shapes a screen words differently.
 *
 * `none` is not a failure: the query was per-network by nature, so the live half
 * was never asked. Keeping it apart from `failed` is the whole of D-6 — a correct
 * behaviour must never be reported in the warning tone.
 */
export type LiveOutcome =
  | { readonly kind: "none" }
  | { readonly kind: "ok"; readonly count: number }
  | { readonly kind: "failed"; readonly reason: string };

export type UnifiedSearchState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly query: string }
  | {
      readonly status: "ready";
      readonly query: string;
      /** Committed rows the text matched, before the select filters. */
      readonly committed: readonly DiscoverRow[];
      readonly liveRecords: readonly MarketPoolRecord[];
      readonly live: LiveOutcome;
    };

export type UnifiedSearch = {
  readonly state: UnifiedSearchState;
  /** The committed matches and the live records, with the filters applied. */
  readonly results: readonly ComposedResult[];
  /** Committed rows the text matched, before the filters. Zero unless ready. */
  readonly committedMatched: number;
  /** How many pools the committed catalogue holds, for the count line's denominator. */
  readonly catalogueTotal: number;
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
 * - Address queries: match the pool address, and only the pool address
 * - Generic queries: substring match on names, symbols, venue, address
 */
function searchCatalogue(rows: readonly DiscoverRow[], needle: string): readonly DiscoverRow[] {
  if (needle === "") return rows;

  const intent = classifySearchIntent(needle);

  return rows.filter((row) =>
    matchesIntent(
      {
        name: row.entry.name,
        dex: row.entry.dex ?? null,
        symbols: row.symbols,
        pool: row.entry.pool,
      },
      intent,
    ),
  );
}

/**
 * Searches committed catalogue and live CoinGecko in parallel.
 *
 * `query` is the page's filter state. Its `text` clause is ignored here: the text
 * comes from the search field, which this hook is given on submit. Only the four
 * selects are applied, and they are applied to the committed results, so a search
 * and a filter compose instead of excluding each other.
 */
export function useUnifiedSearch(
  allRows: readonly DiscoverRow[],
  query: DiscoverQuery = EMPTY_QUERY,
): UnifiedSearch {
  const [state, setState] = useState<UnifiedSearchState>({ status: "idle" });
  const requestId = useRef(0);
  const search = useSearch(allRows, setState, requestId);

  const clear = useCallback(() => {
    requestId.current += 1;
    setState({ status: "idle" });
  }, []);

  const results = useMemo(
    () => (state.status === "ready" ? composeResults(state.committed, state.liveRecords, query) : []),
    [state, query],
  );

  return useMemo(
    () => ({
      state,
      results,
      committedMatched: state.status === "ready" ? state.committed.length : 0,
      catalogueTotal: allRows.length,
      search,
      clear,
    }),
    [state, results, search, clear, allRows.length],
  );
}

/**
 * The submit handler.
 *
 * Split from the hook body because the hook's own job is to hold state and
 * compose the result list; this is the one place a request is started, and it
 * fits on its own.
 */
function useSearch(
  allRows: readonly DiscoverRow[],
  setState: (next: UnifiedSearchState) => void,
  requestId: { current: number },
): (text: string) => void {
  return useCallback(
    (text: string) => {
      const needle = text.trim();
      const thisRequest = requestId.current + 1;
      requestId.current = thisRequest;

      if (needle === "") {
        setState({ status: "idle" });
        return;
      }

      setState({ status: "loading", query: needle });
      const committed = searchCatalogue(allRows, needle);

      void runLiveSearch(needle).then((live) => {
        // A response for a superseded request is dropped, not rendered.
        if (thisRequest !== requestId.current) return;

        setState({
          status: "ready",
          query: needle,
          committed,
          liveRecords: live.records,
          live: live.outcome,
        });
      });
    },
    [allRows, setState, requestId],
  );
}

type LiveRecords = {
  readonly records: readonly MarketPoolRecord[];
  readonly outcome: LiveOutcome;
};

/**
 * The live half of a search, as records plus an outcome.
 *
 * A per-network query is not sent at all — the live API discovers per token, not
 * per network — and that is reported as `none`, never as a failure.
 */
async function runLiveSearch(needle: string): Promise<LiveRecords> {
  if (classifySearchIntent(needle).type === "network") {
    return { records: [], outcome: { kind: "none" } };
  }

  try {
    const result = await fetchLiveSearch(needle, 2);
    if (!result.ok) {
      return { records: [], outcome: { kind: "failed", reason: result.error } };
    }

    return {
      records: result.data.records,
      outcome: { kind: "ok", count: result.data.records.length },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { records: [], outcome: { kind: "failed", reason } };
  }
}
