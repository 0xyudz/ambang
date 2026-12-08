/**
 * Everything the Intelligence page needs about one pool, read from committed files.
 *
 * ## Why not `useDiscover`
 *
 * `useDiscover` loads one snapshot per pool in the catalogue — six files — and classifies
 * every one of them, because its job is to rank and filter the whole list. Intelligence
 * talks about **one** pool: the one in context. Loading six to show one would make the page
 * slower for facts it does not print.
 *
 * ## Why the capability comes from `capabilityOf` and not from a flag
 *
 * It is the same function Discover and the pool page use, over the same evidence, at the
 * same trusted instant. A second way to answer "may this pool be simulated" is the second
 * answer that goes stale the moment a registry is committed.
 *
 * ## Why a missing recording is `false` and a failed read is a sentence
 *
 * "Nobody scanned this token's exit" and "the exit catalogue could not be parsed" are
 * different facts. The first is ordinary; the second is a defect in a committed file. So the
 * two catalogues are read independently and a failure becomes a warning rather than being
 * collapsed into the same absence.
 */
import { useEffect, useState } from "react";

import { capabilityOf } from "../../state/capability.js";
import { basisEntryForPool } from "../../state/basis-index-store.js";
import { exitEntryForPool } from "../../state/exit-index-store.js";
import { loadGateEvidence, trustedNow } from "../../state/run-gate.js";
import { loadIndex, loadSnapshot } from "../../state/snapshot-store.js";
import { newestEntry, newestForPool } from "../position/catalogue-lookup.js";
import type { Capability } from "../../state/capability.js";
import type { Recordings } from "./panel-access.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

export type IntelligenceState =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly entry: SnapshotIndexEntry;
      readonly snapshot: Snapshot;
      readonly capability: Capability;
      readonly recordings: Recordings;
      readonly warnings: readonly string[];
      /** The newest committed date for this pool, which `entry.date` may be older than. */
      readonly newestDate: string;
    }
  | { readonly status: "empty"; readonly pool: string | null }
  | { readonly status: "error"; readonly message: string };

export function useIntelligence(pool: string | null, date: string | null): IntelligenceState {
  const [state, setState] = useState<IntelligenceState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });

    void resolve(pool, date)
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: "error", message: describe(error) });
      });

    return () => {
      cancelled = true;
    };
  }, [pool, date]);

  return state;
}

/**
 * Which committed file the link means.
 *
 * A pool alone means its newest snapshot, the same rule every position screen uses. A pool
 * **and** a date means that exact pair: the link came from a run, and loading a newer file
 * would hand the two analysis doors a position configured for a different day.
 *
 * `null` when the catalogue does not hold the pair. That is `empty`, not `error` — the
 * catalogue loaded and simply does not name this file.
 */
function pickEntry(
  entries: readonly SnapshotIndexEntry[],
  pool: string | null,
  date: string | null,
): SnapshotIndexEntry | null {
  if (pool === null) return newestEntry(entries);
  if (date === null) return newestForPool(entries, pool);

  return entries.find((candidate) => candidate.pool === pool && candidate.date === date) ?? null;
}

/** A catalogue read that either produced an entry or did not, and one sentence if not. */
type Settled = {
  readonly recorded: boolean;
  readonly warning: string | null;
};

async function resolve(pool: string | null, date: string | null): Promise<IntelligenceState> {
  const entries = await loadIndex();
  const entry = pickEntry(entries, pool, date);
  if (entry === null) return { status: "empty", pool };

  const [snapshot, evidence, exit, basis] = await Promise.all([
    loadSnapshot(entry.pool, entry.date),
    loadGateEvidence(),
    settle(exitEntryForPool(entry.pool)),
    settle(basisEntryForPool(entry.pool)),
  ]);

  return {
    status: "ready",
    entry,
    snapshot,
    capability: capabilityOf({ present: true, snapshot }, evidence, trustedNow()),
    recordings: {
      hourly: (snapshot.series.hour?.length ?? 0) > 0,
      exit: exit.recorded,
      basis: basis.recorded,
    },
    warnings: warningsOf(exit, basis),
    // The page can be reading an older file than the pool has, because a result link names the
    // exact day its position was run on. The head says which of the two it is reading.
    newestDate: newestForPool(entries, entry.pool)?.date ?? entry.date,
  };
}

/**
 * A recording catalogue that could not be read contributes no flag and one sentence.
 *
 * An unreadable catalogue means the page cannot say whether a scan exists, which is
 * different from saying it does not. The warning is what keeps the two apart.
 */
async function settle(read: Promise<unknown>): Promise<Settled> {
  try {
    return { recorded: (await read) !== null, warning: null };
  } catch (error) {
    return { recorded: false, warning: describe(error) };
  }
}

function warningsOf(exit: Settled, basis: Settled): readonly string[] {
  return [
    exit.warning === null ? null : `The exit catalogue could not be read: ${exit.warning}`,
    basis.warning === null ? null : `The basis catalogue could not be read: ${basis.warning}`,
  ].filter((line): line is string => line !== null);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
