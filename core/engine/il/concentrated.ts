/**
 * Impermanent loss for a concentrated-liquidity position.
 *
 * ## The one convention that must not be inverted
 *
 * `x` is the **base** token, `y` is the **quote** token, and every `price` is
 * **quote per base**. So `price = 100` means one base token costs 100 quote
 * tokens. A range `[lower, upper]` is expressed in the same unit.
 *
 * Getting this backwards is the most common bug in this formula and it is
 * invisible at `priceNow === priceEntry`, because both conventions agree there.
 * It only shows up as a wrong magnitude once the price moves, which is exactly
 * when the number is being used to decide something.
 *
 * ## The math
 *
 * A CLMM position between `lower` and `upper` holds, at price `p`:
 *
 *     p < lower :  x = L * (1/√lower − 1/√upper)   y = 0
 *     p > upper :  x = 0                            y = L * (√upper − √lower)
 *     otherwise :  x = L * (1/√p − 1/√upper)        y = L * (√p − √lower)
 *
 * `L` is calibrated so the position is worth `sizeUsd` at the entry price. The
 * value at any price is `x * p + y`, and IL compares that against holding the
 * **entry composition** unmodified.
 *
 * ## Why the boundary cases are exact, not approximated
 *
 * Outside the range the position is entirely one token, so its value tracks that
 * token exactly. The loss there is largest and is the number the user most needs
 * to trust, so it is computed by the same closed form rather than by a special
 * case that could drift.
 */

export type RangePosition = {
  readonly lower: number;
  readonly upper: number;
  readonly sizeUsd: number;
};

/** Token amounts at a given price. `x` is base, `y` is quote. */
type Amounts = { readonly x: number; readonly y: number };

/**
 * Value of the position at `priceNow`, in USD.
 *
 * Throws when the range is unusable or the entry price sits outside it. An entry
 * price outside the range describes a position nobody could have opened, so
 * returning a number for it would be inventing a fact.
 */
export function positionValueAt(
  range: RangePosition,
  priceEntry: number,
  priceNow: number,
): number {
  assertRange(range, priceEntry);
  assertPositive(priceNow, "priceNow");

  const liquidity = calibrateLiquidity(range, priceEntry);
  const amounts = amountsAt(range, liquidity, priceNow);
  return amounts.x * priceNow + amounts.y;
}

/**
 * IL as a negative fraction, or `0` at the entry price.
 *
 * `V_hold` is the entry composition valued at `priceNow`: the same tokens the
 * position held at entry, simply held. Comparing against it isolates the effect
 * of the curve, which is what "impermanent loss" means.
 */
export function concentratedIl(
  range: RangePosition,
  priceEntry: number,
  priceNow: number,
): number {
  assertRange(range, priceEntry);
  assertPositive(priceNow, "priceNow");

  // Exact zero at entry, by construction. Floating-point round-tripping through
  // sqrt would otherwise leave a residue like -2e-17 that renders as "-0,00%".
  if (priceNow === priceEntry) return 0;

  const valueNow = positionValueAt(range, priceEntry, priceNow);
  const valueHold = valueHeldAt(range, priceEntry, priceNow);
  return valueNow / valueHold - 1;
}

/** The entry composition, valued at `priceNow` instead of `priceEntry`. */
export function holdValueAt(range: RangePosition, priceEntry: number, priceNow: number): number {
  assertRange(range, priceEntry);
  assertPositive(priceNow, "priceNow");
  return valueHeldAt(range, priceEntry, priceNow);
}

/** The entry composition, valued at `priceNow` instead of `priceEntry`. */
function valueHeldAt(range: RangePosition, priceEntry: number, priceNow: number): number {
  const liquidity = calibrateLiquidity(range, priceEntry);
  const entry = amountsAt(range, liquidity, priceEntry);
  return entry.x * priceNow + entry.y;
}

/**
 * `L` such that `V(priceEntry) = sizeUsd`.
 *
 * At the entry price the position is worth
 * `L * (2√entry − entry/√upper − √lower)`, so `L` is `sizeUsd` divided by that.
 * Solving it here rather than searching for it keeps the function exact and
 * cheap, and makes the "wide range converges to constant product" test a real
 * check of the algebra rather than of a numerical optimiser.
 */
function calibrateLiquidity(range: RangePosition, priceEntry: number): number {
  const rootEntry = Math.sqrt(priceEntry);
  const denominator = 2 * rootEntry - priceEntry / Math.sqrt(range.upper) - Math.sqrt(range.lower);

  // A non-positive denominator means the range cannot hold `sizeUsd` at this
  // entry price — it happens when the entry price is outside the range, which
  // `assertRange` already rejects. Guarded anyway so a future caller that skips
  // validation cannot receive `Infinity`.
  if (!Number.isFinite(denominator) || denominator <= 0) {
    throw new RangeError(
      `concentratedIl: cannot calibrate liquidity for range [${range.lower}, ${range.upper}] ` +
        `at entry ${priceEntry}; the position would have no value.`,
    );
  }

  return range.sizeUsd / denominator;
}

function amountsAt(range: RangePosition, liquidity: number, price: number): Amounts {
  const rootLower = Math.sqrt(range.lower);
  const rootUpper = Math.sqrt(range.upper);

  if (price < range.lower) {
    return { x: liquidity * (1 / rootLower - 1 / rootUpper), y: 0 };
  }
  if (price > range.upper) {
    return { x: 0, y: liquidity * (rootUpper - rootLower) };
  }

  const rootPrice = Math.sqrt(price);
  return {
    x: liquidity * (1 / rootPrice - 1 / rootUpper),
    y: liquidity * (rootPrice - rootLower),
  };
}

function assertRange(range: RangePosition, priceEntry: number): void {
  assertPositive(range.lower, "range.lower");
  assertPositive(range.upper, "range.upper");
  assertPositive(range.sizeUsd, "range.sizeUsd");

  if (range.lower >= range.upper) {
    throw new RangeError(
      `concentratedIl: range.lower (${range.lower}) must be below range.upper (${range.upper}).`,
    );
  }

  if (priceEntry < range.lower || priceEntry > range.upper) {
    throw new RangeError(
      `concentratedIl: entry price ${priceEntry} is outside the range ` +
        `[${range.lower}, ${range.upper}]. No position can be opened there.`,
    );
  }
}

function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      `concentratedIl: ${name} must be a positive finite number, got ${String(value)}.`,
    );
  }
}
