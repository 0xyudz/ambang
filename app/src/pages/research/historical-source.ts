/**
 * Which source answers a Historical Market Analysis page — and whether the detail read may run.
 *
 * ## Why this is a function rather than two lines in the page
 *
 * The page had the branch and the fetch gate written separately, and they disagreed. The branch
 * tested `if (!pool)`, which is true for both `null` and `undefined`; the gate tested
 * `pool !== null`, which is true for `undefined`. `rows.find(...)` returns **`undefined`** when the
 * committed catalogue does not name the address, so on a live-only pool the page rendered
 * `LiveHistoricalPage` *and* fired the detail read whose result it then discarded — a metered
 * upstream call per page view that no reader ever saw.
 *
 * That defect was invisible to `renderToStaticMarkup` tests, because they never run effects, and
 * invisible to a reading of either line alone, because each line is defensible on its own. It was
 * visible only as a request in a browser. So the decision is now one function with one return
 * value, and the page cannot hold two opinions about the same address.
 *
 * ## Why the three states are named rather than inferred
 *
 * `none` (no address), `committed` (the catalogue describes it) and `live` (it does not) are the
 * three things the page can be. Collapsing `committed` and `live` into "a pool" is what allowed the
 * fetch gate to be wrong: both are "a pool", but only one of them has a detail record to read.
 */
import type { DiscoverRow } from "../discover/discover-rows.js";

export type HistoricalSource =
  | { readonly kind: "none" }
  | { readonly kind: "committed"; readonly row: DiscoverRow }
  | { readonly kind: "live"; readonly poolAddress: string };

/**
 * Decides the page's source from the address and the catalogue rows.
 *
 * `rows.find` is compared against `undefined` explicitly rather than relying on truthiness, so a
 * future `DiscoverRow` that is falsy for some reason cannot silently be treated as absent — and so
 * the "is it there" test reads the same way in every branch below.
 */
export function historicalSourceOf(
  poolAddress: string | null,
  rows: readonly DiscoverRow[],
): HistoricalSource {
  if (poolAddress === null) return { kind: "none" };

  const row = rows.find((candidate) => candidate.entry.pool === poolAddress);
  if (row === undefined) return { kind: "live", poolAddress };

  return { kind: "committed", row };
}

/**
 * Whether the detail read — `/api/market/pool` — is the right request for this source.
 *
 * Only a committed pool has a detail record to slice; a live-only pool is answered by
 * `/api/market/history` inside `LiveHistoricalPage`. This is the single place that decides, so the
 * wasted read cannot come back by editing one branch and not the other.
 */
export function readsDetailRecord(source: HistoricalSource): boolean {
  return source.kind === "committed";
}
