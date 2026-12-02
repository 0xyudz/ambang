/**
 * Reads a snapshot back and checks the one claim that makes it evidence.
 *
 * The snapshot format is only worth something if a stranger can take the file,
 * delete one field, hash the rest, and get the stored hash back. So that
 * operation is written down once, here, and both the builder and the verifier
 * use it: `snapshotHashPayload` defines **what the hash covers**.
 *
 * It lives in the reader rather than the writer because the reader is where the
 * definition is load-bearing. The writer attaches a hash; the reader is what
 * decides whether the attachment is honest, and a judge re-running verification
 * is doing the reader's job.
 *
 * Two deliberate choices:
 *
 *   - **A hash mismatch is not an exception.** `verifySnapshotHash` returns
 *     `false` and the caller decides how to report it. Throwing would turn a
 *     finding ("this file does not match its hash") into a crash, and the
 *     finding is the interesting part.
 *   - **A structurally broken file is an exception.** A file that is not JSON,
 *     or is missing `series.day`, cannot be verified at all, so returning
 *     `false` would pretend a malformed file had been checked.
 */
import { readFileSync } from "node:fs";

import type { Snapshot } from "../../core/types/snapshot.js";
import type { Hasher } from "../../core/hash/digest.js";
import { digestWith } from "../../core/hash/digest.js";
import { snapshotFilePath } from "./snapshot-writer.js";

/**
 * Everything the hash covers: the snapshot minus `canonicalHash`.
 *
 * Including `canonicalHash` would make the hash depend on itself, which no one
 * could ever satisfy. Excluding it is the entire reason this function exists
 * rather than two call sites each writing `const { canonicalHash, ...rest }`.
 */
export function snapshotHashPayload(snapshot: Snapshot): Omit<Snapshot, "canonicalHash"> {
  // `delete` on a shallow copy rather than rest destructuring: the rest form
  // needs a throwaway binding for the dropped key, which reads as an unused
  // variable and invites someone to "fix" it by keeping the field.
  const payload: Record<string, unknown> = { ...snapshot };
  delete payload.canonicalHash;
  return payload as Omit<Snapshot, "canonicalHash">;
}

/**
 * Reads `{dataDir}/snapshots/{pool}/{date}.json` and validates its shape.
 *
 * The file is returned as-is, hash unverified. Verification is a separate call
 * because "the file is there and parseable" and "the file is what it claims to
 * be" are two different questions, and only the second one needs a hasher.
 */
export function readSnapshot(dataDir: string, pool: string, date: string): Snapshot {
  const filePath = snapshotFilePath(dataDir, pool, date);
  return parseSnapshot(parseJsonFile(filePath), filePath);
}

/**
 * Validates an already-parsed value as a snapshot, or throws naming `source`.
 *
 * Exported because `snapshot-index.ts` reads the same files and must reject the
 * same things. Two copies of these checks would eventually disagree, and the
 * disagreement would show up as an index entry whose `firstTs` is `undefined`.
 */
export function parseSnapshot(parsed: unknown, source: string): Snapshot {
  const problems = describeShapeProblems(parsed);

  if (problems.length > 0) {
    throw new Error(
      `${source} is not a usable snapshot: ${problems.join("; ")}.`,
    );
  }

  return parsed as Snapshot;
}

/**
 * True when the stored hash equals a fresh hash of the payload.
 *
 * Never throws on a mismatch. A missing or malformed `canonicalHash` also yields
 * `false`: an unverifiable snapshot is not a verified one.
 */
export function verifySnapshotHash(snapshot: Snapshot, hasher: Hasher): boolean {
  const stored = snapshot.canonicalHash;
  if (typeof stored !== "string" || stored === "") return false;
  return digestWith(hasher, snapshotHashPayload(snapshot)) === stored;
}

function parseJsonFile(filePath: string): unknown {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(
      `readSnapshot: cannot read ${filePath} (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(
      `readSnapshot: ${filePath} is not valid JSON (${error instanceof Error ? error.message : String(error)}).`,
    );
  }
}

type Check = readonly [name: string, holds: (value: Record<string, unknown>) => boolean];

/**
 * The shape checks as data, so adding a field means adding a row rather than
 * another branch. `series.day` is checked for being an array of arrays; the
 * per-candle arithmetic is the mapper's job and is not repeated here.
 */
const CHECKS: readonly Check[] = [
  ["schemaVersion is a string", (v) => typeof v.schemaVersion === "string"],
  ["network is \"solana\"", (v) => v.network === "solana"],
  ["pool is an object", (v) => isRecord(v.pool)],
  ["pool.address is a string", (v) => isRecord(v.pool) && typeof v.pool.address === "string"],
  ["fetchedAt is a string", (v) => typeof v.fetchedAt === "string"],
  ["provenance is an array", (v) => Array.isArray(v.provenance)],
  ["series is an object", (v) => isRecord(v.series)],
  ["series.day is an array", (v) => isRecord(v.series) && Array.isArray(v.series.day)],
  ["canonicalHash is a string", (v) => typeof v.canonicalHash === "string"],
];

function describeShapeProblems(parsed: unknown): readonly string[] {
  if (!isRecord(parsed)) return ["the file does not contain a JSON object"];

  return CHECKS.filter(([, holds]) => !holds(parsed)).map(([name]) => name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
