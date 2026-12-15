/**
 * The result list: a card per pool, in an order a reader can predict.
 *
 * Split from the page because the list has one job — order and key the rows — and the
 * page has another — own the query. A component that did both would need a test that
 * stubs the query state to say anything about the order.
 *
 * ## Why this module is still here although Discover no longer renders it
 *
 * Discover used to open on a browsable list of the pools with a committed snapshot, and
 * that list was this component. Discover now leads with live CoinGecko data, so the
 * browse surface is gone and `DiscoverList` has no production caller at the moment.
 *
 * It is kept deliberately rather than deleted, for two reasons. `sortRows` and `tvlOf`
 * below are the ordering rules — "largest TVL first, a pool with no snapshot last, ties
 * broken by address so the order is total" — and they are covered by six tests that
 * would go with the file. And the browse surface is a presentation decision that has now
 * changed once; the rules it depends on are not what was wrong with it. Deleting a
 * tested rule because the screen that called it is temporarily gone is how a product
 * loses the knowledge of why the rule existed.
 *
 * The honest statement of the current state: unreferenced from `app/`, still typechecked,
 * still tested.
 */
import { PoolCard } from "./PoolCard.js";
import type { DiscoverRow } from "./discover-rows.js";

export function DiscoverList({ rows }: { readonly rows: readonly DiscoverRow[] }) {
  return (
    <ul className="pool-list">
      {rows.map((row) => (
        <li key={row.entry.pool}>
          <PoolCard row={row} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Cards in a stable, meaningful order: TVL descending, then address ascending.
 *
 * TVL is the figure a reader is most likely scanning by. The address tiebreak makes the
 * order total, which matters here: two pools whose snapshot has not loaded have no TVL
 * at all, and without a tiebreak they would swap places between renders for no reason a
 * reader could see.
 */
export function sortRows(rows: readonly DiscoverRow[]): readonly DiscoverRow[] {
  return rows
    .slice()
    .sort((left, right) => tvlOf(right) - tvlOf(left) || left.entry.pool.localeCompare(right.entry.pool));
}

/** TVL as a sortable number, or `-1` when it is not available. */
export function tvlOf(row: DiscoverRow): number {
  const raw = row.snapshot?.pool.reserveInUsd;
  if (raw === undefined) return -1;
  const value = Number(raw);
  return Number.isFinite(value) ? value : -1;
}
