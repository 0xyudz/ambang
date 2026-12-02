/**
 * The cost of one swap into or out of a position.
 *
 * ```
 * cost = sizeUsd * (swapFee * swappedFraction + slippagePct) + gasUsd
 * ```
 *
 * ## One function for entry and exit, deliberately
 *
 * Entry and exit use the same arithmetic. Writing `entry-cost.ts` and
 * `exit-cost.ts` would be the same code twice, and the second copy is the one
 * that gets forgotten when the formula changes — the entry cost would be fixed
 * and the exit cost would quietly keep the old behaviour, which is worse than
 * either being wrong alone because the two would no longer be comparable.
 *
 * The caller passes `swappedFraction` and gets the right answer for both.
 *
 * ## What `swappedFraction` means
 *
 * A manual two-token entry supplies both tokens in the pool's existing ratio, so
 * only the unbalanced part is swapped — `0.5` of the position. A single-asset zap
 * swaps the entire deposit into the right mix, so it pays the swap fee on `1.0`.
 *
 * That is a real cost difference, not a rounding detail: at a 0.25% fee tier a
 * $10,000 zap pays $25 in swap fees where a manual entry pays $12.50.
 *
 * ## Slippage is charged on the whole position
 *
 * Unlike the swap fee, slippage applies to `sizeUsd` regardless of
 * `swappedFraction`. The position is moved into a new shape either way, and the
 * price impact of that move does not shrink because half the tokens were already
 * in the right ratio.
 */
export type SwapCostInput = {
  readonly sizeUsd: number;
  readonly swapFee: number;
  readonly slippagePct: number;
  readonly gasUsd: number;
  readonly swappedFraction: number;
};

export function computeSwapCost(input: SwapCostInput): number {
  assertInput(input);

  return (
    input.sizeUsd * (input.swapFee * input.swappedFraction + input.slippagePct) + input.gasUsd
  );
}

function assertInput(input: SwapCostInput): void {
  const fields: readonly (readonly [string, number])[] = [
    ["sizeUsd", input.sizeUsd],
    ["swapFee", input.swapFee],
    ["slippagePct", input.slippagePct],
    ["gasUsd", input.gasUsd],
    ["swappedFraction", input.swappedFraction],
  ];

  for (const [name, value] of fields) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(
        `computeSwapCost: ${name} must be a non-negative finite number, got ${String(value)}.`,
      );
    }
  }

  if (input.swappedFraction > 1) {
    throw new RangeError(
      `computeSwapCost: swappedFraction must be at most 1, got ${String(input.swappedFraction)}.`,
    );
  }
}
