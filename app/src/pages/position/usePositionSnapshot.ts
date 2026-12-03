/**
 * Loading the snapshot a position link points at — named, or the newest one.
 *
 * ## Why this is not `useSnapshotAt`
 *
 * A result link always names a pool and a date, and running a different file would
 * produce a receipt for a question nobody asked. The analysis screens are the
 * opposite: their bare form means "whatever is newest", because a reader arriving
 * from the nav has not chosen a position yet.
 *
 * So there are two resolutions and one hook. A link that names a pair loads that
 * pair exactly; a link that names nothing loads the newest entry in the catalogue.
 * Both end at the same `loadSnapshot`, which caches by `pool/date`, so a result page
 * and a curve page open on the same pair share one request.
 *
 * ## Why an empty catalogue is an error here
 *
 * The pool picker treats "no snapshots" as a legitimate empty state, because a
 * fresh clone should see a picker that says so. A curve or a distribution has no
 * meaning without a snapshot, and "run `npm run snapshot` first" is the only useful
 * thing to say, so it is said as an error.
 */
import { useEffect, useState } from "react";

import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import type { SimulationRequest } from "../result/result-params.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type PositionSnapshotLoad =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly snapshot: Snapshot }
  | { readonly status: "error"; readonly message: string };

export function usePositionSnapshot(request: SimulationRequest | null): PositionSnapshotLoad {
  const [state, setState] = useState<PositionSnapshotLoad>({ status: "loading" });
  const pool = request?.pool ?? null;
  const date = request?.date ?? null;

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });

    resolve(pool, date)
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

/** The named pair, or the newest snapshot in the catalogue. */
async function resolve(pool: string | null, date: string | null): Promise<Snapshot> {
  if (pool !== null && date !== null) return loadSnapshot(pool, date);

  const entries = await loadIndex();
  const newest = entries.reduce<(typeof entries)[number] | null>(
    (best, entry) => (best === null || entry.date > best.date ? entry : best),
    null,
  );
  if (newest === null) {
    throw new Error("The catalogue holds no snapshots. Run npm run snapshot first.");
  }

  return loadSnapshot(newest.pool, newest.date);
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
