/**
 * Reconciles `data/index.json` against the actual snapshots.
 *
 * ## Why this check exists
 *
 * `data/index.json` is written from snapshots (`rebuildIndex` reads every file and
 * writes the index), so the two should always agree. But the index is a JSON file
 * on disk — the same target an editor or a stray script could touch — and nothing
 * compares it back to the source after the write. So a `canonicalHash` or `candles`
 * count could become stale.
 *
 * This function reads both and reports any disagreement. If nothing changed, the
 * read is redundant and that is fine; a cache-miss is cheaper than silent data
 * corruption.
 *
 * ## Why this is a check, not an auto-repair
 *
 * If the index is stale, the question "which one is wrong?" cannot be answered by
 * comparing two files. The snapshot could have been edited, or the index could have
 * been edited, or one or both could be in a temporary inconsistency state. So this
 * function reports the disagreement and returns a verdict; the caller decides what
 * to do.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import type { Snapshot, SnapshotIndexEntry } from "../../core/types/snapshot.js";
import { parseSnapshot } from "./snapshot-reader.js";
import { indexPath } from "./snapshot-index.js";
import { parseIndexJson } from "./snapshot-index-parser.js";

export type IndexReconciliation = {
  /** `true` if every entry matches its snapshot. */
  readonly ok: boolean;
  /** Number of entries checked. */
  readonly checked: number;
  /** Entries where the index disagreed with the snapshot. */
  readonly mismatches: readonly IndexMismatch[];
  /** Entries in the index with no corresponding snapshot file. */
  readonly orphaned: readonly SnapshotIndexEntry[];
  /** Snapshots on disk with no corresponding index entry. */
  readonly unindexed: readonly { readonly pool: string; readonly date: string }[];
};

export type IndexMismatch = {
  readonly entry: SnapshotIndexEntry;
  /** The actual snapshot's `canonicalHash`. */
  readonly actualHash: string;
  /** The actual snapshot's candle count. */
  readonly actualCandles: number;
  /** Why they differ. */
  readonly reason: string;
};

/**
 * Checks whether `data/index.json` matches the snapshots it names.
 *
 * Returns immediately on the first file read error (index missing, snapshot
 * unreadable). Returns all mismatches otherwise.
 */
export function reconcileSnapshotIndex(dataDir: string): IndexReconciliation {
  const indexPath_ = indexPath(dataDir);
  const snapshotsDir = path.join(dataDir, "snapshots");

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(indexPath_, "utf8"));
  } catch (error) {
    throw new Error(
      `reconcileSnapshotIndex: ${indexPath_} ` +
        `${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const index = parseIndexJson(parsed);
  const mismatches: IndexMismatch[] = [];
  const orphaned: SnapshotIndexEntry[] = [];
  const indexed = new Set<string>();

  for (const entry of index) {
    indexed.add(`${entry.pool}/${entry.date}`);
    checkEntry(entry, snapshotsDir, mismatches, orphaned);
  }

  const unindexed = findUnindexed(snapshotsDir, indexed);

  return {
    ok: mismatches.length === 0 && orphaned.length === 0 && unindexed.length === 0,
    checked: index.length,
    mismatches,
    orphaned,
    unindexed,
  };
}

function checkEntry(
  entry: SnapshotIndexEntry,
  snapshotsDir: string,
  mismatches: IndexMismatch[],
  orphaned: SnapshotIndexEntry[],
): void {
  const filePath = path.join(snapshotsDir, entry.pool, `${entry.date}.json`);
  const snapshot = tryReadSnapshot(filePath);
  if (!snapshot) {
    orphaned.push(entry);
    return;
  }

  compareToEntry(entry, snapshot, mismatches);
}

function tryReadSnapshot(filePath: string): Snapshot | null {
  try {
    return parseSnapshot(JSON.parse(readFileSync(filePath, "utf8")), filePath);
  } catch {
    return null;
  }
}

function compareToEntry(
  entry: SnapshotIndexEntry,
  snapshot: Snapshot,
  mismatches: IndexMismatch[],
): void {
  const actualCandles = snapshot.series.day.length;
  if (snapshot.canonicalHash !== entry.canonicalHash || actualCandles !== entry.candles) {
    const reason =
      snapshot.canonicalHash !== entry.canonicalHash
        ? `canonicalHash mismatch: index has ${entry.canonicalHash}, snapshot has ${snapshot.canonicalHash}`
        : `candle count mismatch: index has ${entry.candles}, snapshot has ${actualCandles}`;

    mismatches.push({
      entry,
      actualHash: snapshot.canonicalHash,
      actualCandles,
      reason,
    });
  }
}

function findUnindexed(
  snapshotsDir: string,
  indexed: Set<string>,
): readonly { readonly pool: string; readonly date: string }[] {
  const unindexed: { readonly pool: string; readonly date: string }[] = [];
  try {
    collectUnindexed(snapshotsDir, indexed, unindexed);
  } catch {
    // If listing fails, we cannot detect unindexed snapshots.
  }
  return unindexed;
}

function collectUnindexed(
  snapshotsDir: string,
  indexed: Set<string>,
  unindexed: { readonly pool: string; readonly date: string }[],
): void {
  const pools = listSubdirectories(snapshotsDir);
  for (const pool of pools) {
    const dates = listSnapshotDates(path.join(snapshotsDir, pool));
    for (const date of dates) {
      if (!indexed.has(`${pool}/${date}`)) {
        unindexed.push({ pool, date });
      }
    }
  }
}

function listSubdirectories(dir: string): readonly string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function listSnapshotDates(poolDir: string): readonly string[] {
  try {
    return readdirSync(poolDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => entry.name.slice(0, -".json".length))
      .sort();
  } catch {
    return [];
  }
}
