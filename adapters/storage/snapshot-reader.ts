/**
 * Reads a snapshot back and checks the one claim that makes it evidence.
 *
 * The snapshot format is only worth something if a stranger can take the file,
 * delete one field, hash the rest, and get the stored hash back. That definition
 * — `snapshotHashPayload`, **what the hash covers** — lives in
 * `core/hash/snapshot-payload.ts` and is re-exported here so the reader's own
 * callers did not have to move. It had to leave this file because this file
 * imports `node:fs`, and the browser needs the same definition to verify a
 * fetched snapshot before simulating it.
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
import type { Candle } from "../../core/types/candle.js";
import type { Hasher } from "../../core/hash/digest.js";
import { digestWith } from "../../core/hash/digest.js";
import { snapshotHashPayload } from "../../core/hash/snapshot-payload.js";
import { describeCandleProblems } from "../../core/validation/candles.js";
import { describeResolutionProblems } from "../../core/validation/candle-resolution.js";
import type { SeriesInterval } from "../../core/types/series-interval.js";
import { snapshotFilePath } from "./snapshot-writer.js";

/**
 * The series a snapshot records, in the order findings are reported.
 *
 * A list rather than two `if`s so a third series is added in one place. `snapshot.ts`
 * declares `series.day` as required and `series.hour` as optional, and this iterates
 * whatever is actually present rather than assuming.
 *
 * The second field is the resolution the series claims, which is what the boundary
 * rule checks its rows against. Deriving it here rather than from `detectInterval`
 * keeps this a check: a series that is mislabelled gets refused instead of being
 * quietly relabelled to match its own contents.
 */
const SERIES: readonly { readonly name: string; readonly interval: SeriesInterval }[] = [
  { name: "day", interval: "day" },
  { name: "hour", interval: "hour" },
];

/**
 * Re-exported from `core/` so there is one definition of the payload, not two.
 *
 * The definition is load-bearing for the reader — it is what decides whether a
 * stored hash is honest — which is why it is surfaced here rather than only
 * imported. Nothing about the behaviour changed when it moved.
 */
export { snapshotHashPayload };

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
 *
 * ## Why the candles are checked here and not only by the mapper
 *
 * The mapper validated them when the file was *built*, on a machine that is not this
 * one, possibly months ago. What reaches this function is a file on disk, and a file
 * on disk can be edited — including by someone who also recomputes `canonicalHash`,
 * which `assertSnapshot` cannot distinguish from an honest file. So the arithmetic is
 * re-checked at the point the bytes become evidence.
 *
 * ## Why the daily series is checked against `fetchedAt` but the hourly one is not
 *
 * `closedDaysOnly` drops the day in progress from the daily series because its volume
 * is still accumulating; G1 measured a pool's ratio moving 1.0340 -> 0.3590 when the
 * partial row was kept. A daily file containing that row therefore did not come from
 * the builder. An hourly row, by contrast, is a finished hour whatever day it falls
 * in, so the same rule would throw away up to 24 usable hours.
 */
export function parseSnapshot(parsed: unknown, source: string): Snapshot {
  const problems = describeShapeProblems(parsed);

  if (problems.length > 0) {
    throw new Error(
      `${source} is not a usable snapshot: ${problems.join("; ")}.`,
    );
  }

  const candleProblems = describeSnapshotCandleProblems(parsed as Record<string, unknown>);
  if (candleProblems.length > 0) {
    throw new Error(
      `${source} does not contain usable candles: ${candleProblems.join("; ")}. ` +
        "The file's own hash cannot catch this: a hash proves the file is internally " +
        "consistent, not that its rows are candles.",
    );
  }

  const resolutionProblems = describeSnapshotResolutionProblems(parsed as Record<string, unknown>);
  if (resolutionProblems.length > 0) {
    throw new Error(
      `${source} does not contain a single-resolution series: ${resolutionProblems.join("; ")}. ` +
        "Every span computed from a mixed series is wrong, and the median-gap label " +
        "cannot detect it.",
    );
  }

  return parsed as Snapshot;
}

/**
 * The boundary findings for every series, worded with the series name.
 *
 * Separate from the candle findings because the question is different: "is this row a
 * candle?" and "is this series the resolution it claims to be?" fail for different
 * reasons and send a reader to different places. It runs after the candle checks so a
 * malformed row is reported once, as a malformed row, rather than also as a boundary
 * violation.
 */
function describeSnapshotResolutionProblems(
  snapshot: Record<string, unknown>,
): readonly string[] {
  const series = isRecord(snapshot.series) ? snapshot.series : {};
  const findings: string[] = [];

  for (const { name, interval } of SERIES) {
    const candles = series[name];
    if (!Array.isArray(candles)) continue;

    // The rows already passed `describeCandleProblems`, so each is six finite numbers.
    // The cast narrows `unknown[]` to `Candle[]` on the strength of that check, which
    // runs immediately before this one in `parseSnapshot`.
    for (const finding of describeResolutionProblems(candles as readonly Candle[], interval)) {
      findings.push(`${name} ${finding.problem}`);
    }
  }

  return findings;
}

/**
 * The candle findings for every series in a snapshot, worded with the series name.
 *
 * The series name is prefixed here rather than inside `core/` because `core/` does
 * not know that a snapshot has a `day` series and an `hour` series — that is the
 * storage layer's vocabulary. Keeping it here also means an hourly finding says
 * "hour" in it, which is the word a reader needs to find the offending row.
 */
function describeSnapshotCandleProblems(snapshot: Record<string, unknown>): readonly string[] {
  const series = isRecord(snapshot.series) ? snapshot.series : {};
  const fetchedAt = typeof snapshot.fetchedAt === "string" ? snapshot.fetchedAt : undefined;
  const findings: string[] = [];

  for (const { name } of SERIES) {
    const candles = series[name];
    if (!Array.isArray(candles)) continue;

    // Only the daily series is checked for the day in progress. See `parseSnapshot`.
    const options = name === "day" ? { fetchedAt } : {};
    for (const finding of describeCandleProblems(candles, options)) {
      findings.push(finding.index === -1 ? `${name}: ${finding.problem}` : `${name} ${finding.problem}`);
    }
  }

  return findings;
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
