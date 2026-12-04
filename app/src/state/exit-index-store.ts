/**
 * The exit-scan catalogue, read from `data/exit/index.json` in the browser.
 *
 * ## Why a pool address needs a catalogue at all
 *
 * A scan is keyed by **token mint**, because it describes the token's market. A
 * reader arrives holding a **pool**, and the position's question is about that pool.
 * The recording step read the pool's `relationships` from the API, so it is the only
 * place that knows the link; committing it means the browser never has to guess it
 * from a display name like `SKHY / USDC`.
 *
 * ## Why a missing catalogue is not an error
 *
 * A fresh clone has no scans, and that is a legitimate state: the panel then says the
 * exit route was not recorded rather than failing the page. A catalogue that exists
 * but is malformed *is* an error, because it means a committed file is wrong.
 */
import type { ExitScanIndexEntry } from "../../../core/types/exit-dependency.js";
import { isExitIndexEntry } from "./exit-index-shape.js";

const INDEX_URL = "/data/exit/index.json";

let cached: Promise<readonly ExitScanIndexEntry[]> | null = null;

/** Reads the catalogue once per page load. */
export function loadExitIndex(): Promise<readonly ExitScanIndexEntry[]> {
  cached ??= fetchIndex().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}

/**
 * The catalogue row for one pool, or `null` when the pool was never scanned.
 *
 * Matched on the pool address exactly. There is deliberately no fuzzy fallback: a
 * near-match would attach another pool's market to this position, and the share
 * would then describe a venue the reader is not in.
 */
export async function exitEntryForPool(pool: string): Promise<ExitScanIndexEntry | null> {
  const entries = await loadExitIndex();
  return entries.find((entry) => entry.pool === pool) ?? null;
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearExitIndexCache(): void {
  cached = null;
}

async function fetchIndex(): Promise<readonly ExitScanIndexEntry[]> {
  const response = await fetch(INDEX_URL, { headers: { accept: "application/json" } });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Could not load ${INDEX_URL} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed)) throw new Error(`${INDEX_URL} is not an array.`);

  const bad = parsed.findIndex((entry) => !isExitIndexEntry(entry));
  if (bad !== -1) throw new Error(`${INDEX_URL} entry ${bad} is not a valid catalogue row.`);

  return parsed as readonly ExitScanIndexEntry[];
}
