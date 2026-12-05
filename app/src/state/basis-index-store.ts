/**
 * The basis catalogue, read from `data/basis/index.json` in the browser.
 *
 * ## Why a pool address needs a catalogue at all
 *
 * A scan is keyed by **asset id**, because it describes the asset's wrapper market. A
 * reader arrives holding a **pool**, and the position's question is about that pool. The
 * recording step resolved the link through three API hops, so it is the only place that
 * knows it; committing the answer means the browser never has to guess an asset from a
 * display name like `SKHY / USDC`.
 *
 * ## Why a missing catalogue is not an error
 *
 * A fresh clone has no scans, and that is a legitimate state: the panel then says the
 * basis was not recorded rather than failing the page. A catalogue that exists but is
 * malformed *is* an error, because it means a committed file is wrong.
 */
import type { WrapperBasisIndexEntry } from "../../../core/types/wrapper-basis.js";
import { isBasisIndexEntry } from "./basis-index-shape.js";

const INDEX_URL = "/data/basis/index.json";

let cached: Promise<readonly WrapperBasisIndexEntry[]> | null = null;

/** Reads the catalogue once per page load. */
export function loadBasisIndex(): Promise<readonly WrapperBasisIndexEntry[]> {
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
 * near-match would attach another pool's asset to this position, and the spread would
 * then describe a wrapper the reader is not holding.
 */
export async function basisEntryForPool(pool: string): Promise<WrapperBasisIndexEntry | null> {
  const entries = await loadBasisIndex();
  return entries.find((entry) => entry.pool === pool) ?? null;
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearBasisIndexCache(): void {
  cached = null;
}

async function fetchIndex(): Promise<readonly WrapperBasisIndexEntry[]> {
  const response = await fetch(INDEX_URL, { headers: { accept: "application/json" } });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Could not load ${INDEX_URL} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed)) throw new Error(`${INDEX_URL} is not an array.`);

  const bad = parsed.findIndex((entry) => !isBasisIndexEntry(entry));
  if (bad !== -1) throw new Error(`${INDEX_URL} entry ${bad} is not a valid catalogue row.`);

  return parsed as readonly WrapperBasisIndexEntry[];
}
