/**
 * One live pool, read by address, with the states a detail page must show.
 *
 * ## Why the pool is a hook argument
 *
 * A detail page's address comes from the route. Reading it once into state would
 * freeze the page at whatever address happened to be there on first render, which
 * is the bug that makes a pasted link show the previous pool. As an argument, a
 * new address is a new fetch and the old response is dropped.
 *
 * ## Why a refresh keeps the address
 *
 * `refresh` re-runs the same request rather than navigating: the route is the
 * address, so the only thing a refresh may change is how old the reading is. It
 * never substitutes a committed snapshot — that would answer a different question
 * with a record the bridge did not send.
 *
 * ## Why the failure is a value
 *
 * The page can still say which address failed and offer a retry. Throwing would
 * replace both with a blank screen, and the error kinds (no API in this build,
 * quota spent, dropped connection) need different words for the reader.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchLivePool } from "../../state/market-client.js";
import type { MarketErrorKind } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export type LivePoolState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: string; readonly kind: MarketErrorKind }
  | {
      readonly status: "ready";
      readonly record: MarketPoolRecord;
      readonly origin: "live" | "cached-live";
    };

export type LivePool = {
  readonly state: LivePoolState;
  /** Re-reads the same pool. Never changes the address. */
  readonly refresh: () => void;
};

/** A settled response as page state, separated so it can be asserted without React. */
export function stateFrom(
  result: Awaited<ReturnType<typeof fetchLivePool>>,
): Exclude<LivePoolState, { readonly status: "loading" }> {
  if (!result.ok) return { status: "error", error: result.error, kind: result.kind };

  return { status: "ready", record: result.data, origin: result.origin };
}

export function useLivePool(pool: string): LivePool {
  const [state, setState] = useState<LivePoolState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading" });

    void fetchLivePool(pool).then((result) => {
      // A response for a superseded address or refresh is dropped, not rendered.
      if (requestId.current !== id) return;
      setState(stateFrom(result));
    });

    return () => {
      // A late response must not land on the next pool or on an unmounted page.
      if (requestId.current === id) requestId.current += 1;
    };
  }, [pool, nonce]);

  const refresh = useCallback(() => {
    setNonce((previous) => previous + 1);
  }, []);

  return { state, refresh };
}
