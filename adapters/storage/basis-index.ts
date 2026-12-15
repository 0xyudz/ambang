/**
 * The basis catalogue: which asset each recorded pool's wrapper belongs to.
 *
 * ## Why this file exists
 *
 * A scan is keyed by RWA id, because it describes the asset's wrapper market. But a
 * reader arrives holding a **pool**, and the position's question is about that pool.
 * Something has to connect the two, and the only honest source is the recording step,
 * which read the pool's mint from the API and resolved it to a coin id.
 *
 * The alternative — deriving the asset from `snapshot.pool.name` — would parse
 * `SKHY / USDC` and look up the ticker. That is matching on a **display string**, the
 * exact mistake route classification avoids: a name can be edited or reordered, and
 * two different wrappers of one asset can share a ticker. The link is recorded as data.
 *
 * ## Why this is separate from `data/exit/index.json`
 *
 * The two catalogues answer different questions about the same pool and are recorded
 * by different scripts at different times. Merging them would make either script's run
 * rewrite the other's rows, and a pool whose exit scan exists but whose basis scan does
 * not would lose its exit entry.
 */
import path from "node:path";

import type { WrapperBasisIndexEntry } from "../../core/types/wrapper-basis.js";
import { readCatalogue, upsertCatalogueRow } from "./index-catalogue.js";

export function basisIndexPath(dataDir: string): string {
  return path.join(dataDir, "basis", "index.json");
}

/** Reads the catalogue. A missing file is an empty catalogue, not an error. */
export function readBasisIndex(dataDir: string): readonly WrapperBasisIndexEntry[] {
  return readCatalogue<WrapperBasisIndexEntry>(basisIndexPath(dataDir), "readBasisIndex");
}

/**
 * Adds or replaces one pool's entry, sorted by pool address.
 *
 * Sorted so a diff of the file shows one changed line rather than a reshuffle, and so
 * two runs that record the same pools produce byte-identical files.
 */
export function upsertBasisIndex(dataDir: string, entry: WrapperBasisIndexEntry): string {
  return upsertCatalogueRow<WrapperBasisIndexEntry>(basisIndexPath(dataDir), "readBasisIndex", entry);
}
