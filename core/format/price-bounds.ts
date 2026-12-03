/**
 * Two guards the formatters share: a range must be a range, and a price must be a
 * price.
 *
 * ## Why these are shared rather than copied
 *
 * Four modules in `core/format/` quote a bound or a price inside a sentence the
 * user reads: the IL line prints the entry price, the time-in-range line prints
 * both bounds, the threshold line prints a sum, and the range line prints the
 * bound as a percentage of the entry. Each of them needs the same two questions
 * answered — is this a real price, and is this ordered pair a real range — and a
 * copy per module is how `against $110.00–$90.00` gets printed by the one module
 * that forgot to check.
 *
 * ## Why these throw instead of degrading
 *
 * A formatter that rendered `—` for an unusable bound would be hiding a bug in
 * the arithmetic that produced it. These are not data states; they are states the
 * engine cannot produce. So they throw, and the page's error boundary shows the
 * message rather than a sentence that quietly means nothing.
 */
import type { Bounds } from "../engine/range/bounds.js";

/**
 * The lower bound must be a positive price and the upper must exceed it.
 *
 * `against $110.00–$90.00` reads as a range and is not one, and a lower bound of
 * zero is not a price at all — it is the division that a 100% half-width would
 * produce, which `computeBounds` already refuses.
 */
export function assertBounds(bounds: Bounds): void {
  const { lower, upper } = bounds;
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || lower <= 0 || upper <= lower) {
    throw new RangeError(
      `format: bounds must be finite, positive and ordered, got [${lower}, ${upper}]. ` +
        "A range that is not a range cannot be quoted as the thing a number was measured against.",
    );
  }
}

/**
 * A price of zero or below is not a price, and every line that prints one would
 * print it as though it were.
 *
 * `what` names the price in the message — `entry price`, `spot price` — because
 * the two can be wrong independently and a message that only said "price" would
 * leave the reader guessing which one to look at.
 */
export function assertPrice(price: number, what: string): void {
  if (!Number.isFinite(price) || price <= 0) {
    throw new RangeError(
      `format: ${what} must be a positive finite number, got ${String(price)}. ` +
        "A figure without the price it was measured from cannot be checked.",
    );
  }
}
