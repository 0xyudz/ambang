/**
 * Your share of a pool's fee stream.
 *
 * ```
 * share = size / (tvl + size)
 * ```
 *
 * The position is added to the pool, so the denominator includes it. Computing
 * `size / tvl` instead is a tempting simplification and it is wrong in a way that
 * gets worse as the position grows: at `size = tvl` it reports `1.0`, claiming
 * the position earns every dollar of fees in a pool it owns half of.
 *
 * ## A known upper bound on concentrated pools
 *
 * On a CLMM pool only the liquidity inside the active tick range earns fees, so
 * the pool's `reserve_in_usd` includes capital that is idle at the current price.
 * Dividing by that inflated denominator **understates** the share — the opposite
 * of what the brief claims, so it is worth being precise: this function's result
 * is not an upper bound, it is a lower bound on a CLMM pool, and an accurate
 * figure only on a constant-product pool where all TVL is always active.
 *
 * Either way it is an approximation, and `docs/methodology.md` states it next to
 * every fee figure. The band from `sensitivity-band.ts` does not cover this error:
 * it varies TVL, not the fraction of TVL that is active.
 *
 * ## An empty pool
 *
 * `tvlUsd === 0` returns exactly `1`: the position would be the entire pool and
 * would earn every dollar of fees. That is arithmetically correct and a warning
 * sign rather than a good outcome — a pool with no TVL has no volume either, so
 * the fee this feeds into is zero regardless. The UI surfaces it as a warning;
 * this function does not hide it, because returning `0` or throwing would both
 * conceal a real and checkable fact about the pool.
 */

export function shareOfPool(sizeUsd: number, tvlUsd: number): number {
  if (!Number.isFinite(sizeUsd) || sizeUsd <= 0) {
    throw new RangeError(
      `shareOfPool: sizeUsd must be a positive finite number, got ${String(sizeUsd)}.`,
    );
  }

  if (!Number.isFinite(tvlUsd) || tvlUsd < 0) {
    throw new RangeError(
      `shareOfPool: tvlUsd must be a non-negative finite number, got ${String(tvlUsd)}.`,
    );
  }

  // The pool is empty, so the position is the whole pool. Stated explicitly
  // rather than left to `size / (0 + size)`, which is correct but reads as an
  // accident of arithmetic to anyone scanning the code for a divide-by-zero.
  if (tvlUsd === 0) return 1;

  return sizeUsd / (tvlUsd + sizeUsd);
}
