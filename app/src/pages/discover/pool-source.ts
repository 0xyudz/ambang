/**
 * Which source a pool's page should read, decided before any component renders.
 *
 * ## Why the decision is a value
 *
 * "Not in the catalogue" is only true once the catalogue has loaded. While it is
 * loading the page must not choose the live path, because the pool may turn out to
 * have a committed snapshot. Keeping the rule here — and testing it directly —
 * means the page cannot accidentally show a live record for a pool it has not
 * finished looking up.
 *
 * ## Why the row lookup is exact
 *
 * A committed snapshot may only answer for the address it was recorded under. A
 * prefix or case-insensitive match would let a live request be served by a nearby
 * pool's file, which is the substitution this product must never make. So the
 * comparison is string equality, and a near miss is a miss.
 */
import type { DiscoverRow } from "./discover-rows.js";
import type { DiscoverState } from "./useDiscover.js";

export type PoolPageSource = "pending" | "live" | "catalogue";

export function poolPageSource(status: DiscoverState["status"], found: boolean): PoolPageSource {
  if (status === "loading" || status === "error") return "pending";
  return found ? "catalogue" : "live";
}

/** The committed row whose pool is exactly this address, or `null`. */
export function exactRow(rows: readonly DiscoverRow[], pool: string): DiscoverRow | null {
  return rows.find((row) => row.entry.pool === pool) ?? null;
}
