# Session 14 — the range curve

## The headline claim did not survive measurement

The contract opens with it: *"adding costs moves the optimum outward."* It is
described as the strongest demo moment, the thing the video shows. Before writing
any code, the sweep was run against all three committed snapshots at every width
from 1 to 100.

The optimum is at **width 99 on every pool, with costs and without**. `netUsd` is
monotonically increasing across the whole sweep — **0 violations** at 1% steps. The
optimum is not in the interior, and adding costs does not move it.

| Pool | Candles | Points | Skipped | Monotone violations | Optimum (costs) | Optimum (no costs) | Plateau |
|---|---|---|---|---|---|---|---|
| raydium-clmm | 216 | 99 | 1 | 0 | 99 | 99 | 82..99 |
| pancakeswap-v3 | 511 | 99 | 1 | 0 | 99 | 99 | 2..99 |
| orca | 215 | 99 | 1 | 0 | 99 | 99 | 77..99 |

### Why, structurally

The fee is

```
fee = volumeUsd * feeTier * share * fractionInRange
```

and `share = size / (tvl + size)` has **no width term**. Of the four factors, only
`fractionInRange` responds to width, and it can only rise as the range widens. So
width has exactly one effect in this model, and it always helps.

In a real CLMM the missing effect is capital efficiency: the same $1,000 in a ±1%
range provides roughly 200x the liquidity of a full-range position, which is what
makes tight ranges earn more per dollar and creates the trade-off. That effect
cannot be recovered from Coingecko data. `reserve_in_usd` is a single total that
already includes every LP's concentrated position, so multiplying `share` by a
width-efficiency factor counts the same capital twice. Measured: at ±1% it would
report **$236,000 of fees on a $1,000 position over 90 days**. The input that would
be needed is the tick-level liquidity distribution, which the API does not expose.

The user was asked and chose to **build the curve as specified and report its real
shape**, rather than hide it or fake a capital-efficiency term. No number in this
module is invented.

### What the curve can honestly say

The curve still has a real, useful reading: **where it flattens.** On Raydium the
fee saturates at width 38 (time-in-range reaches exactly 1.0 there: 0.9952 at 36,
0.9990 at 37, 1.0 at 38). Past that width extra room buys nothing on the fee side;
what keeps rising is only the IL recovery. The UI in session 21 must present the
flattening, not a "wider is better" claim the model cannot support.

## Files: four, not three

The contract lists three. The mirror rule and `check:arch` give four.

| File | Effective lines | Responsibility |
|---|---|---|
| `core/engine/curve/range-curve.ts` | 80 | the sweep, skip counting, the skip limit |
| `core/engine/curve/find-optimum.ts` | 72 | argmax and plateau detection |
| `tests/unit/engine/curve/range-curve.test.ts` | 26 tests | measured shape against the real snapshot |
| `tests/unit/engine/curve/find-optimum.test.ts` | 25 tests | selection arithmetic, synthetic by design |

**Path deviation.** The contract names `tests/unit/curve/range-curve.test.ts`. The
mirror rule (`core/engine/curve/x.ts` → `tests/unit/engine/curve/x.test.ts`) and
`check:arch`'s `expectedTestPath` both require the deeper path. The checker was not
relaxed; the prompt's flatter path is overridden, as it has been for every session
since the rule was adopted.

## The sweep

`computeRangeCurve` calls `simulate()` once per width. It is not a second
implementation of the engine — it is the engine run N times, which is why
`range-curve.test.ts` asserts that a curve point at width 10 matches the measured
single simulation exactly (net 450.535312, fee 624.162527, IL −162.751207).

**Skips are counted, not dropped.** Width 100 is refused by `computeBounds`
(a 100% half-width puts the lower bound at zero), so 1 of 100 widths is skipped and
the count is returned. More than 10% skipped throws — a mostly-empty curve is not a
curve.

The catch is narrow on purpose: only `RangeError` is treated as "this width cannot
be simulated". Anything else is re-thrown. This was found by sabotage: widening the
catch to `Error` passed every test, because nothing proved the difference. Two
tests now pin it — a `size` of 0 is a `ClampError`, and it must surface as
`size must be within`, not as "100 of 100 widths could not be simulated".

## The plateau

`findOptimum` returns the best width and a plateau. The plateau is the part that
keeps the product honest: reporting `widthPct: 27` claims the model can tell 27 from
25. On the real curve, 82..99 are all within 1% of the best — a single number would
be false precision.

Three properties are pinned:

- **Relative, not absolute.** `|net - best| <= tolerance * |best|`. Doubling every
  point, or scaling by 1000, leaves the plateau unchanged. An absolute tolerance
  would fail both.
- **Contiguous.** The run expands from the peak and stops at the first point outside
  the band. A far-away point that happens to be inside the band does not join.
- **No holes.** A width the sweep skipped leaves a gap in `points`. The plateau stops
  at that gap, because spanning it would claim a width nobody measured is
  indistinguishable from the peak.

`best = 0` degenerates to exact equality (`tolerance * 0` is 0), which is the honest
answer for a curve that peaks at zero. A negative or non-finite tolerance throws.

## Lint found a real design smell

The first `findOptimum` was one function at 18 statements and complexity 14; ESLint
refused it and `check:guards` stayed red until it was split. It is now four
functions, split along the three questions being answered — which index is best, how
far the band reaches, and does the next step exist. The guards were not relaxed.

## Sabotage checks

`find-optimum.ts`, four sabotages, one file per script:

| Sabotage | Tests failed |
|---|---|
| Absolute instead of relative tolerance | **5** |
| Always return a plateau (never null) | **2** |
| Empty curve returns zeros instead of `null` | **1** |
| Ignore holes in the sweep | **1** |

`range-curve.ts`, three sabotages:

| Sabotage | Tests failed |
|---|---|
| Remove the >10% skip limit | **1** |
| Silently drop skipped widths | **3** |
| Swallow every error, not only `RangeError` | **0 → 2** after adding the two guard tests |

The third is the one that mattered. It passed cleanly on the first run, which meant
a documented behaviour had no test. Adding the test is the fix; the sabotage then
fails exactly where it should.

## Verification

```
lint        clean
typecheck   clean
test        813 passed (43 files)   — 762 before this session
check:arch  layer purity 46 files / file size 106 files, largest 322 /
            test coverage 39 source files, 33 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```

## Test 9

Not applicable this session: `findOptimum` and `computeRangeCurve` are pure, and the
purity of `simulate` was established in session 13. The curve's purity is asserted
directly — two identical calls return equal points, and neither the params nor the
candle series is mutated.
