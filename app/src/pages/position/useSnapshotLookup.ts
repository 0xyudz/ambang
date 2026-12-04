/**
 * Loading the snapshot a screen means, from one lookup rule.
 *
 * ## Why one hook replaced three
 *
 * There used to be three loaders — `useSnapshotForPool` (newest for a named pool),
 * `usePositionSnapshot` (newest in the catalogue), and `useSnapshotAt` (an exact
 * pair) — and each was correct about its own screen. The bug they produced was
 * invisible from inside any one of them: the nav's bare `#/size` and `#/result`
 * reached the configurator with no pool and the result page with no pair, and both
 * screens rendered an empty state while `#/stability` and `#/rolling`, opened by the
 * same click, rendered real numbers. Three loaders meant three answers to "which
 * file am I looking at", and only two of the three had a fallback.
 *
 * So the rule is a value (`catalogue-lookup.ts`) and the loader is one hook. A
 * screen cannot invent a fourth fallback because there is nowhere to put it.
 *
 * ## Why the effect is keyed on a string and reads the value from a ref
 *
 * Pages build their lookup inline on every render, so depending on the object would
 * re-fetch on every unrelated render. `lookupKey` is the value, which keeps the
 * dependency list to one string; the ref carries the object the effect should use,
 * which is the same arrangement `useRunSimulation` uses for its request.
 *
 * ## Why `exact` never consults the index
 *
 * A link that names a pool and a date is evidence — the receipt records both. A
 * lookup that consulted the index could silently re-date the run when the index was
 * stale, and the receipt would then name a file it did not read.
 *
 * ## Why an empty catalogue is an error here
 *
 * The picker treats "no snapshots" as a legitimate empty state, because a fresh
 * clone should see a picker that says so. A chart, a form, or a receipt has no
 * meaning without a snapshot, and "run `npm run snapshot` first" is the only useful
 * thing to say, so it is said as an error.
 */
import { useEffect, useRef, useState } from "react";

import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { lookupKey, resolveRef } from "./catalogue-lookup.js";
import type { CatalogueLookup, SnapshotRef } from "./catalogue-lookup.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type SnapshotLoad =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly snapshot: Snapshot;
      /** The file that was actually read. A screen must print this, not a guess. */
      readonly ref: SnapshotRef;
    }
  | { readonly status: "error"; readonly message: string };

export function useSnapshotLookup(lookup: CatalogueLookup): SnapshotLoad {
  const [state, setState] = useState<SnapshotLoad>({ status: "loading" });
  const key = lookupKey(lookup);
  const latest = useRef(lookup);
  latest.current = lookup;

  useEffect(() => {
    const current = latest.current;
    let cancelled = false;
    setState({ status: "loading" });

    resolve(current)
      .then((loaded) => {
        if (!cancelled) setState({ status: "ready", ...loaded });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(cause) });
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

type Loaded = { readonly snapshot: Snapshot; readonly ref: SnapshotRef };

async function resolve(lookup: CatalogueLookup): Promise<Loaded> {
  if (lookup.kind === "exact") {
    const ref = { pool: lookup.pool, date: lookup.date };
    return { snapshot: await loadSnapshot(ref.pool, ref.date), ref };
  }

  const entries = await loadIndex();
  const ref = resolveRef(entries, lookup);
  if (ref === null) throw new Error(emptyReason(lookup));

  return { snapshot: await loadSnapshot(ref.pool, ref.date), ref };
}

/** Two different empty catalogues, two different sentences. */
function emptyReason(lookup: CatalogueLookup): string {
  if (lookup.kind === "newest-for-pool") {
    return `No snapshot in the catalogue for pool ${lookup.pool}. Run npm run snapshot first.`;
  }

  return "The catalogue holds no snapshots. Run npm run snapshot first.";
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
