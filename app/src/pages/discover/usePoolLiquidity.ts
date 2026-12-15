/**
 * One pool's liquidity events, read on demand.
 *
 * ## Why this is not read with the pool record
 *
 * The detail read is what makes a pool page possible at all; this series is an
 * explanation of how the pool's depth got there, and it exists for two Solana DEXes
 * only. Loading it beside the record would mean every pool page spent a call to
 * discover that most pools have no coverage — and, worse, a reader would see a
 * liquidity section that is empty for reasons that have nothing to do with the pool.
 *
 * So it is a reader action with its own button, and the button says what it costs.
 *
 * ## Why the DEX is carried in the request
 *
 * Coverage is a function of `(network, dex)`, and the bridge refuses to spend a call
 * to look it up. The record already reported the DEX, so the hook sends it. When the
 * record has no DEX, the hook still asks: the bridge answers `not-covered` with a
 * sentence saying no read was attempted, which is a better answer than the panel
 * silently offering nothing.
 *
 * ## Why the request is captured with the result
 *
 * A reader can navigate to another pool while a read is in flight. Keeping the
 * request beside the result, and dropping a superseded response by id, is what stops
 * one pool's events rendering under another pool's heading.
 */
import { useCallback, useRef, useState } from "react";

import { fetchLiveLiquidity } from "../../state/market-client.js";
import type { LiquidityPayload, MarketErrorKind } from "../../state/market-client.js";

/** What one liquidity read asked for, kept beside its result so a label cannot drift. */
export type LiquidityRequestState = {
  readonly poolAddress: string;
  readonly dexId: string | null;
};

export type LiquidityState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly request: LiquidityRequestState }
  | {
      readonly status: "failed";
      readonly request: LiquidityRequestState;
      readonly error: string;
      readonly reason: MarketErrorKind;
    }
  | {
      readonly status: "ready";
      readonly request: LiquidityRequestState;
      readonly payload: LiquidityPayload;
    };

export type PoolLiquidity = {
  readonly state: LiquidityState;
  readonly load: (request: LiquidityRequestState) => void;
  readonly clear: () => void;
};

/**
 * A settled response as page state, separated so it can be asserted without React.
 *
 * A failure keeps the request: the panel prints which venue the failed read was
 * about, and a retry re-sends the same question rather than whatever the page has
 * drifted to.
 */
export function liquidityStateFrom(
  request: LiquidityRequestState,
  result: Awaited<ReturnType<typeof fetchLiveLiquidity>>,
): Exclude<LiquidityState, { readonly status: "idle" } | { readonly status: "loading" }> {
  if (!result.ok) return { status: "failed", request, error: result.error, reason: result.kind };

  return { status: "ready", request, payload: result.data };
}

export function usePoolLiquidity(): PoolLiquidity {
  const [state, setState] = useState<LiquidityState>({ status: "idle" });
  const requestId = useRef(0);

  const load = useCallback((request: LiquidityRequestState) => {
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading", request });

    void fetchLiveLiquidity(request.poolAddress, request.dexId).then((result) => {
      // A response for a pool the reader has left is dropped, not rendered.
      if (requestId.current !== id) return;
      setState(liquidityStateFrom(request, result));
    });
  }, []);

  const clear = useCallback(() => {
    requestId.current += 1;
    setState({ status: "idle" });
  }, []);

  return { state, load, clear };
}
