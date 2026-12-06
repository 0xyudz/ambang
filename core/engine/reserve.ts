/**
 * A pool's reserve, parsed honestly.
 *
 * ## Why this is not a number-or-zero
 *
 * `reserve_in_usd` arrives as a decimal **string**, and the API returns `null` for
 * some pools. `parseReserve` used to fold every failure — missing, unparseable,
 * negative, infinite — into `0`. That looked safe and was not:
 *
 * ```
 * reserve "null"  -> 0
 * reserve ""      -> 0
 * reserve "abc"   -> 0
 * ```
 *
 * A zero then flows into `shareOfPool`, which returns exactly `1` for an empty pool
 * on the correct reasoning that the position would be the whole pool. So a pool
 * whose reserve could not be *read* was priced as a pool whose reserve was
 * *measured at zero*, and the fee figure came out at its maximum. That is the
 * loudest possible version of a missing number being presented as a good one.
 *
 * ## What replaces it
 *
 * Two distinct outcomes, because they are two distinct facts:
 *
 *   - `{ kind: "measured", usd: 0 }` — the API said zero. A real, checkable claim.
 *   - `{ kind: "unavailable", reason }` — no usable number exists, and the reason
 *     names why so the screen can print it.
 *
 * `readReserve` returns the second for `null`, `""`, non-numeric text, negatives
 * and infinities. Nothing is guessed and nothing is silently zeroed.
 */

/** Why a reserve string could not be read as a USD amount. */
export type ReserveUnavailable =
  /** The field was absent, `null`, or an empty string. */
  | "missing"
  /** The field was present but is not a finite number. */
  | "unparseable"
  /** The field parsed to a negative number, which is not an amount. */
  | "negative";

export type ReserveReading =
  | { readonly kind: "measured"; readonly usd: number }
  | { readonly kind: "unavailable"; readonly reason: ReserveUnavailable };

/**
 * Reads `reserve_in_usd`.
 *
 * Whitespace is tolerated because the value is a string and a padded number is
 * still that number. Everything else that is not a finite non-negative decimal is
 * refused by name.
 */
export function readReserve(raw: string | null | undefined): ReserveReading {
  if (raw === null || raw === undefined) return { kind: "unavailable", reason: "missing" };
  if (raw.trim() === "") return { kind: "unavailable", reason: "missing" };

  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return { kind: "unavailable", reason: "unparseable" };
  if (parsed < 0) return { kind: "unavailable", reason: "negative" };

  return { kind: "measured", usd: parsed };
}

/**
 * The reserve as a number, or a thrown error that names the reserve.
 *
 * This is the function the engine calls. It throws rather than returning `0`
 * because a simulation whose fee denominator is unknown cannot be computed, and
 * the message has to point at the reserve — the earlier failure surfaced from
 * `estimateSlippage` as "reserveInUsd must be in range", which sent a reader
 * looking at the slippage code for a problem that was never there.
 */
export function requireReserve(raw: string | null | undefined, poolAddress: string): number {
  const reading = readReserve(raw);
  if (reading.kind === "measured") return reading.usd;

  throw new RangeError(
    `simulate: pool ${poolAddress} has no usable reserve_in_usd (${reading.reason}). ` +
      "The fee share is size / (tvl + size), so a missing reserve would have to be " +
      "treated as a zero-TVL pool and would report the position as owning the entire " +
      "pool. Re-record the snapshot, or pick a pool whose reserve the API publishes.",
  );
}

/** A sentence for the screen, so the panel can explain the absence. */
export const RESERVE_CLAIM: Readonly<Record<ReserveUnavailable, string>> = {
  missing: "This snapshot records no reserve for the pool, so the position's share of it is unknown.",
  unparseable:
    "This snapshot's reserve is not a number the API can be read as, so the position's share of the pool is unknown.",
  negative: "This snapshot's reserve is negative, which is not an amount, so the share is unknown.",
};
