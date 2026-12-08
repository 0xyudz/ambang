/**
 * Live search: the request, its states, and what it is allowed to claim.
 *
 * ## Why the state is one object and not five `useState`s
 *
 * The screen has to render exactly one of: idle, loading, error, empty, or a
 * result list. Five independent booleans can describe two of those at once — a
 * stale `loading` left true beside a fresh `error` — and the component would then
 * have to guess which to show. One discriminated status cannot be in two states.
 *
 * ## Why a result is never called "all pools"
 *
 * `search/pools` has no last-page marker: measured live, page 20 still returns 20
 * fresh rows. So a run that stopped at its own ceiling reports `incomplete`, and
 * this hook carries that verdict beside the rows rather than folding it away. The
 * `exhausted` field is derived from the verdict and is deliberately not a
 * separate judgement: a page of fewer than 20 rows is *not* evidence of
 * exhaustion, because the API never sends a short final page.
 *
 * ## Why the previous rows survive a failed refresh
 *
 * A refresh that fails does not make the rows already on screen false. Clearing
 * them would replace real data with an empty list, which reads as "no pools" —
 * a much stronger claim than "this refresh failed". So the rows stay, and the
 * error is reported above them.
 */
import { useCallback, useRef, useState } from "react";

import { fetchLiveSearch } from "../../state/market-client.js";
import type { MarketErrorKind } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { Completeness } from "../../../../core/types/market-data.js";

/** Pages one search may fetch. Mirrors the bridge's ceiling; the bridge re-checks it. */
export const SEARCH_PAGES = 2;

/** The longest query the bridge will accept, so the input can refuse it first. */
export const MAX_QUERY_LENGTH = 64;

export type LiveSearchState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly query: string }
  | { readonly status: "error"; readonly query: string; readonly error: string; readonly kind: MarketErrorKind }
  | {
      readonly status: "ready";
      readonly query: string;
      readonly records: readonly MarketPoolRecord[];
      readonly completeness: Completeness;
      /** Why the last refresh failed, when it did and the rows survived it. */
      readonly staleError: string | null;
      readonly origin: "live" | "cached-live";
    };

export type LiveSearch = {
  readonly state: LiveSearchState;
  /** Runs a search. The query is trimmed and rejected when empty or too long. */
  readonly search: (text: string) => void;
  /** Re-runs the last successful query. */
  readonly refresh: () => void;
  /** Drops back to idle, so the committed catalogue is shown again. */
  readonly clear: () => void;
};

/**
 * The live search, with one request in flight at a time.
 *
 * `requestId` is a ref rather than state on purpose: it guards against an older
 * response overwriting a newer one, which is a fact about ordering and must not
 * trigger a render of its own.
 */
export function useLiveSearch(): LiveSearch {
  const [state, setState] = useState<LiveSearchState>({ status: "idle" });
  const requestId = useRef(0);
  const lastQuery = useRef<string | null>(null);

  const run = useCallback((text: string) => {
    const query = text.trim();
    if (query === "") {
      setState({ status: "idle" });
      return;
    }
    if (query.length > MAX_QUERY_LENGTH) {
      setState({
        status: "error",
        query,
        kind: "invalid",
        error: `The search must be at most ${String(MAX_QUERY_LENGTH)} characters.`,
      });
      return;
    }

    lastQuery.current = query;
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading", query });

    void fetchLiveSearch(query, SEARCH_PAGES).then((result) => {
      // A response for a superseded request is dropped, not rendered.
      if (requestId.current !== id) return;
      setState((previous) => nextState(previous, query, result));
    });
  }, []);

  const refresh = useCallback(() => {
    if (lastQuery.current !== null) run(lastQuery.current);
  }, [run]);

  const clear = useCallback(() => {
    requestId.current += 1;
    lastQuery.current = null;
    setState({ status: "idle" });
  }, []);

  return { state, search: run, refresh, clear };
}

type Outcome = Awaited<ReturnType<typeof fetchLiveSearch>>;

/**
 * The state a response implies.
 *
 * A failure keeps the rows that were already on screen and attaches the sentence
 * to them, so a failed refresh is visible without the list appearing to empty.
 */
function nextState(previous: LiveSearchState, query: string, result: Outcome): LiveSearchState {
  if (!result.ok) {
    if (previous.status === "ready" && previous.query === query) {
      return { ...previous, staleError: result.error };
    }

    return { status: "error", query, error: result.error, kind: result.kind };
  }

  return {
    status: "ready",
    query,
    records: result.data.records,
    completeness: result.data.completeness,
    staleError: null,
    origin: result.origin,
  };
}

/** Whether the result set is known to be exhausted. Never inferred from a page size. */
export function exhausted(completeness: Completeness): boolean {
  return completeness.status === "complete";
}
