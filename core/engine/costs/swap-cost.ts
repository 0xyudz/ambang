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
 * ## What `swappedFraction` means, and what it does not
 *
 * It is an **internal assumed conversion fraction**: the share of the position
 * the cost model charges the pool fee on. It is not a measurement, and it is not
 * a description of what a deposit does.
 *
 * The earlier wording here said "a manual two-token entry swaps `0.5`, a zap
 * swaps `1.0`", which reads as though the two deposit styles were being observed.
 * They are not, and the framing was wrong in both directions:
 *
 *   - A deposit is not a swap. On Orca, Raydium CLMM and PancakeSwap V3 adding
 *     liquidity pays **no pool fee**; the fee is charged in the swap instruction.
 *     Meteora DLMM is the exception, charging a composition fee on an imbalanced
 *     active-bin delta that this model does not represent.
 *   - The value is not derived from a deposit style. `0.5` is a fixed constant,
 *     and no screen offers a zap. It stands in for a quantity that actually
 *     depends on the position's token composition and the pool's current ratio.
 *
 * So `0.5` is neither correct nor incorrect as a description of a manual entry —
 * it is one number standing in for something that varies. Making the cost model
 * agree with the pool's real rate is A24b, which is **not implemented**. Until it
 * is, this function's arithmetic is unchanged and this comment is the honest
 * description of what that arithmetic assumes.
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
