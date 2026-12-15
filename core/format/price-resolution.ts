/**
 * A price printed at the resolution the recording actually has.
 *
 * ## The defect this exists to prevent
 *
 * `formatUsdPrice` chooses its decimals from the magnitude: three below $0.10, two above. That is
 * right for a headline price, and wrong for a **bucket midpoint**. The PancakeSwap tape for
 * 2026-12-03 buckets at `0.00009972366159119695`, so every price in the recording sits between
 * `0.9859` and `1.0136` — and at two decimals the busiest bucket's midpoint printed as `$0.99`,
 * a figure that would have been identical for any bucket in a range 280 times the bucket's own
 * width. The card would have claimed a measurement and then discarded it.
 *
 * ## Why the decimals come from the bucket, not from the value
 *
 * The bucket is the recording's own quantum: no price inside it is distinguishable from any
 * other. So the honest number of decimals is the one that can *place* a value within a bucket —
 * one more than the bucket's own leading zeros, because a midpoint sits half a bucket past the
 * edge. A value is then printed with exactly the precision the file supports: no invented digits,
 * and none of the real ones thrown away.
 *
 * ## Why this is not a general price formatter
 *
 * A screen that has no bucket to respect should keep using `formatUsdPrice`, which is tuned for
 * legibility rather than for fidelity. This function is for the one case where the reader is
 * checking a figure against a file whose resolution is known.
 */

/**
 * How many decimals are needed to tell one bucket's midpoint from the next.
 *
 * The criterion is `10^-d < bucketPrice`: at that resolution two adjacent midpoints, which are one
 * bucket apart, cannot print the same string. `floor(-log10(bucket)) + 1` gives exactly that, and
 * it handles a bucket that is not a power of ten — the committed tape's `0.0000997…` needs five
 * decimals, not six, because `10^-5` is already finer than its width.
 */
export function priceDecimals(bucketPrice: number): number {
  if (!Number.isFinite(bucketPrice) || bucketPrice <= 0) {
    throw new RangeError(
      `priceDecimals: bucketPrice must be a positive finite number, got ${String(bucketPrice)}.`,
    );
  }

  return Math.max(0, Math.floor(-Math.log10(bucketPrice)) + 1);
}

/** The value with `digits` decimals, signed the way a reader expects. */
export function formatPriceAt(value: number, bucketPrice: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`formatPriceAt: value must be a finite number, got ${String(value)}.`);
  }

  const digits = priceDecimals(bucketPrice);
  const sign = value < 0 ? "-" : "";
  const magnitude = Math.abs(value);

  return `${sign}$${magnitude.toFixed(digits)}`;
}
