/**
 * The tokenized-stock catalogue, fetched once and kept as state.
 *
 * ## Why a hook rather than a fetch inside the filter
 *
 * The catalogue is one request for 1432 addresses, and it is needed by the control
 * (which must say whether the lane is known) and by the rows (which must be classified).
 * Fetching it in either place would mean the other could not see it, and fetching it in
 * both would spend two metered calls for one answer.
 *
 * ## Why nothing is fetched until the reader asks
 *
 * The default view is "All assets", which needs no catalogue: every row is shown and no
 * row is classified. So the page spends nothing on arrival, and the 35 upstream reads
 * behind this endpoint are paid only when a reader actually chooses the lane. That is the
 * same rule the four rankings follow — one automatic read, the rest on request.
 *
 * ## Why a failed load is a state and not a silent retry
 *
 * A reader who chose "Tokenized stock" and got an empty table must be able to tell a
 * failed catalogue from a ranking that holds no stocks. So the failure is carried as a
 * sentence beside the lane, the rows are left unfiltered, and the lane control offers a
 * retry rather than pretending the answer was "none".
 *
 * ## Why `requestId` guards the response
 *
 * A reader who selects the lane and then clears it must not have the arriving catalogue
 * re-open the lane. Same rule as `usePoolRead`: a superseded response is dropped.
 */
import { useCallback, useRef, useState } from "react";

import { fetchStockCatalogue } from "../../state/market-client.js";
import type { MarketErrorKind, StockCatalogue } from "../../state/market-client.js";

export type StockState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly catalogue: StockCatalogue }
  | { readonly status: "failed"; readonly error: string; readonly reason: MarketErrorKind };

export type StockCatalogueRead = {
  readonly state: StockState;
  /** Fetches the catalogue unless one is already in hand or in flight. */
  readonly load: () => void;
};

export function useStockCatalogue(): StockCatalogueRead {
  const [state, setState] = useState<StockState>({ status: "idle" });
  const requestId = useRef(0);
  const busy = useRef(false);

  const load = useCallback(() => {
    // One read per process: a reader who toggles the lane back and forth must not spend
    // 35 upstream calls each time.
    if (busy.current) return;
    busy.current = true;

    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading" });

    void fetchStockCatalogue().then((result) => {
      busy.current = false;
      if (requestId.current !== id) return;

      setState(
        result.ok
          ? { status: "ready", catalogue: result.data }
          : { status: "failed", error: result.error, reason: result.kind },
      );
    });
  }, []);

  return { state, load };
}

/** The catalogue in hand, or `null` when it is not known yet. */
export function catalogueOf(state: StockState): StockCatalogue | null {
  return state.status === "ready" ? state.catalogue : null;
}
