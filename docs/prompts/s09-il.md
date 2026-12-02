# Session 9 â€” impermanent loss engines

Read: `docs/brief/03-engine.md` sections 1, 2 and 3.

Do not start this session if gate G1 failed. If the OHLCV volume column is not USD, the fee
side of this product does not exist and the IL-only narrative has to be written first.

Create five files:

```
core/engine/il/constant-product.ts
core/engine/il/concentrated.ts
core/engine/il/select-model.ts
tests/unit/il/constant-product.test.ts
tests/unit/il/concentrated.test.ts
```

## `constant-product.ts`

```ts
export function constantProductIl(priceEntry: number, priceNow: number): number;
```

```
k  = priceNow / priceEntry
IL = 2 * sqrt(k) / (1 + k) - 1
```

Returns a negative fraction, or `0` when `k === 1`. Throws on non-positive prices and on
non-finite input.

Tests 1 and 2:

- `k = 2` â†’ `-0.0572` within `0.0001`
- `k = 4` â†’ `-0.2000` within `0.0001`
- `k = 0.5` equals `k = 2` (symmetry) â€” this is a property, assert it
- `k = 1` â†’ exactly `0`
- a 2x price move loses the same as a 0.5x move; that symmetry is the whole reason
  constant-product LPs get run over by one-directional moves

## `concentrated.ts`

```ts
export type RangePosition = {
  readonly lower: number;
  readonly upper: number;
  readonly sizeUsd: number;
};

export function positionValueAt(range: RangePosition, priceEntry: number, priceNow: number): number;
export function concentratedIl(range: RangePosition, priceEntry: number, priceNow: number): number;
```

Steps, in this order:

1. Validate `lower < upper`, both positive, `priceEntry` inside `[lower, upper]`. If the
   entry price is outside the range, throw â€” that is not a position anyone can hold.
2. Calibrate `L` so `V(priceEntry) = sizeUsd`.
3. Compute `x` and `y` at `priceNow`, piecewise:

```
price < lower :  x = L * (1/sqrt(lower) - 1/sqrt(upper)),  y = 0
price > upper :  x = 0,                                    y = L * (sqrt(upper) - sqrt(lower))
else          :  x = L * (1/sqrt(price) - 1/sqrt(upper))
                 y = L * (sqrt(price) - sqrt(lower))
```

4. `V = x * priceNow + y`
5. `V_hold` = the entry composition valued at `priceNow`
6. `IL = V / V_hold - 1`

Be explicit in a comment about which token is `x` and which is `y`, and which price
direction the range is in. The single most common bug in this formula is inverting the
price. State it once: `x` is the base token, `y` is the quote token, `price` is quote per
base.

Tests 3 and 4:

- **Wide range converges to constant product.** With `lower = priceEntry / 100`,
  `upper = priceEntry * 100`, and `priceNow = priceEntry * 2`, the CLMM IL must be within
  0.5% of the constant-product IL for `k = 2`. This is the strongest correctness check
  available without an external oracle â€” it proves the calibration is right.
- **At the boundary, 100% one asset.** At `priceNow = upper` the position is entirely `y`;
  at `priceNow = lower` it is entirely `x`. Assert `x === 0` or `y === 0` within a tiny
  epsilon.
- **Narrow range loses more.** A Â±1% range at `k = 2` must lose strictly more than a Â±50%
  range at `k = 2`.
- **No loss at entry.** `concentratedIl(range, p, p)` is exactly `0`.
- **Monotonic in width.** For fixed `priceEntry` and `priceNow`, a wider range never loses
  more.

## `select-model.ts`

```ts
export type ModelChoice = {
  readonly model: "cp" | "clmm";
  readonly isConservative: boolean;
  readonly reason: string;
};

export function selectModel(poolType: PoolType, requested: "cp" | "clmm"): ModelChoice;
```

- `clmm` pool + `clmm` requested â†’ `{ model: "clmm", isConservative: false }`
- `cp` pool + `clmm` requested â†’ fall back to `cp`, `isConservative: false`, reason
  `"Pool is constant product; concentrated model does not apply."`
- `unknown` pool â†’ use `cp`, `isConservative: true`, reason
  `"Pool type unknown; constant-product model used as a conservative estimate."`
- `clmm` pool + `cp` requested â†’ honour the request but set `isConservative: true` and say
  so. The user may want to compare against the naive model, and the UI labels it.

`reason` is English, because it is a code-level string that gets surfaced in the
methodology page and the logs. The Indonesian UI label is built from `isConservative` in the
component, not here.

## Do not

- Do not implement fees, costs or the score. This session is IL only.
- Do not use a library. `Math.sqrt` is enough.
- Do not let a caller pass `priceEntry` outside the range and get a number back.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Tests 1 to 4 must be visibly passing by name.

Suggested commit: `session-9: constant-product and concentrated-liquidity IL engines`
