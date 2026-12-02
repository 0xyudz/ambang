# Session 12 â€” cost model and slippage

Read: `docs/brief/03-engine.md` sections 6 and 7.

The track requires "fees and slippage assumptions shown next to every result". That is a
requirement, not a nice-to-have, so this session is not optional polish â€” it is the part
that makes the product honest.

Create four files:

```
core/engine/costs/slippage-estimate.ts
core/engine/costs/swap-cost.ts
core/engine/costs/rebalance-cost.ts
tests/unit/costs/rebalance-cost.test.ts
```

## `slippage-estimate.ts`

```ts
export type SlippageInput = {
  readonly sizeUsd: number;
  readonly reserveInUsd: number;
  readonly coefficient: number;
  readonly cap: number;
};

export function estimateSlippage(input: SlippageInput): number;
```

A depth-based estimate, deliberately simple enough to explain on the methodology page:

```
raw = coefficient * sizeUsd / reserveInUsd
return min(raw, cap)
```

- `coefficient` and `cap` come from `config.costs`, not from code.
- Throws when `reserveInUsd <= 0` or `sizeUsd <= 0`.
- Returns the cap when the raw estimate exceeds it, and the caller can detect that
  (the returned value equals the cap).
- Add a comment: this is an **estimate**, calibrated to be in the right order of magnitude,
  not a quote. Session 19 will add optional Jupiter validation and publish the error rate.

Tests: `1000 / 1_000_000 * 0.5` â†’ `0.0005`; a size larger than the pool hits the cap; a
zero reserve throws.

## `swap-cost.ts`

```ts
export type SwapCostInput = {
  readonly sizeUsd: number;
  readonly swapFee: number;
  readonly slippagePct: number;
  readonly gasUsd: number;
  readonly swappedFraction: number;
};

export function computeSwapCost(input: SwapCostInput): number;
```

```
sizeUsd * (swapFee * swappedFraction + slippagePct) + gasUsd
```

`swappedFraction` is `0.5` for a manual two-token entry and `1.0` for a single-asset zap.
That distinction is real: a zap pays the swap fee on the whole position, a manual entry pays
it on half.

Entry and exit use the same formula. Do not write `entry-cost.ts` and `exit-cost.ts` â€” that
is the same code twice, and the second copy will drift. One function, called twice.

Tests: manual entry on $1,000 with 0.25% swap fee and 0.1% slippage and $0.02 gas â†’
`1000 * (0.0025 * 0.5 + 0.001) + 0.02 = 2.27`. Assert exactly, with a float epsilon.

## `rebalance-cost.ts`

```ts
export function computeRebalanceCost(swapCost: number, rebalanceCount: number): number;
```

`swapCost * 2 * rebalanceCount` â€” each rebalance means exiting and re-entering, so two
swap costs. Throws on negative inputs.

Test 7: **costs flip the net sign on a low-volume pool.** Construct the case explicitly:

- A pool with low daily volume, a small position, a tight range that exits often.
- Show `net` positive when `includeCosts` is false and negative when it is true.
- Assert the sign change, not the magnitude.

Do this test with hand-computed numbers that you can show on one line, so a reader can check
the arithmetic. Write the arithmetic in a comment above the assertion.

## Do not

- Do not add a `costs/total-cost.ts`. `simulate()` in session 13 assembles the total; adding
  a fourth module that also assembles it creates two sources of truth.
- Do not hardcode the coefficient. It lives in `config/config.json`.
- Do not call this "real slippage" anywhere, in a comment or a string. It is an estimate.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Test 7 must pass by name.

Suggested commit: `session-12: cost model with depth-based slippage estimate`
