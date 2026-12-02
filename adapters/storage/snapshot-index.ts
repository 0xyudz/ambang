/**
 * Maintains `data/index.json`, the list of snapshots the UI is allowed to offer.
 *
 * The browser cannot read a directory. Without an index, the app would either
 * need a server endpoint or would have to guess which pool/date pairs exist, and
 * guessing produces links to files that are not there. So the index is the
 * product's catalogue, and it has to be rebuilt from the files on disk rather
 * than appended to in memory — an append-only list would keep offering snapshots
 * that were deleted or replaced.
 *
 * Rebuilding from disk also means the index is self-healing: delete a snapshot
 * file, rerun, and the entry disappears. Nothing else has to be kept in sync.
 *
 * Entries are sorted by pool then date. The order is part of the contract, not a
 * convenience: two runs must produce byte-identical files, or every run would
 * show up as a diff.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Snapshot, SnapshotIndexEntry } from "../../core/types/snapshot.js";
import { parseSnapshot } from "./snapshot-reader.js";
import { writeFileAtomic } from "./snapshot-writer.js";

/** Where the index lives, relative to the data root. */
export function indexPath(dataDir: string): string {
  return path.join(dataDir, "index.json");
}

/**
 * Derives one index row from a snapshot.
 *
 * `firstTs`/`lastTs` are taken from the series rather than from the fetch time,
 * because they answer "how far back does this data go", which is the question
 * the UI asks. They are `null` for an empty series: `0` would render as
 * 1970-01-01 and look like a real, very old candle.
 */
export function toIndexEntry(snapshot: Snapshot, date: string): SnapshotIndexEntry {
  const candles = snapshot.series.day;
  return {
    pool: snapshot.pool.address,
    name: snapshot.pool.name,
    dex: snapshot.pool.dex,
    date,
    canonicalHash: snapshot.canonicalHash,
    candles: candles.length,
    firstTs: candles[0]?.[0] ?? null,
    lastTs: candles[candles.length - 1]?.[0] ?? null,
  };
}

/**
 * Reads every snapshot under `{dataDir}/snapshots/` and writes the index.
 *
 * Returns the entries written, so a caller can report a count without re-reading
 * the file it just wrote.
 *
 * A pool directory that contains no `.json` files is skipped rather than
 * recorded as an empty entry. A file that cannot be parsed is **not** skipped
 * silently: it throws, naming the path. An index that quietly drops a corrupt
 * snapshot would make the corruption invisible at exactly the moment someone
 * needs to see it.
 */
export function rebuildIndex(dataDir: string): readonly SnapshotIndexEntry[] {
  const entries = readAllSnapshots(dataDir)
    .map(({ snapshot, date }) => toIndexEntry(snapshot, date))
    .sort(compareEntries);

  writeFileAtomic(indexPath(dataDir), `${JSON.stringify(entries, null, 2)}\n`);
  return entries;
}

function compareEntries(left: SnapshotIndexEntry, right: SnapshotIndexEntry): number {
  if (left.pool !== right.pool) return left.pool < right.pool ? -1 : 1;
  if (left.date === right.date) return 0;
  return left.date < right.date ? -1 : 1;
}

type FoundSnapshot = { readonly snapshot: Snapshot; readonly date: string };

function readAllSnapshots(dataDir: string): readonly FoundSnapshot[] {
  const snapshotsDir = path.join(dataDir, "snapshots");
  const found: FoundSnapshot[] = [];

  for (const pool of listSubdirectories(snapshotsDir)) {
    for (const date of listSnapshotDates(path.join(snapshotsDir, pool))) {
      const filePath = path.join(snapshotsDir, pool, `${date}.json`);
      found.push({ snapshot: readIndexSource(filePath), date });
    }
  }

  return found;
}

function listSubdirectories(dir: string): readonly string[] {
  return listEntries(dir)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function listSnapshotDates(poolDir: string): readonly string[] {
  return listEntries(poolDir)
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name.slice(0, -".json".length))
    .sort();
}

function listEntries(dir: string): readonly { name: string; isDirectory(): boolean; isFile(): boolean }[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    // No snapshots yet is a legitimate state: a fresh clone has an empty
    // `data/snapshots/`, and that should produce an empty index, not a crash.
    return [];
  }
}

function readIndexSource(filePath: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `rebuildIndex: ${filePath} cannot be read as a snapshot ` +
        `(${error instanceof Error ? error.message : String(error)}). ` +
        "Fix or delete it; an index that skips it would hide the problem.",
    );
  }

  return parseSnapshot(parsed, filePath);
}
