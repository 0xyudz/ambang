/**
 * The wrapper-basis reading, loaded beside the result card.
 *
 * ## Why this is fetched after the run, not with it
 *
 * A scan is up to 14 wrappers — a few KB — and most pools are not tokenized assets. The
 * hook reads the catalogue and then the asset's scan once the card is already on screen.
 *
 * ## Why the asset comes from the catalogue and not from the pool name
 *
 * `snapshot.pool.name` is `SKHY / USDC`, a display string, and two different wrappers of
 * one asset can share a ticker. The pool→asset link is read from `data/basis/index.json`,
 * which the recording step wrote after resolving it through the API.
 *
 * ## Why the floor comes from the scan and not from the live config
 *
 * The scan records the floor that was in force when it was taken. Re-applying today's
 * config would let a config edit silently move a published spread without anything on
 * disk changing — the number would no longer be derivable from the committed evidence.
 *
 * ## Why every state is printable
 *
 * `not-recorded` is the ordinary case and is not a failure: it says a measurement was
 * never taken, which is a different statement from "the basis is zero". Nothing here
 * throws into the card — a missing scan must not take down a result whose own numbers
 * are correct and verified.
 */
import { useEffect, useRef, useState } from "react";

import { computeWrapperBasis } from "../../../../core/engine/basis/wrapper-basis.js";
import { basisEntryForPool } from "../../state/basis-index-store.js";
import { loadBasisScan } from "../../state/basis-store.js";
import type { WrapperBasis } from "../../../../core/types/wrapper-basis.js";

export type WrapperBasisState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly reading: WrapperBasis }
  | { readonly status: "not-recorded" }
  | { readonly status: "error"; readonly message: string };

export type WrapperBasisRequest = {
  /** The pool the position is in. */
  readonly pool: string;
};

export function useWrapperBasis(request: WrapperBasisRequest | null): WrapperBasisState {
  const [state, setState] = useState<WrapperBasisState>({ status: "loading" });

  const key = request === null ? null : request.pool;
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    const current = latest.current;
    if (key === null || current === null) return;

    let cancelled = false;
    setState({ status: "loading" });

    void execute(current).then((next) => {
      if (!cancelled) setState(next);
    });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

async function execute(request: WrapperBasisRequest): Promise<WrapperBasisState> {
  try {
    const entry = await basisEntryForPool(request.pool);
    if (entry === null) return { status: "not-recorded" };

    const scan = await loadBasisScan(entry.rwaId);
    if (scan === null) return { status: "not-recorded" };

    return {
      status: "ready",
      reading: computeWrapperBasis({
        thisMint: entry.tokenMint,
        coinId: entry.coinId,
        rwaId: scan.rwaId,
        rwaName: scan.rwaName,
        rwaAssetType: scan.rwaAssetType,
        quotes: scan.quotes,
        minLiquidityUsd: scan.minLiquidityUsd,
        truncated: scan.truncated,
      }),
    };
  } catch (error) {
    return { status: "error", message: describe(error) };
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
