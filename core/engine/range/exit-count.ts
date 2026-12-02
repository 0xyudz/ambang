/**
 * Counts how many times a position left its range.
 *
 * The unit of the count is a **rebalance decision**, not a day. A position that
 * leaves once and stays out for 30 days exits once: it needs one decision, one
 * pair of transactions, one set of costs. Counting 30 would multiply the cost of
 * a single exit by the length of the stay and make every wide range look
 * catastrophic.
 *
 * ## In/out is decided by the close, not by the fraction
 *
 * `fractionInRange` measures how much of a day was inside; this counts whether
 * the day *ended* inside. Those are different questions and mixing them would
 * make the count depend on the approximation in the fraction. A candle that
 * touched the range for an hour but closed outside is an exit, because the
 * position is out at the end of the day and that is when someone acts.
 *
 * The boundary counts as inside, the same rule `fractionInRange` uses for a
 * degenerate candle.
 *
 * ## Why the first candle must be inside
 *
 * The simulation assumes a position was opened inside its range at entry — the
 * user chose the range around the entry price. A series whose first close is
 * already outside describes a position that never existed, so it throws instead
 * of reporting a count. Silently returning `0` would hide a caller that built
 * the bounds from the wrong price.
 */
import type { Candle } from "../../types/candle.js";
import type { Bounds } from "./bounds.js";
import { assertBounds } from "./fraction-in-range.js";

export function countExits(candles: readonly Candle[], bounds: Bounds): number {
  assertBounds(bounds);
  if (candles.length === 0) return 0;

  const firstClose = closeOf(candles[0]!);
  if (!isInside(firstClose, bounds)) {
    throw new RangeError(
      `countExits: the first candle closed at ${firstClose}, outside the range ` +
        `[${bounds.lower}, ${bounds.upper}]. A position is opened inside its range; ` +
        "a series that starts outside means the bounds were built from the wrong price.",
    );
  }

  let exits = 0;
  let wasInside = true;

  for (const candle of candles) {
    const inside = isInside(closeOf(candle), bounds);
    if (wasInside && !inside) exits += 1;
    wasInside = inside;
  }

  return exits;
}

function closeOf(candle: Candle): number {
  return candle[4];
}

function isInside(price: number, bounds: Bounds): boolean {
  return price >= bounds.lower && price <= bounds.upper;
}
