/**
 * One JSON-array catalogue on disk: read it, replace one row, write it atomically.
 *
 * ## Why this exists
 *
 * `basis-index.ts` and `exit-index.ts` are the same mechanism twice: read a JSON array,
 * drop any row whose `pool` matches, append the new row, sort by `pool`, and write the
 * result through a temp file and a rename. The duplication is small but it is duplicated
 * *behaviour*, not duplicated text — the atomic write in particular is a property that only
 * has to be got wrong once to lose a catalogue.
 *
 * ## What this helper deliberately does not do
 *
 * It does not decide which catalogue it is writing. The caller supplies the path, so the two
 * catalogues stay separate files with separate identities, written by separate scripts at
 * separate times. That separation is the whole point of having two files: a basis run must
 * never rewrite an exit run's rows, and merging the catalogues would make exactly that
 * happen. Sharing the *mechanism* is not the same as merging the *data*, and the tests in
 * `tests/unit/adapters/storage/catalogue-index.test.ts` assert both halves of that.
 *
 * ## Why the serialisation is fixed here
 *
 * Two-space indent and a trailing newline, sorted by `pool`. The format is a contract, not a
 * preference: these files are committed, so a run that reordered rows or dropped the final
 * newline would show up as a spurious diff on every execution. `localeCompare` is used for
 * the sort because it is what the two original implementations used, and changing the
 * comparator would reorder existing committed files.
 */
import { existsSync, readFileSync } from "node:fs";

import { writeFileAtomic } from "./snapshot-writer.js";

/** A catalogue row. Every catalogue keys its rows by a pool address. */
export type CatalogueRow = { readonly pool: string };

/**
 * Reads a catalogue, treating a missing file as an empty catalogue.
 *
 * A missing file is a legitimate state: a fresh clone has no recorded scans, and that should
 * read as "nothing recorded" rather than as a failure. A file that exists but is not a JSON
 * array *is* a failure, and it is thrown rather than swallowed — a catalogue that silently
 * read as empty would make a corrupt file look like an unrecorded pool, and the reader would
 * be told the wrong thing about real data.
 */
export function readCatalogue<T extends CatalogueRow>(
  file: string,
  name: string,
): readonly T[] {
  if (!existsSync(file)) return [];

  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`${name}: ${file} is not an array.`);
  }
  return parsed as readonly T[];
}

/**
 * Adds or replaces one row, sorted by pool address, and returns the file it wrote.
 *
 * Replacing rather than appending is what makes the operation idempotent: running the same
 * recording step twice must leave the file byte-identical, not holding the row twice. The
 * sort exists for the same reason — a stable order means a diff shows the one row that
 * changed instead of a reshuffle.
 */
export function upsertCatalogueRow<T extends CatalogueRow>(
  file: string,
  name: string,
  entry: T,
): string {
  const others = readCatalogue<T>(file, name).filter((row) => row.pool !== entry.pool);
  const next = [...others, entry].sort((left, right) => left.pool.localeCompare(right.pool));

  writeFileAtomic(file, `${JSON.stringify(next, null, 2)}\n`);
  return file;
}
