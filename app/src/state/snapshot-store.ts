/**
 * The browser's only data source: the committed JSON under `data/`.
 *
 * A plain module with a subscription, not a state library. The state is small
 * enough that a dependency would add a second way to reason about it, and the
 * product's trust argument depends on the browser reading files a judge can
 * also read.
 *
 * `data/index.json` is the catalogue. A 404 means "no snapshots yet", which is a
 * legitimate empty state for a fresh clone, not an error. Every other failure is
 * an error with a reason, because a picker that silently shows nothing is worse
 * than one that says why it cannot show anything.
 */
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";
import { isIndexEntry, isSnapshot } from "./snapshot-shape.js";

export type { SnapshotIndexEntry } from "../../../core/types/snapshot.js";

export type SnapshotStoreState = {
  readonly status: "idle" | "loading" | "ready" | "empty" | "error";
  readonly entries: readonly SnapshotIndexEntry[];
  readonly error: string | null;
};

const INDEX_URL = "/data/index.json";
const snapshotCache = new Map<string, Promise<Snapshot>>();
const listeners = new Set<() => void>();

let state: SnapshotStoreState = { status: "idle", entries: [], error: null };
let indexPromise: Promise<readonly SnapshotIndexEntry[]> | null = null;

export function getState(): SnapshotStoreState {
  return state;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadIndex(): Promise<readonly SnapshotIndexEntry[]> {
  if (indexPromise !== null) return indexPromise;

  setState({ status: "loading", entries: [], error: null });
  indexPromise = fetchIndex()
    .then((entries) => {
      setState({
        status: entries.length === 0 ? "empty" : "ready",
        entries,
        error: null,
      });
      return entries;
    })
    .catch((error: unknown) => {
      indexPromise = null;
      setState({ status: "error", entries: [], error: describeError(error) });
      throw error;
    });

  return indexPromise;
}

export function loadSnapshot(pool: string, date: string): Promise<Snapshot> {
  const key = `${pool}/${date}`;
  const cached = snapshotCache.get(key);
  if (cached !== undefined) return cached;

  const promise = fetchSnapshot(pool, date).catch((error: unknown) => {
    snapshotCache.delete(key);
    throw error;
  });
  snapshotCache.set(key, promise);
  return promise;
}

function setState(next: SnapshotStoreState): void {
  state = next;
  for (const listener of listeners) listener();
}

async function fetchIndex(): Promise<readonly SnapshotIndexEntry[]> {
  const response = await fetch(INDEX_URL, { headers: { accept: "application/json" } });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Could not load ${INDEX_URL} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed)) throw new Error(`${INDEX_URL} is not an array.`);

  return parsed.map((row: unknown, index: number) => {
    if (!isIndexEntry(row)) throw new Error(`${INDEX_URL} entry #${index} is not valid.`);
    return row;
  });
}

async function fetchSnapshot(pool: string, date: string): Promise<Snapshot> {
  const url = `/data/snapshots/${pool}/${date}.json`;
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`Snapshot ${pool}/${date} is not available (HTTP ${response.status}).`);
  }

  const parsed: unknown = await response.json();
  if (!isSnapshot(parsed)) {
    throw new Error(`Snapshot ${pool}/${date} is not a complete Ambang snapshot.`);
  }
  return parsed;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
