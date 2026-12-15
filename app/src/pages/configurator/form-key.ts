import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * A remount key, so the form's state cannot survive a change of subject.
 *
 * The form's initial values are derived from the snapshot: the fee is pre-filled
 * from that pool's chain result, and the lookback is capped at that pool's
 * history. React reuses component state when the element type and position match,
 * so navigating from one pool to another kept the previous pool's typed values —
 * measured: PancakeSwap has no fee tier, so its field starts empty, and going from
 * there to Orca (which does have a DEX default) left Orca's field empty too.
 *
 * A key is the smallest honest fix. The alternative, resetting inside the hook on
 * a changed `feeTier` prop, would have to distinguish "the prop changed because
 * the pool changed" from "the prop changed because the user edited the field",
 * and it would still leave the size and width from the old pool in place.
 *
 * It lives in its own module rather than beside the component for two reasons: a
 * `.tsx` file that exports anything other than components cannot be hot-reloaded
 * by React Fast Refresh (measured: `Could not Fast Refresh ("formKey" export is
 * incompatible)` on every edit), and a pure function of two arguments is easier to
 * test when importing it does not also pull in the page.
 */
export function formKey(pool: string, snapshot: Snapshot): string {
  return `${pool}/${snapshot.fetchedAt}`;
}

/**
 * The remount key for a live subject.
 *
 * The same reason as `formKey`, with the identity a live reading actually has: a live record has no
 * snapshot and no `fetchedAt`, so the instant the response was retrieved is what distinguishes two
 * reads of the same pool. A refresh therefore remounts the form, which is right — a new reading is
 * a new set of candles and the lookback default is derived from them.
 *
 * `retrievedAt` is `null` when the response recorded no provenance, and the pool address alone is
 * then the key. That is not a fallback that hides anything: it is the whole identity such a record
 * has.
 */
export function liveFormKey(pool: string, retrievedAt: string | null): string {
  return `live/${pool}/${retrievedAt ?? "unrecorded"}`;
}
