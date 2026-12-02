/**
 * Loading one pool's snapshot for the configurator.
 *
 * The page needs the snapshot to know the history depth, the fee tier the chain
 * supplied, the pool type that decides the IL model, and the candles the bounds
 * preview is centred on. All of that comes from one file, so one hook loads it.
 *
 * Three states, and the third is not an error: a pool named in the URL that has
 * no snapshot in the catalogue is a stale link, and saying so is more useful than
 * an empty form.
 */
import { useEffect, useState } from "react";

import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type SnapshotLoad =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly snapshot: Snapshot }
  | { readonly status: "error"; readonly message: string };

export function useSnapshotForPool(pool: string | null): SnapshotLoad {
  const [state, setState] = useState<SnapshotLoad>({ status: "loading" });

  useEffect(() => {
    if (pool === null) return;

    let cancelled = false;
    setState({ status: "loading" });

    loadLatest(pool)
      .then((snapshot) => {
        if (!cancelled) setState({ status: "ready", snapshot });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(cause) });
      });

    return () => {
      cancelled = true;
    };
  }, [pool]);

  return state;
}

/** The newest snapshot for a pool, because the configurator configures today's decision. */
async function loadLatest(pool: string): Promise<Snapshot> {
  const entries = await loadIndex();
  const forPool = entries.filter((entry) => entry.pool === pool);
  if (forPool.length === 0) {
    throw new Error(`No snapshot in the catalogue for pool ${pool}. Run npm run snapshot first.`);
  }

  const latest = forPool.reduce((best, entry) => (entry.date > best.date ? entry : best));
  return loadSnapshot(latest.pool, latest.date);
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
