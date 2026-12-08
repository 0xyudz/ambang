/**
 * Constructing `Observed<T>` values, with the one rule that makes them honest.
 *
 * ## Why `absent()` refuses an empty reason
 *
 * An `Observed` is the product's mechanism for saying "this figure does not
 * exist, and here is why". A reason of `""` turns that into "does not exist",
 * which is exactly the dash-with-no-explanation the product forbids. Throwing at
 * construction rather than rendering means the mistake surfaces in the mapper
 * that made it, where the cause is still visible, instead of on a screen where
 * it looks like a styling choice.
 *
 * ## Why there is no `absentZero()` or similar convenience
 *
 * A zero is a measurement. Offering a helper that produced one for a missing
 * field would make the forbidden substitution a one-line mistake, and the whole
 * point of this type is that the substitution takes deliberate work.
 */
import type { Observed } from "../types/market-data.js";

/** A value that exists. */
export function present<T>(value: T): Observed<T> {
  return { present: true, value };
}

/**
 * A value that does not exist, and why.
 *
 * Throws on a blank reason. See the header: an unexplained dash is the failure
 * mode this type exists to prevent.
 */
export function absent<T>(reason: string): Observed<T> {
  if (reason.trim() === "") {
    throw new RangeError("absent() needs a reason: a dash with no explanation is not honest.");
  }
  return { present: false, reason };
}

/** The value, or `null`. For callers that only need the presence test. */
export function valueOrNull<T>(observed: Observed<T>): T | null {
  return observed.present ? observed.value : null;
}

/**
 * The value, or a thrown error naming the field.
 *
 * For the identity fields a record cannot exist without — a pool address, a
 * network. Using this instead of `valueOrNull` keeps the failure at the mapper
 * rather than letting a half-built record travel.
 */
export function requireValue<T>(observed: Observed<T>, field: string): T {
  if (observed.present) return observed.value;
  throw new Error(`requireValue: ${field} is absent (${observed.reason})`);
}
