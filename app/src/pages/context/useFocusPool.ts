/**
 * The pool a section landing page is talking about, and what Ambang can do with it.
 *
 * ## Why the landing pages need this at all
 *
 * Planner and Intelligence are not screens with a pool of their own: they are doors into
 * screens that take one. A landing page that offered "Read the result" without saying
 * which pool it would read would be offering a click with an unknown destination, and on
 * this repository it would be worse than that — no committed pool is authorised, so the
 * click would end in a refusal. So the landing page loads the pool the link would mean
 * and states its capability before the reader commits.
 *
 * ## Why the newest snapshot is the fallback
 *
 * It is the same rule every position screen already uses (`lookupForPool(null)`), so a
 * bare `#/planner` and a bare `#/size` cannot disagree about which file they mean. The
 * page prints the pool name and date it chose, so the choice is visible rather than
 * implied.
 *
 * ## Why the capability is a value, not a boolean
 *
 * `capabilityOf` is the same function Discover uses. A boolean here would be a second
 * answer to "may this pool be simulated", and the second answer is the one that goes
 * stale when a registry is committed.
 */
import { useEffect, useState } from "react";

import { capabilityOf } from "../../state/capability.js";
import { loadGateEvidence, trustedNow } from "../../state/run-gate.js";
import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { newestEntry } from "../position/catalogue-lookup.js";
import type { Capability } from "../../state/capability.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

export type FocusPool =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly entry: SnapshotIndexEntry;
      readonly snapshot: Snapshot;
      readonly capability: Capability;
    }
  | { readonly status: "empty" }
  | { readonly status: "error"; readonly message: string };

/**
 * The newest committed pool, or the named one when a link names it.
 *
 * A named pool with no committed snapshot is `empty`, not `error`: the catalogue loaded
 * fine and simply does not hold that pool. The two have different fixes and the page
 * says which.
 */
export function useFocusPool(pool: string | null): FocusPool {
  const [state, setState] = useState<FocusPool>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });

    void resolve(pool)
      .then((next) => {
        if (!cancelled) setState(next);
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

async function resolve(pool: string | null): Promise<FocusPool> {
  const entries = await loadIndex();
  const entry = pool === null ? newestEntry(entries) : newestFor(entries, pool);
  if (entry === null) return { status: "empty" };

  const [snapshot, evidence] = await Promise.all([
    loadSnapshot(entry.pool, entry.date),
    loadGateEvidence(),
  ]);

  return {
    status: "ready",
    entry,
    snapshot,
    capability: capabilityOf({ present: true, snapshot }, evidence, trustedNow()),
  };
}

/** The newest entry for one pool. `newestForPool` is the same rule the loaders use. */
function newestFor(
  entries: readonly SnapshotIndexEntry[],
  pool: string,
): SnapshotIndexEntry | null {
  return newestEntry(entries.filter((entry) => entry.pool === pool));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
