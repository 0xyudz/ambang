/**
 * How much of a day the price spent inside the range.
 *
 * This is the "time in range" measure. It answers one question: of the ground a
 * candle covered, how much of it lay between `lower` and `upper`.
 *
 * ## The approximation, stated plainly
 *
 * A candle gives four prices and one volume — it does not say *when* the price
 * was at each. So this divides the price span `[low, high]` and treats time as
 * uniformly distributed across it. If the price jumped straight through the
 * range in a minute and sat outside for the rest of the day, the formula still
 * reports the fraction of the span that overlaps.
 *
 * That is wrong in both directions and it is the largest approximation in the
 * product. `docs/methodology.md` and the UI must say so next to every
 * time-in-range figure. It is used because it is the only thing a daily candle
 * can support, and because it is computed identically everywhere, which makes
 * two runs comparable.
 *
 * ## Where it is most wrong
 *
 * A candle that spans the entire range (`low < lower` and `high > upper`) reports
 * the fraction of its own span that the range occupies — for a wide candle that
 * is a *small* number, even though the price certainly visited every price in
 * the range during the day. The reverse case is equally misleading: a candle
 * just inside the bounds reports `1` even if the price only touched the edges.
 *
 * Neither error is corrected here, because correcting it would require intraday
 * data the snapshot does not hold. The figure is labelled, not fudged.
 */
import type { Candle } from "../../types/candle.js";
import type { Bounds } from "./bounds.js";

/**
 * Fraction of one candle inside the range, in `[0, 1]`.
 *
 * A degenerate candle (`high === low`) is a single price: it is either inside
 * (`1`) or outside (`0`). The boundary counts as inside, matching how
 * `countExits` decides in/out from the close — two different answers to
 * "was it in range" on the same day would be indefensible.
 */
export function fractionInRange(candle: Candle, bounds: Bounds): number {
  const [, , high, low] = candle;
  assertBounds(bounds);

  if (high === low) return low >= bounds.lower && low <= bounds.upper ? 1 : 0;

  const overlap = Math.max(0, Math.min(high, bounds.upper) - Math.max(low, bounds.lower));
  // `high > low` is guaranteed here, so this cannot divide by zero. The clamp is
  // still applied because floating-point subtraction of nearby prices can
  // produce a ratio a hair above 1, and a fraction above 1 would propagate into
  // a time-in-range percentage above 100%.
  return Math.min(1, overlap / (high - low));
}

/**
 * Mean fraction in range across a series, or `null` for an empty series.
 *
 * `null`, not `0`. An empty series means "no data", and `0` would render as
 * "0% of the time in range" — a confident claim about a window that was never
 * measured. The caller must render `—` with a reason.
 */
export function fractionInRangeSeries(
  candles: readonly Candle[],
  bounds: Bounds,
): number | null {
  if (candles.length === 0) return null;

  let total = 0;
  for (const candle of candles) total += fractionInRange(candle, bounds);
  return total / candles.length;
}

/**
 * Validates the bounds once per series rather than per candle.
 *
 * Exported for `exit-count.ts`, so both modules reject the same bad ranges with
 * the same message instead of drifting apart.
 */
export function assertBounds(bounds: Bounds): void {
  if (!Number.isFinite(bounds.lower) || bounds.lower <= 0) {
    throw new RangeError(
      `fractionInRange: bounds.lower must be a positive finite number, got ${String(bounds.lower)}.`,
    );
  }
  if (!Number.isFinite(bounds.upper) || bounds.upper <= 0) {
    throw new RangeError(
      `fractionInRange: bounds.upper must be a positive finite number, got ${String(bounds.upper)}.`,
    );
  }
  if (bounds.lower > bounds.upper) {
    throw new RangeError(
      `fractionInRange: bounds.lower (${bounds.lower}) is above bounds.upper (${bounds.upper}).`,
    );
  }
}
