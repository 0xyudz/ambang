/**
 * The index, read for one pool's page.
 *
 * ## Why this is a second hook rather than a field on `useDiscover`
 *
 * `useDiscover` collapses the index to one row per pool and loads one snapshot per pool.
 * The detail page needs the opposite: every committed day for one pool, and no
 * snapshots. Sharing the hook would make every Discover render fetch the full day list
 * it never shows, and would make the detail page classify the whole catalogue.
 *
 * ## Why the failure is a value
 *
 * The page can still say what the pool's capability is from the row it already found;
 * a catalogue read that fails afterwards costs the day list, not the page. Throwing
 * would take down a screen whose most important claim is still available.
 */
import { useEffect, useState } from "react";

import { loadIndex } from "../../state/snapshot-store.js";
import type { SnapshotIndexEntry } from "../../state/snapshot-store.js";

export type PoolHistory =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly pool: string; readonly entries: readonly SnapshotIndexEntry[] }
  | { readonly status: "error"; readonly message: string };

export function usePoolHistory(pool: string): PoolHistory {
  const [state, setState] = useState<PoolHistory>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });

    loadIndex()
      .then((entries) => {
        if (!cancelled) setState({ status: "ready", pool, entries });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [pool]);

  return state;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
