/**
 * The position's share of the pool, as one reading used in two places.
 *
 * ## Why this is extracted rather than computed twice
 *
 * The size field prints the share under its input, and the summary card prints it as a figure.
 * Those are the same number about the same position, and computing it twice would let the two
 * disagree — the field saying 5.6% while the card beside it says 5.5%, for the same typed size.
 * `shareOfPool` is called once here and both callers format its one result.
 *
 * ## Why the share is a lower bound
 *
 * `reserveInUsd` is the pool's whole reserve, including the capital that is idle outside every
 * active range. A concentrated position earns on the capital *in* the range, so the real earning
 * share is higher and the API does not say by how much. The note says so everywhere the figure
 * appears, because a fee estimate built on an understated share must not look exact.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { shareOfPool } from "../../../../core/engine/fees/share-of-pool.js";

/** What the share says, or why it cannot be stated. */
export type ShareReading = {
  /** The share as a percentage, or `null` when it cannot be measured. */
  readonly value: string | null;
  /** Why there is no reading. Required whenever `value` is `null`. */
  readonly absent?: string;
};

/**
 * The share of the pool a position of `sizeUsd` would be.
 *
 * `tvlUsd === 0` is its own sentence rather than the arithmetic's answer of 100%: a pool that
 * reports no reserve has no volume either, so the position would be the whole pool and earn
 * nothing — a fact worth stating plainly rather than as a triumphant `100%`.
 */
export function shareReading(rawSize: string, tvlUsd: number | null): ShareReading {
  if (tvlUsd === null) {
    return { value: null, absent: "The API reported no usable reserve, so the share cannot be stated." };
  }

  const size = Number(rawSize.trim());
  if (rawSize.trim() === "" || !Number.isFinite(size) || size <= 0) {
    return { value: null, absent: "Enter an amount to see what share of the pool it buys." };
  }
  if (tvlUsd === 0) {
    return {
      value: null,
      absent: "This pool reports no reserve, so the position would be the whole pool. No reserve means no volume, so no fee.",
    };
  }

  return { value: formatPct(shareOfPool(size, tvlUsd), 2) };
}
