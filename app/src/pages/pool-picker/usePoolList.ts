import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { getState, loadIndex, loadSnapshot, subscribe } from "../../state/snapshot-store.js";
import type { SnapshotIndexEntry } from "../../state/snapshot-store.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import { latestByPool } from "./pool-selection.js";

/**
 * The picker's view of the store: one latest entry per pool, plus the snapshot
 * needed to render TVL, fee tier and pool age.
 *
 * Loading the snapshot is deliberate. The index carries the pool address, the
 * name, the DEX and the history depth, but not TVL or the fee tier, and the UI
 * must not invent them. Until a snapshot arrives the row renders `—` with the
 * reason "Snapshot not loaded yet."
 */
export type PoolListState = {
  readonly status: "loading" | "ready" | "empty" | "error";
  readonly entries: readonly SnapshotIndexEntry[];
  readonly details: ReadonlyMap<string, Snapshot>;
  readonly error: string | null;
};

export function usePoolList(): PoolListState {
  const store = useSyncExternalStore(subscribe, getState);
  const [details, setDetails] = useState<ReadonlyMap<string, Snapshot>>(() => new Map());
  const entries = useMemo(() => latestByPool(store.entries), [store.entries]);

  useEffect(() => {
    loadIndex().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (store.status !== "ready") return;

    let cancelled = false;
    loadDetails(entries)
      .then((loaded) => {
        if (!cancelled) setDetails(loaded);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [store.status, entries]);

  return {
    status: store.status === "idle" ? "loading" : store.status,
    entries,
    details,
    error: store.error,
  };
}

/**
 * One fetch per pool, all in parallel. A failed snapshot does not fail the list:
 * the row falls back to `—` with a reason, because a catalogue that hides every
 * pool because one file is missing is worse than one that names the gap.
 */
async function loadDetails(
  entries: readonly SnapshotIndexEntry[],
): Promise<ReadonlyMap<string, Snapshot>> {
  const pairs = await Promise.all(
    entries.map(async (entry) => {
      const snapshot = await loadSnapshot(entry.pool, entry.date);
      return [entry.pool, snapshot] as const;
    }),
  );
  return new Map(pairs);
}
