# Session 11 â€” fee revenue and the TVL sensitivity band

Read: `docs/brief/03-engine.md` section 5, and `docs/brief/04-features.md` T4.

Create four files:

```
core/engine/fees/share-of-pool.ts
core/engine/fees/daily-fee.ts
core/engine/fees/sensitivity-band.ts
tests/unit/fees/daily-fee.test.ts
```

## The honesty problem this session must solve

TVL history does not exist in the Coingecko API. `reserve_in_usd` is a single current
snapshot. So a fee projection over 90 days has to assume today's TVL held for 90 days, and
that assumption is wrong often enough that presenting one number would be misleading.

The answer is not to hide it. It is to always present three numbers â€” TVL Ã— 0.5, TVL Ã— 1,
TVL Ã— 2 â€” and never let a single figure reach the screen alone.

## `share-of-pool.ts`

```ts
export function shareOfPool(sizeUsd: number, tvlUsd: number): number;
```

`sizeUsd / (tvlUsd + sizeUsd)`.

- Throws when `tvlUsd < 0` or `sizeUsd <= 0`.
- Returns `1` when `tvlUsd === 0` â€” the pool is empty, so you are the entire pool. That is
  mathematically correct and practically a warning sign the UI must surface.
- Add a comment stating the known upper bound: on a CLMM pool, not all TVL is active inside
  your range, so this share overstates the fee. The methodology page must say it too.

Tests: `1000 / (10000 + 1000)` â†’ `0.0909...`; `tvlUsd = 0` â†’ `1`; negative TVL throws.

## `daily-fee.ts`

```ts
export type DailyFeeInput = {
  readonly volumeUsd: number;
  readonly feeTier: number;
  readonly share: number;
  readonly fractionInRange: number;
};

export function computeDailyFee(input: DailyFeeInput): number;
```

`volumeUsd * feeTier * share * fractionInRange`.

- Any negative input throws.
- A non-finite input throws.
- Returns `0` when any factor is `0`. Test 5: all days outside the range means
  `fractionInRange = 0` for every day, so total fee is exactly `0` â€” not "approximately 0",
  exactly `0`. Assert `=== 0`.

Add the series function in the same file:

```ts
export function computeFeeSeries(
  candles: readonly Candle[],
  params: { readonly feeTier: number; readonly share: number },
  bounds: Bounds,
): { readonly total: number; readonly daily: readonly number[] };
```

It calls `fractionInRange` per candle. This file may import from `core/engine/range/` â€” same
layer, allowed.

## `sensitivity-band.ts`

```ts
export type FeeBand = {
  readonly low: number;
  readonly mid: number;
  readonly high: number;
  readonly tvlAssumed: { readonly low: number; readonly mid: number; readonly high: number };
};

export function computeFeeBand(
  candles: readonly Candle[],
  params: { readonly feeTier: number; readonly sizeUsd: number },
  tvlUsd: number,
  bounds: Bounds,
  factors: { readonly low: number; readonly high: number },
): FeeBand;
```

Recomputes the fee series at `tvlUsd * factors.low` and `tvlUsd * factors.high` and returns
all three. Factors come from `config.tvlBand` (0.5 and 2 by default).

Important: `low` must actually be the smaller number. Compute all three, sort, and return
them in order â€” do not assume the factor order produces the sorted order, because a larger
TVL means a smaller share and therefore *less* fee. Halving TVL *increases* your share and
therefore *increases* the fee. Get this right, and assert it in a test.

That inversion is a real insight worth putting on screen: a thinner pool pays you more per
dollar, until the volume follows the TVL down. The band only models the share effect, not
the volume effect, and the methodology page must say exactly that.

Tests:

- With `tvlUsd = 0`, all three band values are equal.
- Halving TVL raises the fee; doubling TVL lowers it. Assert the direction explicitly.
- `low <= mid <= high` always holds.

## Do not

- Do not present or return a single fee figure from this module. `computeFeeBand` is the
  public entry point for anything user-facing; `computeDailyFee` exists for tests and for
  the per-day series.
- Do not model volume as a function of TVL. That is a different product and it would be
  guessing.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Test 5 must pass by name.

Suggested commit: `session-11: fee revenue with mandatory TVL sensitivity band`
