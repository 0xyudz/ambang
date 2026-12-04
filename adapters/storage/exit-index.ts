/**
 * The exit-scan catalogue: which token each recorded pool depends on.
 *
 * ## Why this file exists
 *
 * A scan is keyed by token mint, because it describes the token's market. But a
 * reader arrives holding a **pool**, and the position's question is about that pool.
 * Something has to connect the two, and the only honest source is the recording step,
 * which read the pool's `relationships` from the API.
 *
 * The alternative — deriving the token from `snapshot.pool.name` — would parse
 * `SKHY / USDC` and pick the non-stable half. That is matching on a **display string**,
 * which is the exact mistake route classification avoids: a name can be edited,
 * reordered, or contain a token whose symbol happens to look stable. The link is
 * recorded as data instead.
 *
 * ## Why `index.json` and not a field on the snapshot
 *
 * Adding a field to `Snapshot` would change `snapshotHashPayload`, and therefore every
 * committed `canonicalHash`, every fixture, and the memo already stamped on mainnet.
 * A separate file keeps the snapshots byte-identical.
 */
import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import path from "node:path";

import type { ExitScanIndexEntry } from "../../core/types/exit-dependency.js";

export function exitIndexPath(dataDir: string): string {
  return path.join(dataDir, "exit", "index.json");
}

/** Reads the catalogue. A missing file is an empty catalogue, not an error. */
export function readExitIndex(dataDir: string): readonly ExitScanIndexEntry[] {
  const file = exitIndexPath(dataDir);
  if (!existsSync(file)) return [];

  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`readExitIndex: ${file} is not an array.`);
  }
  return parsed as readonly ExitScanIndexEntry[];
}

/**
 * Adds or replaces one pool's entry, sorted by pool address.
 *
 * Sorted so a diff of the file shows one changed line rather than a reshuffle, and so
 * two runs that record the same pools produce byte-identical files.
 */
export function upsertExitIndex(dataDir: string, entry: ExitScanIndexEntry): string {
  const file = exitIndexPath(dataDir);
  const others = readExitIndex(dataDir).filter((row) => row.pool !== entry.pool);
  const next = [...others, entry].sort((left, right) => left.pool.localeCompare(right.pool));

  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  renameSync(temporary, file);
  return file;
}
