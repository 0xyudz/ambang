/**
 * The price range a position covers.
 *
 * `widthPct` is a **half-width**: `10` means spot ±10%, so the range is 20% wide
 * in total. The contract names it that way, and the distinction matters at the
 * clamp boundary: the config allows `widthPct` up to 100, which is a range from
 * zero to twice spot — the widest range that still has a positive lower bound.
 *
 * ## Why the arithmetic is written as `spot ± spot * widthPct / 100`
 *
 * The obvious form, `spot * (1 ± widthPct / 100)`, is off by one unit in the last
 * place for **44 of the 99 valid widths** when spot is 100. It yields
 * `upper = 110.00000000000001` at `widthPct = 10` and `lower = 1.0000000000000009`
 * at `widthPct = 99`.
 *
 * That is not cosmetic. These bounds are compared against candle closes with
 * `>=` and `<=` to decide whether a position was in range, so a lower bound of
 * `1.0000000000000009` reports a candle that touched exactly `1` as **outside**.
 * The delta form gives `{ 90, 110 }` and `{ 1, 199 }` exactly, and is also
 * symmetric around spot by construction, which is the property the tests assert.
 */

export type Bounds = { readonly lower: number; readonly upper: number };

/** Widths at or above 100 would put the lower bound at or below zero. */
const MAX_HALF_WIDTH_PCT = 100;

export function computeBounds(spot: number, widthPct: number): Bounds {
  if (!Number.isFinite(spot) || spot <= 0) {
    throw new RangeError(
      `computeBounds: spot must be a positive finite number, got ${String(spot)}.`,
    );
  }

  if (!Number.isFinite(widthPct) || widthPct <= 0) {
    throw new RangeError(
      `computeBounds: widthPct must be a positive finite number, got ${String(widthPct)}.`,
    );
  }

  if (widthPct >= MAX_HALF_WIDTH_PCT) {
    throw new RangeError(
      `computeBounds: widthPct must be below ${MAX_HALF_WIDTH_PCT}, got ${widthPct}. ` +
        "A 100% half-width puts the lower bound at zero, which is not a price.",
    );
  }

  const delta = (spot * widthPct) / 100;
  return { lower: spot - delta, upper: spot + delta };
}
