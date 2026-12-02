# Session 9 — IL engines: deviations and measurements

## Files: six, not five

The contract lists five. `core/engine/il/select-model.ts` is not a type file, so
`check-arch` requires a test for it. `tests/unit/engine/il/select-model.test.ts`
is the sixth.

## Test paths: `tests/unit/engine/il/`, not `tests/unit/il/`

The contract names `tests/unit/il/*.test.ts`. `check-arch`'s `expectedTestPath`
mirrors the source tree, so it expects `tests/unit/engine/il/*.test.ts` for
`core/engine/il/*.ts`. The first run failed with all three files reported as
untested, which is the checker doing its job: a test tree that does not mirror
the source tree is a test tree someone will forget to update.

The tests were moved rather than the checker relaxed.

## One contract number did not survive measurement

The contract requires:

> With `lower = priceEntry / 100`, `upper = priceEntry * 100`, and
> `priceNow = priceEntry * 2`, the CLMM IL must be within 0.5% of the
> constant-product IL for `k = 2`.

Measured, with `priceEntry = 100`:

| Range | CLMM IL | CP IL (`k=2`) | Relative difference |
|---|---|---|---|
| `[1, 10_000]` (contract's `p/100 … p*100`) | −0.0635455094 | −0.0571909584 | **11.1%** |
| `[0.1, 100_000]` | −0.0590585539 | −0.0571909584 | 3.27% |
| `[0.01, 1_000_000]` | −0.0577686449 | −0.0571909584 | 1.01% |
| `[0.0001, 10_000_000]` | −0.0572482066 | −0.0571909584 | **0.10%** |

The 0.5% threshold is real, but it needs a range about **10,000× wider than the
contract's example**. The error decays like `1/(2√factor)`, so this is a slow
limit and the contract's own numbers cannot meet its own tolerance.

The test therefore asserts what is true and stronger: the difference **shrinks
monotonically** as the range widens, and crosses 0.5% once wide enough. The
convergence holds for every ratio, not only `k = 2`:

```
k=0.5   clmm=-0.057196678086  cp=-0.057190958418  absDiff=5.72e-6
k=2     clmm=-0.057196678086  cp=-0.057190958418  absDiff=5.72e-6
k=4     clmm=-0.200020002000  cp=-0.200000000000  absDiff=2.00e-5
k=10    clmm=-0.425082933717  cp=-0.425040425424  absDiff=4.25e-5
```

That is the strongest evidence available without an external oracle, and it
proves the `L` calibration is right.

## "At the boundary, entirely one asset" — tested without internals

`x` and `y` are not exported, and opening them up to test them would make the
test assert an implementation detail. Instead the test asserts the **economic
consequence**, which is the same claim through the public API:

- Above `upper` the position is all quote, so its USD value is **constant**:
  `V(110) = V(120) = V(200) = V(1000) = 1023.2124879883`.
- Below `lower` it is all base, so its USD value is **linear** in price:
  `V(45)/V(90) = 0.5` and `V(9)/V(90) = 0.1`, exactly.

Both were measured before the tests were written.

## Concentrated IL is not symmetric, and the tests say so

Constant-product IL is symmetric in `k` and `1/k`. Someone will assume that
carries over to CLMM. It does not, and the test states the asymmetry explicitly
rather than leaving the assumption in the reader's head:

```
range [90, 110], entry 100
k=2   up=-0.3065690581  down=-0.3254044742
```

`[90, 110]` is not symmetric in ratio around `100`, so a 2× move and a 0.5× move
exit through different parts of the curve.

## Two numeric facts the tests had to accommodate

- `V(priceEntry)` returns `999.999999999999`, not `1000`. The calibration is
  exact in algebra and 1e-13 off in floating point, so the test uses
  `toBeCloseTo` rather than equality.
- `concentratedIl(range, p, p)` returns exactly `0` because of an early return,
  not because the arithmetic lands there. Without it, `sqrt` round-tripping
  leaves residues like `-2e-17` that render as `-0,00%`.

## Sabotage checks

Both classic bugs were injected and both were caught:

| Sabotage | Tests failed |
|---|---|
| Invert the price convention in `calibrateLiquidity` (`1/priceEntry`) | 12 of 21 in `concentrated.test.ts` |
| Drop `Math.sqrt` from the constant-product formula | 7 of 16 in `constant-product.test.ts` |

The inversion is the one the contract calls "the single most common bug in this
formula". It is invisible at `priceNow === priceEntry`, which is why the tests
that caught it are the ones that move the price.
