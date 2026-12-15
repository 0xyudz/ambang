/**
 * Impermanent loss for a constant-product pool (`x * y = k`).
 *
 * ```
 * k  = priceNow / priceEntry
 * IL = 2 * sqrt(k) / (1 + k) - 1
 * ```
 *
 * The result is a **negative fraction**: `-0.0572` means the position is worth
 * 5.72% less than simply holding the two tokens. It is never clamped to zero,
 * because a positive move and a negative move both lose — that symmetry is the
 * whole reason a one-directional market grinds an LP down, and hiding it would
 * remove the product's reason to exist.
 *
 * The function is symmetric in `k` and `1/k`: a 2x move and a 0.5x move lose
 * exactly the same amount. That is a property of the formula, not an accident,
 * and `tests/unit/engine/il/constant-product.test.ts` asserts it as one.
 *
 * Prices are quote-per-base in any consistent unit. Only the ratio matters, so
 * the caller may pass either raw USD prices or normalised ones.
 */

export function constantProductIl(priceEntry: number, priceNow: number): number {
  assertPositivePrice(priceEntry, "priceEntry");
  assertPositivePrice(priceNow, "priceNow");

  const k = priceNow / priceEntry;

  // Stated explicitly rather than left to the arithmetic. "No loss at entry" is
  // a contract, and an early return makes it true by construction instead of
  // true because 2*1/2-1 happens to round to zero.
  if (k === 1) return 0;

  return (2 * Math.sqrt(k)) / (1 + k) - 1;
}

function assertPositivePrice(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      `constantProductIl: ${name} must be a positive finite number, got ${String(value)}.`,
    );
  }
}
