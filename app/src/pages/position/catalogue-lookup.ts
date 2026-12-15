/**
 * Which snapshot a screen means, as data.
 *
 * ## Why this is one module and not three hooks
 *
 * Four screens answer the same question — "which committed file am I looking at?" —
 * and they used to answer it in three separate places: the configurator's hook
 * loaded the newest file for a named pool, the analysis hook loaded the newest file
 * in the catalogue, and the result page's hook loaded an exact pair. Each was
 * correct on its own and the three disagreed at the edges, which is how `#/size`
 * and `#/result` came to show an empty state when reached from the nav while
 * `#/stability` and `#/rolling` showed real numbers from the same click.
 *
 * So the rule is written once, as a value a page can name and a test can call:
 *
 *   - `exact`           — the pair a link names. Never widened, never re-dated.
 *   - `newest`          — the newest file in the catalogue.
 *   - `newest-for-pool` — the newest file for one pool.
 *
 * ## Why `exact` does not consult the index
 *
 * A link that names a pool and a date is evidence: the receipt records both, and
 * running a different file would print a hash for a question nobody asked. Looking
 * the pair up in the index would let a stale index silently re-date the run. The
 * file either exists and loads, or the loader says which path it could not read.
 *
 * ## Why the newest-file tie is broken by address
 *
 * The catalogue can hold several pools snapshotted on the same day — the three
 * committed ones all are. "Newest" then has no single answer by date alone, and a
 * screen that picked whichever row happened to be last would show a different pool
 * after an unrelated re-snapshot. Ascending pool address is arbitrary but stable,
 * and the screen always prints which pool it chose, so the choice is visible rather
 * than implied.
 */
import type { SnapshotIndexEntry } from "../../state/snapshot-store.js";

/** The file a screen reads: one pool, one day. */
export type SnapshotRef = { readonly pool: string; readonly date: string };

export type CatalogueLookup =
  | { readonly kind: "newest" }
  | { readonly kind: "newest-for-pool"; readonly pool: string }
  | { readonly kind: "exact"; readonly pool: string; readonly date: string };

/**
 * What the Size screen means by `#/size?pool=…`.
 *
 * A bare `#/size` is the nav's own href, and the nav cannot know which pool the
 * reader wants. It used to render "Pick a pool first", which made the second step
 * of a five-step nav the one step that did nothing. Falling back to the newest
 * snapshot is the same answer the curve and rolling screens give, and the form
 * prints the pool name and snapshot date in its header, so the choice is visible.
 */
export function lookupForPool(pool: string | null): CatalogueLookup {
  return pool === null ? { kind: "newest" } : { kind: "newest-for-pool", pool };
}

/**
 * What a position link means: the pair it names, or the newest file when it names
 * none.
 *
 * `null` here is not a missing parameter — it is `parsePositionQuery`'s deliberate
 * "this link names no position", which the three analysis screens accept.
 */
export function lookupForRef(ref: SnapshotRef | null): CatalogueLookup {
  return ref === null ? { kind: "newest" } : { kind: "exact", pool: ref.pool, date: ref.date };
}

/**
 * The file a sub-screen means: the exact pair a position names, else that pool's newest file.
 *
 * ## Why this is not `lookupForRef`
 *
 * `lookupForRef(null)` answers `newest` — the newest file in the *whole catalogue*, which is the
 * right answer for `#/result` with no query (there is no pool to narrow to) and the wrong one for
 * `#/intelligence-fees?pool=X`. That link names a pool and no date, which means "this pool, on
 * its newest snapshot" — the rule `newestForPool` applies everywhere else. Falling through to
 * `newest` would read whichever pool happened to be snapshotted most recently, and every figure
 * on the screen would then be about a different pool from the one in the crumb.
 *
 * The three cases are therefore: a position (exact pair), a pool (that pool's newest), and
 * neither (the catalogue's newest).
 */
export function lookupForScreen(
  pool: string | null,
  ref: SnapshotRef | null,
): CatalogueLookup {
  if (ref !== null) return { kind: "exact", pool: ref.pool, date: ref.date };
  if (pool !== null) return { kind: "newest-for-pool", pool };

  return { kind: "newest" };
}

/**
 * A stable string for one lookup, so a hook can depend on the value rather than on
 * object identity.
 *
 * Pages build their lookup inline on every render, and an object in a dependency
 * list would re-run the load on every keystroke elsewhere on the screen.
 */
export function lookupKey(lookup: CatalogueLookup): string {
  if (lookup.kind === "newest") return "newest";
  if (lookup.kind === "newest-for-pool") return `newest-for-pool/${lookup.pool}`;
  return `exact/${lookup.pool}/${lookup.date}`;
}

/**
 * The newest entry in the catalogue, or `null` when it is empty.
 *
 * `date` is `YYYY-MM-DD`, so string comparison is date comparison and no clock or
 * timezone is involved. The address tiebreak is documented above.
 */
export function newestEntry(
  entries: readonly SnapshotIndexEntry[],
): SnapshotIndexEntry | null {
  let best: SnapshotIndexEntry | null = null;

  for (const entry of entries) {
    if (best === null || isNewer(entry, best)) best = entry;
  }

  return best;
}

function isNewer(entry: SnapshotIndexEntry, best: SnapshotIndexEntry): boolean {
  if (entry.date !== best.date) return entry.date > best.date;
  return entry.pool < best.pool;
}

/** The newest entry for one pool, or `null` when that pool has no snapshot. */
export function newestForPool(
  entries: readonly SnapshotIndexEntry[],
  pool: string,
): SnapshotIndexEntry | null {
  return newestEntry(entries.filter((entry) => entry.pool === pool));
}

/**
 * The pair to load, or `null` when the catalogue cannot answer.
 *
 * `null` is a distinct state from an error: an empty catalogue is what a fresh
 * clone has, and the caller decides whether that is an empty state or a refusal.
 */
export function resolveRef(
  entries: readonly SnapshotIndexEntry[],
  lookup: CatalogueLookup,
): SnapshotRef | null {
  if (lookup.kind === "exact") return { pool: lookup.pool, date: lookup.date };

  const entry =
    lookup.kind === "newest" ? newestEntry(entries) : newestForPool(entries, lookup.pool);

  return entry === null ? null : { pool: entry.pool, date: entry.date };
}
