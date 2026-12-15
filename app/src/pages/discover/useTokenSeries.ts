/**
 * One token's cross-pool series, read on demand.
 *
 * ## Why this is a reader action and not loaded with the record
 *
 * The pool detail read is what makes the page possible. This series answers a different question —
 * "what did this asset do across every venue" — and it costs up to
 * `MAX_TOKEN_CANDLE_PAGES + MAX_TOKEN_TAPE_PAGES` metered calls. Loading it beside the record
 * would spend that on every pool page, including the pages a reader only glanced at.
 *
 * ## Why the token address is not the pool address
 *
 * The candle endpoint is keyed by token. The caller passes the base token of the pool it is
 * looking at, because that is the asset the reader came to read about — and the panel says the
 * series is the token's, not the pool's, because the provider will not say which pool it used.
 *
 * ## Why the request is captured with the result
 *
 * A reader can move to another pool while a read is in flight. Keeping the request beside the
 * result, and dropping a superseded response by id, is what stops one token's series rendering
 * under another token's heading.
 */
import { useCallback, useRef, useState } from "react";

import { fetchLiveTokenSeries } from "../../state/market-client.js";
import type { MarketErrorKind, TokenSeriesPayload } from "../../state/market-client.js";

/** What one token-series read asked for, kept beside its result so a label cannot drift. */
export type TokenSeriesRequestState = {
  readonly tokenAddress: string;
  readonly timeframe: "day" | "hour";
  readonly days: number;
  readonly tradingPeriod?: "1d" | "7d" | "30d";
};

export type TokenSeriesState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly request: TokenSeriesRequestState }
  | {
      readonly status: "failed";
      readonly request: TokenSeriesRequestState;
      readonly error: string;
      readonly reason: MarketErrorKind;
    }
  | {
      readonly status: "ready";
      readonly request: TokenSeriesRequestState;
      readonly payload: TokenSeriesPayload;
    };

export type TokenSeries = {
  readonly state: TokenSeriesState;
  readonly load: (request: TokenSeriesRequestState) => void;
  readonly clear: () => void;
};

/**
 * A settled response as page state, separated so it can be asserted without React.
 *
 * A failure keeps the request: the panel prints which token the failed read was about, and a
 * retry re-sends the same question rather than whatever the page has drifted to.
 */
export function tokenSeriesStateFrom(
  request: TokenSeriesRequestState,
  result: Awaited<ReturnType<typeof fetchLiveTokenSeries>>,
): Exclude<TokenSeriesState, { readonly status: "idle" } | { readonly status: "loading" }> {
  if (!result.ok) return { status: "failed", request, error: result.error, reason: result.kind };

  return { status: "ready", request, payload: result.data };
}

export function useTokenSeries(): TokenSeries {
  const [state, setState] = useState<TokenSeriesState>({ status: "idle" });
  const requestId = useRef(0);

  const load = useCallback((request: TokenSeriesRequestState) => {
    const id = requestId.current + 1;
    requestId.current = id;
    setState({ status: "loading", request });

    void fetchLiveTokenSeries(request).then((result) => {
      // A response for a token the reader has left is dropped, not rendered.
      if (requestId.current !== id) return;
      setState(tokenSeriesStateFrom(request, result));
    });
  }, []);

  const clear = useCallback(() => {
    requestId.current += 1;
    setState({ status: "idle" });
  }, []);

  return { state, load, clear };
}
