/**
 * Validating the discovery route's own parameters.
 *
 * ## Why these are not in `validate.ts`
 *
 * `list`, `sort`, `min_reserve_usd` and `min_pool_age_hours` are meaningful only on
 * the discovery route. `validate.ts` holds the checks every route shares, and it
 * was already at its size limit; adding four single-route checks would have pushed
 * it over for the wrong reason — not because the shared logic grew, but because a
 * different route arrived. So the split follows the responsibility rather than the
 * file size.
 *
 * ## Why the sort is checked against the product's offered subset
 *
 * The megafilter documents 23 sorts and the top-pools endpoint only two. A caller
 * that sent a value outside the offered subset would spend a metered call to get a
 * `400` that does not name the parameter. Refusing here gives a sentence listing
 * what is accepted. Which endpoint honours which sort is still the application
 * layer's decision — this only enforces that the value is one the product
 * advertises.
 */
import { checkEnumValue, invalid } from "./validate.js";
import type { Checked } from "./validate.js";

/**
 * Which discovery list to read.
 *
 * Required and refused when unknown for the same reason `checkFeed` is: a caller
 * that asked for `list=top` and received filtered results would read a list it did
 * not ask for as the answer to its question.
 */
export const DISCOVERY_LISTS = ["top", "megafilter"] as const;
export type CheckedDiscoveryList = (typeof DISCOVERY_LISTS)[number];

export function checkDiscoveryList(raw: string | null): Checked<CheckedDiscoveryList> {
  if (raw === null || raw === "") {
    return invalid(400, `A list is required. Supported: ${DISCOVERY_LISTS.join(", ")}.`);
  }
  if (!(DISCOVERY_LISTS as readonly string[]).includes(raw)) {
    return invalid(400, `Unsupported list. Supported: ${DISCOVERY_LISTS.join(", ")}.`);
  }

  return { ok: true, value: raw as CheckedDiscoveryList };
}

/** The sorts this product offers, each one a real provider sort. */
export const DISCOVERY_SORT_VALUES = [
  "h6_trending",
  "h24_volume_usd_desc",
  "h24_tx_count_desc",
  "reserve_in_usd_desc",
  "pool_created_at_desc",
] as const;
export type CheckedDiscoverySort = (typeof DISCOVERY_SORT_VALUES)[number];

export function checkDiscoverySort(raw: string | null): Checked<CheckedDiscoverySort | undefined> {
  return checkEnumValue(raw, DISCOVERY_SORT_VALUES, undefined, "sort");
}

/**
 * A non-negative number, or absent.
 *
 * The megafilter requires its numeric filters to be numbers, not decimal strings,
 * so a value that is not finite is refused here instead of being forwarded as
 * `NaN` — which the endpoint would reject with a `400` naming nothing.
 */
export function checkNonNegative(raw: string | null, name: string): Checked<number | undefined> {
  if (raw === null || raw === "") return { ok: true, value: undefined };

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return invalid(400, `\`${name}\` must be a non-negative number.`);
  }

  return { ok: true, value };
}
