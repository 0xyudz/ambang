/**
 * Parses and validates the index.json file format.
 */

import type { SnapshotIndexEntry } from "../../core/types/snapshot.js";
import { isNonEmptyString, isRecord } from "../../core/registry/guards.js";

/** Parses `data/index.json` as a list of entries. */
export function parseIndexJson(value: unknown): readonly SnapshotIndexEntry[] {
  if (!Array.isArray(value)) {
    throw new Error(`Index must be an array, not ${typeof value}`);
  }

  return value.map((entry, i) => parseIndexEntry(entry, i));
}

function parseIndexEntry(entry: unknown, index: number): SnapshotIndexEntry {
  if (!isRecord(entry)) throw new Error(`Index entry [${index}] is not an object`);
  if (!validateStrings(entry) || !validateNumbers(entry)) {
    throw new Error(`Index entry [${index}] has invalid shape`);
  }

  return {
    pool: entry.pool as string,
    name: entry.name as string,
    dex: entry.dex as string,
    date: entry.date as string,
    canonicalHash: entry.canonicalHash as string,
    candles: entry.candles as number,
    firstTs: entry.firstTs as number | null,
    lastTs: entry.lastTs as number | null,
  };
}

function validateStrings(entry: Record<string, unknown>): boolean {
  return (
    isNonEmptyString(entry.pool) &&
    isNonEmptyString(entry.name) &&
    isNonEmptyString(entry.dex) &&
    isNonEmptyString(entry.date) &&
    isNonEmptyString(entry.canonicalHash)
  );
}

function validateNumbers(entry: Record<string, unknown>): boolean {
  const validCandles = typeof entry.candles === "number";
  const validFirstTs = entry.firstTs === null || typeof entry.firstTs === "number";
  const validLastTs = entry.lastTs === null || typeof entry.lastTs === "number";
  return validCandles && validFirstTs && validLastTs;
}
