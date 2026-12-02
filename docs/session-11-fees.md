# Session 11 — fee revenue with a mandatory TVL sensitivity band

## Files: six, not four

The contract lists four. `core/engine/fees/share-of-pool.ts` and
`core/engine/fees/sensitivity-band.ts` are not type files, so `check:arch`
requires a test for each. Six files, which is the README's stated ceiling for one
session — this one is at the limit, not over it.

Tests live in `tests/unit/engine/fees/`, mirroring `core/engine/fees/`.

## `computeFeeBand` takes one object, not five parameters

The contract's signature is:

```ts
computeFeeBand(candles, params, tvlUsd, bounds, factors)
```

`limit-max-params` is 4, and `check:guards` enforces it with a positive control.
The implementation takes a single `FeeBandInput` object with those five fields.
The guard was not relaxed; the signature changed. This is the same rule that
session 13's `simulate()` will face, so the shape is worth establishing now.

## The brief's direction claim is backwards, and it matters

`docs/brief/03-engine.md` §5 says:

> `share_t` is an upper bound on CLMM pools, because not all TVL is active inside
> your range.

It is a **lower** bound. With total TVL `T`, active liquidity `A ≤ T`, and
position `S`:

```
A ≤ T  ⇒  A + S ≤ T + S  ⇒  S/(T+S) ≤ S/(A+S)
```

The formula divides by the larger denominator, so it always reports **less** than
the share of active liquidity — never more. Measured with `S = $1,000`,
`T = $1,000,000`, `A = $100,000`:

```
formula share   = 0.00099900
true active     = 0.00990099
formula understates by 89.91%
```

The direction is not a nitpick: it decides whether the fee figure is presented as
a ceiling or a floor. It is a floor, and `docs/methodology.md` must say "lower
bound" when the methodology page is written in session 24. The header comment in
`share-of-pool.ts` records the derivation so the correction survives.

This error is **not** covered by the band. The band varies TVL; it does not vary
the fraction of TVL that is active. Those are different unknowns.

## The inversion the contract asked for, measured

Contract values: `size = $1,000`, `tvl = $100,000`, `volume = $500,000/day`,
`feeTier = 0.30%`, one candle wholly in range.

| TVL assumption | Share | Fee/day |
|---|---|---|
| `tvl × 0.5` = $50,000 | 0.01960784 | **$29.411765** |
| `tvl × 1.0` = $100,000 | 0.00990099 | **$14.851485** |
| `tvl × 2.0` = $200,000 | 0.00497512 | **$7.462687** |

So `factors.low` produces the **largest** fee. The band is built by computing all
three and sorting by value, not by labelling by factor. Sorting also makes the
band correct if a caller swaps the factors, which is asserted.

### The trap in the returned type

`FeeBand.tvlAssumed` is keyed by the **fee** band, not by TVL size. Because a
larger TVL pays less, `tvlAssumed.low` is the **highest** TVL:

```
tvlAssumed.low  = $200,000   (produced the low fee)
tvlAssumed.mid  = $100,000
tvlAssumed.high = $ 50,000   (produced the high fee)
```

I wrote two tests asserting the opposite before measuring, and both failed. The
tests now assert the true pairing, and one states explicitly that `tvlAssumed.low`
is not "the low TVL" — reading it that way pairs every fee with the wrong pool.

There is one degenerate case worth knowing: when all three fees tie (no volume),
the sort is stable and the TVL assumptions stay in **factor** order, so
`tvlAssumed.low < tvlAssumed.mid`. The descending order is a property of distinct
fees, not an invariant of the type. A test pins both behaviours.

## How wide the band actually is

The ratio between the ends is bounded by `highFactor / lowFactor` = 4, and only
approaches it when the position is small relative to TVL. Measured at
`size = $1,000`:

| TVL | Band ratio `high/low` |
|---|---|
| $100 | 1.14 |
| $1,000 | 2.00 |
| $10,000 | 3.50 |
| $100,000 | 3.94 |
| $1,000,000 | 3.99 |

A position that dominates the pool has a share near 1 under every assumption, so
the band collapses. That is honest rather than broken: when you are most of the
pool, a wrong TVL estimate barely changes your share. The UI should not promise a
"±" band of a fixed width.

## `fractionInRange > 1` throws

`computeDailyFee` rejects a fraction above 1. `fractionInRange` already clamps its
output to `[0, 1]`, so a value above 1 arriving here means a caller bypassed the
clamp. Silently accepting it would let a position earn more than the day's entire
volume supports.

This guard was added after I wrote a test named "rejects a fraction above 1" whose
assertion was `.not.toThrow()` — a test that would have passed no matter what the
code did. The name was right and the assertion was empty; the fix was to make the
code enforce the limit rather than to keep the vacuous test.

## `shareOfPool` returns exactly `1` for an empty pool

Arithmetically `S / (0 + S)` is already 1, so the early return is not needed for
correctness. It is there because a pool with zero TVL is a warning the UI must
surface, and a bare division reads like an accident to anyone scanning for a
divide-by-zero. The function reports the fact; it does not conceal it by throwing
or returning 0.

## Sabotage checks

| Sabotage | Tests failed |
|---|---|
| Sort by factor instead of by fee (inverted band) | **10 of 19** in `sensitivity-band.test.ts` |
| `share = size / tvl` (denominator omits the position) | **9** across two files |
| Replace the exact zero with `1e-18` | **5** across two files |

The first is the bug the contract names, and it breaks `low <= mid <= high`
immediately — the band on screen would read `$29.41` at the bottom and `$7.46` at
the top.

The third is why test 5 asserts `=== 0` rather than `toBeCloseTo(0)`. The sabotage
produced residues of `3e-17` per day and `2.7e-15` over 90 days; every
`toBeCloseTo` assertion would have passed. A position that never entered its range
would have reported a positive fee.

## Test 5

`test 5 — zero is exact, not approximate > returns exactly 0 when the fraction in range is 0`
passes by name, as required. Two further tests in the same block cover the series
total over 90 out-of-range days and the band's zero case.

## Verification

```
lint        clean
typecheck   clean
test        599 passed (31 files)   — 552 before this session
check:arch  layer purity 35 files / file size 83 files, largest 322 /
            test coverage 28 source files, 22 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```
