/**
 * Puts a snapshot on disk, safely.
 *
 * Three guarantees, each of which exists because of a specific way this could
 * go wrong:
 *
 *   1. **Atomic.** The bytes are written to `{path}.tmp` and renamed into place.
 *      A rename within one filesystem is atomic, so a crash leaves either the
 *      old file or the new one — never a half-written JSON that parses to
 *      something plausible but wrong.
 *
 *   2. **Readable diffs.** Two-space indentation and a trailing newline. A
 *      snapshot is meant to be read by a human checking the arithmetic, and a
 *      single-line 40 KB JSON is not.
 *
 *   3. **No silent replacement.** Two different snapshots for the same pool and
 *      day means something upstream is unstable — a clock jumping, a page of
 *      history being rewritten, or a pool address resolving to two venues. That
 *      is worth a loud failure, so overwriting requires `force`.
 *
 * `dataDir` is the **data root** (`data/`), not the snapshots directory: this
 * module owns the layout, so the file that names the paths is the only place
 * the layout is written down.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Snapshot } from "../../core/types/snapshot.js";

/** Base58, the alphabet Solana addresses use. 32..44 characters. */
const POOL_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The `YYYY-MM-DD` a snapshot belongs to, in **UTC**.
 *
 * Derived from `fetchedAt` rather than from the newest candle. The candle date
 * is the API's answer and can lag by a day; the fetch date is a fact this
 * process observed. An offset in `fetchedAt` (`+07:00`) is normalised to UTC
 * first, so two runs either side of midnight agree about which day it is.
 */
export function snapshotDate(fetchedAt: string): string {
  const parsed = new Date(fetchedAt);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError(
      `snapshotDate: ${JSON.stringify(fetchedAt)} is not a parseable ISO8601 timestamp.`,
    );
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * `data/snapshots/{pool}/{date}.json`.
 *
 * The pool address becomes a directory name, so it is validated as base58
 * before it can contain a path separator, `..` or a drive letter. A snapshot
 * written outside `data/` would be invisible to the reader and to the index.
 */
export function snapshotFilePath(dataDir: string, pool: string, date: string): string {
  if (!POOL_PATTERN.test(pool)) {
    throw new RangeError(
      `snapshotFilePath: ${JSON.stringify(pool)} is not a base58 Solana address, ` +
        "so it cannot be used as a directory name.",
    );
  }
  if (!DATE_PATTERN.test(date)) {
    throw new RangeError(
      `snapshotFilePath: ${JSON.stringify(date)} is not a YYYY-MM-DD date.`,
    );
  }
  return path.join(dataDir, "snapshots", pool, `${date}.json`);
}

/**
 * Writes `text` to `filePath` so that the file is never observed half-written.
 *
 * Exported because `snapshot-index.ts` needs the same guarantee for
 * `data/index.json`. Duplicating the tmp-then-rename dance there would give two
 * implementations of one property, and only one of them would keep working.
 */
export function writeFileAtomic(filePath: string, text: string): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  writeFileSync(temporaryPath, text, "utf8");
  renameSync(temporaryPath, filePath);
}

/**
 * Writes one snapshot and returns the path it landed on.
 *
 * Rewriting an identical snapshot is allowed and is a no-op in content: the
 * bytes are the same, so the second run of a cron job does not need `force`.
 * Rewriting a *different* snapshot for the same pool and day throws.
 */
export function writeSnapshot(dataDir: string, snapshot: Snapshot, force = false): string {
  const filePath = snapshotFilePath(
    dataDir,
    snapshot.pool.address,
    snapshotDate(snapshot.fetchedAt),
  );

  refuseDifferentExisting(filePath, snapshot.canonicalHash, force);
  writeFileAtomic(filePath, `${JSON.stringify(snapshot, null, 2)}\n`);
  return filePath;
}

function refuseDifferentExisting(filePath: string, canonicalHash: string, force: boolean): void {
  if (force || !existsSync(filePath)) return;

  const existing = readExistingHash(filePath);
  if (existing === canonicalHash) return;

  throw new Error(
    `writeSnapshot: ${filePath} already holds ${existing}, refusing to overwrite it with ` +
      `${canonicalHash}. Two different snapshots for one pool and day is a data bug. ` +
      "Pass force only if you have checked which one is correct.",
  );
}

function readExistingHash(filePath: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `writeSnapshot: ${filePath} exists but is not valid JSON ` +
        `(${error instanceof Error ? error.message : String(error)}). ` +
        "Refusing to overwrite a file that cannot be compared.",
    );
  }

  const hash = (parsed as { canonicalHash?: unknown } | null)?.canonicalHash;
  if (typeof hash !== "string" || hash === "") {
    throw new Error(
      `writeSnapshot: ${filePath} exists but has no canonicalHash, so it cannot be compared.`,
    );
  }
  return hash;
}
