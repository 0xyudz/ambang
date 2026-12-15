/**
 * Live market data for Intelligence panels.
 *
 * ## Why this is a separate hook
 *
 * `useIntelligence` loads committed snapshots and classifications. When a pool
 * is not in the catalogue, we fetch live market data to show Trading Hours and
 * Data Coverage panels. This hook reuses the market-client infrastructure and
 * returns a subset of the data needed for those two panels.
 *
 * ## What data is fetched
 *
 * The full `MarketPoolRecord` (which includes `ohlcv`, `tradeActivity`, etc.),
 * but we only use it to build the two panels that work with live data.
 * Capability is `research-only` via `liveCapability`, the same constructor the live card
 * uses: this hook exists precisely because there *is* data to read, so the state must not
 * say otherwise.
 */
import { useEffect, useState } from "react";

import { fetchLivePool } from "./market-client.js";
import type { MarketResult, MarketErrorKind } from "./market-client.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

export type LiveIntelligenceState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly kind: MarketErrorKind; readonly message: string }
  | { readonly status: "ready"; readonly record: MarketPoolRecord }
  | { readonly status: "unavailable" };

export function useLiveIntelligence(pool: string | null): LiveIntelligenceState {
  const [state, setState] = useState<LiveIntelligenceState>({ status: "unavailable" });

  useEffect(() => {
    if (pool === null) {
      setState({ status: "unavailable" });
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });

    void fetchLivePool(pool)
      .then((result: MarketResult<MarketPoolRecord>) => {
        if (cancelled) return;
        if (!result.ok) {
          setState({ status: "error", kind: result.kind, message: result.error });
          return;
        }
        setState({ status: "ready", record: result.data });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            kind: "network",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pool]);

  return state;
}
