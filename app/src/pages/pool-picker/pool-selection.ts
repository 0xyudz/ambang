/**
 * The picker's two selection rules, as pure functions.
 *
 * They live outside the hook and the component because both are claims the user
 * can check against the index: "one row per pool, latest date wins" and "search
 * matches the address, the name, or the DEX". A rule buried in a component can
 * only be tested by rendering it, and a rule that is hard to test is a rule that
 * quietly stops being true.
 */
import type { SnapshotIndexEntry } from "../../state/snapshot-store.js";

/**
 * Collapses the index to one entry per pool: the latest `date`.
 *
 * The index can hold several days for one pool, and the picker offers one row
 * per pool. `date` is `YYYY-MM-DD`, so string comparison is date comparison and
 * no clock or timezone is involved.
 *
 * Ties are impossible: the index has one file per pool per day, and
 * `buildIndex` refuses duplicates.
 */
export function latestByPool(
  entries: readonly SnapshotIndexEntry[],
): readonly SnapshotIndexEntry[] {
  const latest = new Map<string, SnapshotIndexEntry>();
  for (const entry of entries) {
    const current = latest.get(entry.pool);
    if (current === undefined || entry.date > current.date) latest.set(entry.pool, entry);
  }
  return [...latest.values()].sort(compareEntries);
}

/**
 * Case-insensitive substring search over the three fields the user can see.
 *
 * A blank query returns every entry rather than none: the input starts empty and
 * an empty catalogue would look like a failure.
 */
export function filterEntries(
  entries: readonly SnapshotIndexEntry[],
  query: string,
): readonly SnapshotIndexEntry[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return entries;

  return entries.filter((entry) =>
    [entry.pool, entry.name, entry.dex ?? ""].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  );
}

function compareEntries(left: SnapshotIndexEntry, right: SnapshotIndexEntry): number {
  const byName = left.name.localeCompare(right.name, "id");
  if (byName !== 0) return byName;
  return left.pool.localeCompare(right.pool);
}
