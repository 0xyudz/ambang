/**
 * Loading the exact snapshot a link names.
 *
 * The configurator's `useSnapshotForPool` loads the **newest** snapshot for a pool,
 * because configuring today's decision is what it does. A result link is the
 * opposite: it names a pool *and a date*, and that pair is what the receipt will
 * record. Reusing the configurator's hook here would silently run a newer snapshot
 * than the link asked for — the card would be correct about a different question,
 * and the receipt's `date` would disagree with the data behind the numbers.
 *
 * So this hook takes both, and passes both through. `loadSnapshot` caches by
 * `pool/date`, so the run that follows reads the same file without a second
 * request.
 *
 * ## Why the argument is nullable
 *
 * A hook cannot be called conditionally, and the page has to reject an unparseable
 * link before it knows which file to fetch. `null` is that state: nothing is
 * fetched, and the status is `loading`, which is what the page shows while it
 * renders the rejection. The page never renders this status as a result.
 */
import { useEffect, useState } from "react";

import { loadSnapshot } from "../../state/snapshot-store.js";
import type { SnapshotRef } from "./result-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type SnapshotLoad =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly snapshot: Snapshot }
  | { readonly status: "error"; readonly message: string };

export function useSnapshotAt(ref: SnapshotRef | null): SnapshotLoad {
  const [state, setState] = useState<SnapshotLoad>({ status: "loading" });
  const pool = ref?.pool ?? null;
  const date = ref?.date ?? null;

  useEffect(() => {
    if (pool === null || date === null) return;

    let cancelled = false;
    setState({ status: "loading" });

    loadSnapshot(pool, date)
      .then((snapshot) => {
        if (!cancelled) setState({ status: "ready", snapshot });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(cause) });
      });

    return () => {
      cancelled = true;
    };
  }, [pool, date]);

  return state;
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
