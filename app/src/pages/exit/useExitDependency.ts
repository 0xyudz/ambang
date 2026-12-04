/**
 * The exit-dependency reading, loaded beside the result card.
 *
 * ## Why this is fetched after the run, not with it
 *
 * A scan is 80 routes — about 20 KB — and most pools have none. Fetching one up front
 * would cost every visitor a download to answer a question most of them will not see.
 * The hook reads the catalogue and then the token's scan once the card is already on
 * screen.
 *
 * ## Why the token comes from the catalogue and not from the pool name
 *
 * `snapshot.pool.name` is `SKHY / USDC`, a display string. Picking the non-stable half
 * by comparing it against a symbol list is the mistake route classification avoids, so
 * the pool→token link is read from `data/exit/index.json`, which the recording step
 * wrote from the API's `relationships`.
 *
 * ## Why every state is printable
 *
 * `not-recorded` is the ordinary case and is not a failure: it says a measurement was
 * never taken, which is a different statement from "the exit is fine". `error` carries
 * the message. Nothing here throws into the card — a missing scan must not take down a
 * result whose own numbers are correct and verified.
 */
import { useEffect, useRef, useState } from "react";

import { computeExitDependency } from "../../../../core/engine/exit/exit-dependency.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { exitEntryForPool } from "../../state/exit-index-store.js";
import { loadExitScan } from "../../state/exit-store.js";
import type { ExitDependency } from "../../../../core/types/exit-dependency.js";

export type ExitDependencyState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly reading: ExitDependency }
  | { readonly status: "not-recorded" }
  | { readonly status: "error"; readonly message: string };

export type ExitDependencyRequest = {
  /** The pool the position is in. */
  readonly pool: string;
};

export function useExitDependency(request: ExitDependencyRequest | null): ExitDependencyState {
  const [state, setState] = useState<ExitDependencyState>({ status: "loading" });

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

async function execute(request: ExitDependencyRequest): Promise<ExitDependencyState> {
  try {
    const entry = await exitEntryForPool(request.pool);
    if (entry === null) return { status: "not-recorded" };

    const scan = await loadExitScan(entry.tokenMint);
    if (scan === null) return { status: "not-recorded" };

    return {
      status: "ready",
      reading: computeExitDependency({
        tokenMint: scan.tokenMint,
        tokenSymbol: scan.tokenSymbol,
        thisPool: request.pool,
        routes: scan.routes,
        config: APP_CONFIG.exitDependency,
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
