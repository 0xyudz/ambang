/**
 * The venue comparison, loaded beside the card rather than inside it.
 *
 * ## Why this is a separate hook with its own failure state
 *
 * Comparing venues needs the whole catalogue: one snapshot per pool, fetched from
 * `data/`. That is a network read the card does not need and must not wait on. So
 * this hook loads it after the run has already rendered, and every state it can
 * reach is a state the panel can print:
 *
 *   - `loading` — the catalogue is being read;
 *   - `ready`   — the comparison, with refusals carried inside it;
 *   - `error`   — the catalogue could not be read, and the reason.
 *
 * The one thing it must never do is throw. A missing `index.json` would otherwise
 * take down a result card whose own numbers are correct and verified, which is the
 * worst trade the product could make.
 *
 * ## Why the comparison is recomputed when the run changes but not on every render
 *
 * `compareVenues` runs the engine once per candidate venue. The effect is keyed on
 * a serialized identity — pool, date, params — so a re-render from a copy button or
 * a scroll does not re-simulate three pools.
 */
import { useEffect, useRef, useState } from "react";

import { compareVenues } from "../../../../application/compare-venues.js";
import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { APP_CONFIG } from "../../state/app-config.js";
import type { VenueComparison } from "../../../../core/types/venue-comparison.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type VenueComparisonState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly comparison: VenueComparison }
  | { readonly status: "error"; readonly message: string };

export type VenueComparisonRequest = {
  readonly snapshot: Snapshot;
  readonly output: SimulateOutput;
  readonly params: SimParams;
  /**
   * The gate the card's own run was issued under.
   *
   * Required, so the panel cannot be rendered without an authorization decision having
   * been made for the pool it compares. The arms are candidate venues for the *same*
   * position, so they inherit this decision rather than obtaining a second one.
   */
  readonly gate: RunGate;
};

export function useVenueComparison(request: VenueComparisonRequest | null): VenueComparisonState {
  const [state, setState] = useState<VenueComparisonState>({ status: "loading" });

  const key =
    request === null
      ? null
      : JSON.stringify({
          pool: request.snapshot.pool.address,
          date: request.snapshot.fetchedAt,
          params: request.params,
        });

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

async function execute(request: VenueComparisonRequest): Promise<VenueComparisonState> {
  try {
    const entries = await loadIndex();
    const catalogue = await Promise.all(
      entries
        .filter((entry) => entry.pool !== request.snapshot.pool.address)
        .map((entry) => loadSnapshot(entry.pool, entry.date)),
    );

    const comparison = compareVenues({
      reference: { snapshot: request.snapshot, output: request.output, params: request.params },
      // The reference pool is included so the comparison can decide for itself
      // which arms to run; it filters its own address out.
      catalogue: [request.snapshot, ...catalogue],
      config: APP_CONFIG,
      now: request.snapshot.fetchedAt,
      gate: request.gate,
    });

    return { status: "ready", comparison };
  } catch (error) {
    return { status: "error", message: describe(error) };
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
