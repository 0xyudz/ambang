/**
 * One Discover row, assembled from files rather than from a list of pools.
 *
 * ## Why a row is a value and not a component's local state
 *
 * Everything a card prints is decided here: which snapshot it read, what the evidence
 * says Ambang can do with the pool, and which optional recordings exist. A card that
 * computed any of those itself would be a second place where "can this pool be
 * simulated" is answered, and the second answer is the one that goes stale.
 *
 * ## Why `capability` is computed per row and not once for the page
 *
 * Classification is per pool: R04 looks the address up in the registry, and R41 depends
 * on the mechanism the registry recorded for *that* entry. A page-level verdict would
 * have to be the weakest of them and would then be wrong for every other row.
 */
import { capabilityOf } from "../../state/capability.js";
import type { Capability, SnapshotPresence } from "../../state/capability.js";
import type { GateEvidence } from "../../../../application/gate-run.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/** Which optional recordings exist for a pool. Absent is a fact, not a zero. */
export type Coverage = {
  readonly hourly: boolean;
  readonly basis: boolean;
  readonly exit: boolean;
};

export type DiscoverRow = {
  readonly entry: SnapshotIndexEntry;
  readonly snapshot: Snapshot | null;
  /** Tickers from `data/tokens.json`, in pair order. Empty when unrecorded. */
  readonly symbols: readonly string[];
  readonly capability: Capability;
  readonly coverage: Coverage;
};

export type RowSources = {
  readonly details: ReadonlyMap<string, Snapshot>;
  readonly symbols: ReadonlyMap<string, readonly string[]>;
  readonly basisPools: ReadonlySet<string>;
  readonly exitPools: ReadonlySet<string>;
  readonly evidence: GateEvidence;
  /** The trusted instant, read once at the boundary and shared by every row. */
  readonly asOf: string;
};

export function buildRow(entry: SnapshotIndexEntry, sources: RowSources): DiscoverRow {
  const snapshot = sources.details.get(entry.pool) ?? null;

  return {
    entry,
    snapshot,
    symbols: sources.symbols.get(entry.pool) ?? [],
    capability: capabilityOf(presenceOf(snapshot), sources.evidence, sources.asOf),
    coverage: {
      // `hour` is optional in the snapshot schema, so its presence is a recorded fact
      // about this pool rather than a setting.
      hourly: (snapshot?.series.hour?.length ?? 0) > 0,
      basis: sources.basisPools.has(entry.pool),
      exit: sources.exitPools.has(entry.pool),
    },
  };
}

/**
 * The snapshot, or the sentence explaining why there is none.
 *
 * The two failure modes are different and are worded differently: a file that has not
 * arrived yet, and a file the index named that could not be read. Only the second is
 * `data-unavailable`, because the first is a moment in time.
 */
function presenceOf(snapshot: Snapshot | null): SnapshotPresence {
  if (snapshot !== null) return { present: true, snapshot };

  return {
    present: false,
    reason:
      "The index names a snapshot for this pool, but the file could not be read. " +
      "Nothing about this pool has been recorded, so nothing can be classified.",
  };
}

/** Every recorded day for one pool, newest first. Used by the detail view. */
export function recordedDates(
  entries: readonly SnapshotIndexEntry[],
  pool: string,
): readonly SnapshotIndexEntry[] {
  return entries
    .filter((entry) => entry.pool === pool)
    .slice()
    .sort((left, right) => (left.date < right.date ? 1 : -1));
}
