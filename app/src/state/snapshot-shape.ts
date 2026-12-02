/**
 * Shape checks for the two files the browser reads.
 *
 * They are separate from the store because the store's promise is "a file that
 * is not a snapshot is rejected, not rendered". A check that only looks at
 * `series.day` does not keep that promise: a truncated file that still has a
 * `day` array would reach `PoolRow` and throw while reading `pool.reserveInUsd`,
 * turning a missing-data case into a blank page.
 *
 * The checks are deliberately shallow. They verify the fields the UI actually
 * reads, so a file is accepted only when rendering it cannot throw. They are not
 * a second `parseSnapshot`: the hash chain and the candle arithmetic belong to
 * the verifier, and duplicating them here would create a second definition of
 * "valid" that could drift from the first.
 *
 * Each field is a `[predicate, description]` pair rather than a chained `&&`,
 * because a chain of ten conditions is one function with complexity ten, and the
 * point of the list is that a missing field is reportable by name.
 */
import type { FeeTierSource, PoolType } from "../../../core/types/pool-meta.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";

const FEE_SOURCES: readonly FeeTierSource[] = ["api", "dex-default", "user"];
const POOL_TYPES: readonly PoolType[] = ["clmm", "cp", "unknown"];

type Check = readonly [boolean, string];

export function isIndexEntry(value: unknown): value is SnapshotIndexEntry {
  if (!isRecord(value)) return false;

  const checks: readonly Check[] = [
    [typeof value.pool === "string", "pool"],
    [typeof value.name === "string", "name"],
    [typeof value.date === "string", "date"],
    [typeof value.candles === "number", "candles"],
    [typeof value.canonicalHash === "string", "canonicalHash"],
    [value.dex === null || typeof value.dex === "string", "dex"],
    [isTimestamp(value.firstTs), "firstTs"],
    [isTimestamp(value.lastTs), "lastTs"],
  ];

  return checks.every(([holds]) => holds);
}

export function isSnapshot(value: unknown): value is Snapshot {
  if (!isRecord(value)) return false;
  if (!isPool(value.pool)) return false;
  if (!isSeries(value.series)) return false;

  return typeof value.fetchedAt === "string" && typeof value.canonicalHash === "string";
}

/** `null` is allowed for `firstTs`/`lastTs` on an empty series; `0` is a real timestamp. */
function isTimestamp(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isPool(value: unknown): boolean {
  if (!isRecord(value)) return false;

  const checks: readonly Check[] = [
    [typeof value.address === "string", "address"],
    [typeof value.name === "string", "name"],
    [value.dex === null || typeof value.dex === "string", "dex"],
    [isPoolType(value.type), "type"],
    // A string on purpose: the engine decides when precision is lost.
    [typeof value.reserveInUsd === "string", "reserveInUsd"],
    [value.poolCreatedAt === null || typeof value.poolCreatedAt === "string", "poolCreatedAt"],
    [isFeeTier(value.feeTier), "feeTier"],
  ];

  return checks.every(([holds]) => holds);
}

function isSeries(value: unknown): boolean {
  if (!isRecord(value)) return false;

  return Array.isArray(value.day) && value.day.every(isCandle);
}

function isPoolType(value: unknown): value is PoolType {
  return typeof value === "string" && (POOL_TYPES as readonly string[]).includes(value);
}

function isFeeTier(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;

  const checks: readonly Check[] = [
    [typeof value.value === "number", "value"],
    [Number.isFinite(value.value), "value"],
    [typeof value.source === "string", "source"],
    [(FEE_SOURCES as readonly string[]).includes(String(value.source)), "source"],
  ];

  return checks.every(([holds]) => holds);
}

/** `[timestamp, open, high, low, close, volumeUsd]`, six finite numbers. */
function isCandle(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 6) return false;

  return value.every((part) => typeof part === "number" && Number.isFinite(part));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
