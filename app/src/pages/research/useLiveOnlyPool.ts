/**
 * A pool read live, for a Strategy Autopsy the catalogue cannot resolve.
 *
 * ## Why this is not `useLivePool`
 *
 * `useLivePool` fetches on mount, unconditionally, because a detail page's whole subject is
 * the address it was given. Here the address is optional and the fetch is conditional: a
 * pool the catalogue *does* hold is analysed from committed evidence, and reading it live
 * would spend a metered call to fetch figures the analysis does not use. So this hook takes
 * `null` and stays idle, and the caller decides whether it needs a live read at all.
 *
 * ## Why the failure is a value and not a throw
 *
 * A bridge that is not deployed and a pool that does not exist are different facts, and the
 * page must say which. `kind` carries that distinction from the transport; `error` carries
 * the sentence. Throwing would replace both with a blank screen.
 *
 * ## Why a superseded address cannot land
 *
 * A reader can follow a second result link while the first read is in flight. The response
 * is dropped by id rather than by comparing strings, because two links naming the same pool
 * are still two reads and the older one must not overwrite the newer.
 */
import { useEffect, useRef, useState } from "react";

import { fetchLivePool } from "../../state/market-client.js";
import type { MarketErrorKind } from "../../state/market-client.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export type LiveOnlyState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly error: string; readonly kind: MarketErrorKind }
  | { readonly status: "ready"; readonly record: MarketPoolRecord };

/** A settled live read as page state, separated so it can be asserted without React. */
export function liveOnlyStateFrom(
  result: Awaited<ReturnType<typeof fetchLivePool>>,
): Exclude<LiveOnlyState, { readonly status: "idle" } | { readonly status: "loading" }> {
  if (!result.ok) return { status: "failed", error: result.error, kind: result.kind };

  return { status: "ready", record: result.data };
}

export function useLiveOnlyPool(pool: string | null): LiveOnlyState {
  const [state, setState] = useState<LiveOnlyState>({ status: "idle" });
  const requestId = useRef(0);

  useEffect(() => {
    // Bumping the id even when there is nothing to fetch is what cancels an in-flight read
    // for a pool the reader has left.
    const id = requestId.current + 1;
    requestId.current = id;

    if (pool === null) {
      setState({ status: "idle" });
      return;
    }

    setState({ status: "loading" });
    void fetchLivePool(pool).then((result) => {
      if (requestId.current !== id) return;
      setState(liveOnlyStateFrom(result));
    });

    return () => {
      if (requestId.current === id) requestId.current += 1;
    };
  }, [pool]);

  return state;
}
