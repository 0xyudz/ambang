/**
 * The result list: a card per pool, in an order a reader can predict.
 *
 * Split from the page because the list has one job — order and key the rows — and the
 * page has another — own the query. A component that did both would need a test that
 * stubs the query state to say anything about the order.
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
