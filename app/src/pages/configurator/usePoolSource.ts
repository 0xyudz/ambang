/**
 * Whether the sizing screen can read this pool from a committed file, or has to read it live.
 *
 * ## Why this decision exists at all
 *
 * `#/size?pool=…` used to assume a snapshot. `useSnapshotLookup` threw
 * `No snapshot in the catalogue for pool X` for every pool Discover listed from CoinGecko, so the
 * one screen a reader reaches after choosing a pool answered with an error describing a mistake
 * they had not made. The catalogue is a temporary copy of what the API serves; membership in it is
 * therefore a *source* question — where should these numbers be read from — and not a permission
 * question.
 *
 * ## Why catalogue membership, and not "try the snapshot and fall back"
 *
 * A fallback would spend two requests on every arrival and would make the committed path depend on
 * a failure. Reading `data/index.json` first is one small request that answers the question
 * directly, and it is the same index the loader would consult anyway.
 *
 * ## Why an unreadable index answers `live`
 *
 * If the index cannot be read then no committed snapshot can be resolved either — `resolveRef`
 * needs the same index — so the live path is the only one that can produce a form. A live read of
 * a pool that does have a committed file is still an honest reading: every figure is labelled with
 * its origin, and the reader is told there is no snapshot behind it. The alternative was an error
 * screen that told the reader nothing about the pool.
 */
import { useEffect, useSyncExternalStore } from "react";

import { getState, loadIndex, subscribe } from "../../state/snapshot-store.js";
import type { SnapshotStoreState } from "../../state/snapshot-store.js";

/** Where the sizing screen should read a named pool's numbers from. */
export type PoolSource = "loading" | "committed" | "live";

/**
 * The source for one pool, as a pure function of the catalogue's state.
 *
 * Exported so the decision can be asserted without React or a fetch: the interesting case is a
 * `ready` index that does not name the pool, which is every live pool Discover lists.
 */
export function poolSourceOf(state: SnapshotStoreState, pool: string): PoolSource {
  if (state.status === "idle" || state.status === "loading") return "loading";
  if (state.status !== "ready") return "live";

  return state.entries.some((entry) => entry.pool === pool) ? "committed" : "live";
}

/** The source for one pool, reading the catalogue index on mount. */
export function usePoolSource(pool: string): PoolSource {
  const store = useSyncExternalStore(subscribe, getState, getState);

  useEffect(() => {
    void loadIndex().catch(() => undefined);
  }, []);

  return poolSourceOf(store, pool);
}
