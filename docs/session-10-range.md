# Session 10 — range bounds, fraction in range, exit counting

## Files: six, not five

The contract lists five files. `core/engine/range/exit-count.ts` is not a type
file, so `check:arch` requires a test for it. `tests/unit/engine/range/exit-count.test.ts`
is the sixth.

## Test paths: `tests/unit/engine/range/`, not `tests/unit/range/`

The contract names `tests/unit/range/*.test.ts`. `expectedTestPath` mirrors the
source tree, so `core/engine/range/*.ts` expects `tests/unit/engine/range/*.test.ts`.
Written in the mirrored location from the start this time, after session 9 had to
move its tests.

## Contract claim 1 did not survive measurement: a straddling candle is not `1`

The contract says a candle that straddles the whole range (`low < lower`,
`high > upper`) must give `1`. The formula it also specifies is `overlap / span`.
Those disagree:

| Candle | Range | Overlap | Fraction |
|---|---|---|---|
| `[50, 200]` | `[90, 110]` | 20 | **0.133333** |
| `[89, 111]` | `[90, 110]` | 20 | 0.909091 |
| `[0, 1000]` | `[90, 110]` | 20 | 0.020000 |
| `[90, 110]` | `[90, 110]` | 20 | **1** |

`1` belongs to a candle **wholly inside** the range, not to one that spans it.
The formula is the specification and the contract's prose is wrong about what it
produces, so the test asserts `20 / 150` for `[50, 200]` and states in a comment
that this contradicts the contract.

Reporting `1` there would be the worse error, not the kinder one: it claims the
price spent the entire day inside the range on a day the candle says it travelled
to `50` and `200`.

## Contract claim 2 did not survive measurement: the bounds arithmetic

The contract gives `lower = spot * (1 - widthPct / 100)`, `upper = spot * (1 + widthPct / 100)`
and then pins `{1, 199}` at `widthPct = 99`. That form does not produce it.

Measured at `spot = 100`:

| `widthPct` | Naive `spot * (1 ± w/100)` | Delta `spot ± spot*w/100` |
|---|---|---|
| 10 | `lower = 90`, `upper = 110.00000000000001` | `90`, `110` |
| 99 | `lower = 1.0000000000000009`, `upper = 199` | `1`, `199` |

The two forms disagree for **44 of the 99 valid widths** at `spot = 100`.

The implementation uses the delta form. This is not cosmetic: `computeBounds`
produces the numbers compared against candle closes with `>=` and `<=` to decide
in/out, so a lower bound of `1.0000000000000009` reads a candle that touched
exactly `1` as **outside** the range. One ulp becomes one spurious exit, and
every exit carries entry and exit costs.

The test pins this directly: for all 99 integer widths at `spot = 100`,
`lower === 100 - width` and `upper === 100 + width` exactly, and it asserts
`computeBounds(100, 10).upper` is not `110.00000000000001`.

Exactness at arbitrary spots is **not** claimed. At other prices the delta form
is exact only when `spot * widthPct` happens to be representable; the test for
those cases uses `toBeCloseTo`. What is guaranteed everywhere is symmetry, which
the delta form gives by construction because both bounds are computed from the
same `delta`.

## Two decisions the contract did not specify

### `fractionInRangeSeries([])` returns `null`, `countExits([])` returns `0`

This asymmetry is deliberate. A mean over no candles does not exist, so `null`
is the only honest answer and `0` would render as "0% of the time in range" —
a confident claim about a window that was never measured.

A transition count over no candles is genuinely `0`: there were no transitions,
which is arithmetically true and not a claim about the market. Whether the window
had enough data to say anything is a question for the pipeline, which checks
`availableDays` before rendering; `countExits` is a pure counter and does not
smuggle that judgement into its return type.

### A zero-width range

`fractionInRange` accepts `lower === upper` even though `computeBounds` can never
produce it. A collapsed range is a legal question ("did the price touch this
exact price?") and the function answers it without dividing by zero: a candle
straddling the point gives `0`, a degenerate candle exactly on it gives `1`.
`NaN` never escapes.

## `countExits` throws when the first close is outside

The contract asks for a count. The implementation throws instead when the first
candle already closed outside the bounds, because that series describes a
position that was never opened — the user chose the range around the entry price.
Returning `0` would hide a caller that built the bounds from the wrong price, and
that caller's next bug would be a range that silently never exits.

## Sabotage checks

Each sabotage was injected alone, measured, and reverted in the same command:

| Sabotage | Tests failed |
|---|---|
| Revert `bounds.ts` to the contract's naive form | **7 of 18** |
| `fractionInRangeSeries([])` returns `0` instead of `null` | **1 of 25** |
| Count days outside instead of transitions | **2 of 15** |

The third is the one that matters most for the product: with a 200-day stay
outside, it reports `200` instead of `1`, which multiplies one exit's cost by the
length of the stay and makes every wide range look ruinous.

## Verification

```
lint        clean
typecheck   clean
test        552 passed (28 files)   — 494 before this session
check:arch  layer purity 32 files / file size 77 files, largest 322 /
            test coverage 25 source files, 19 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```
