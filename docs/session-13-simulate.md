# Session 13 — the simulator

## Files: sixteen, not three

The contract lists three (`simulate.ts`, `core/types/simulate-io.ts`, `simulate.test.ts`).
The 150-line limit and the one-responsibility rule forced the orchestration apart.

**Six new source files.** Line counts below are the effective count ESLint measures —
blank lines and comments excluded, which is why `simulate.ts` passes at 191 physical lines.

| File | Effective | Responsibility |
|---|---|---|
| `core/engine/simulate.ts` | 142 | orchestration only |
| `core/engine/series.ts` | 65 | daily rows and hold value |
| `core/engine/assemble-summary.ts` | 60 | the summary rules |
| `core/engine/clamp-params.ts` | 27 | clamps, in order |
| `core/engine/break-even.ts` | 19 | cumulative fee and the crossing |
| `core/engine/window.ts` | 11 | slicing and reserve parsing |

**Seven new test files**, one per non-type source file, as `check:arch` requires:
`simulate.test.ts`, `simulate-behaviour.test.ts`, `series.test.ts`,
`assemble-summary.test.ts`, `break-even.test.ts`, `clamp-params.test.ts`, `window.test.ts`.

**Three existing files changed:** `sensitivity-band.ts` gained `computeFeeBandSeries` (the
per-day band, so `simulate` does not duplicate the sorting), `concentrated.ts` now exports
`holdValueAt` (so `series.ts` delegates instead of re-deriving the calibration), and
`simulate-io.ts` gained the output types the contract asked for.

That is sixteen files against the contract's three. The split is not padding: each of the
six source files has one job, and the alternative was a 400-line `simulate.ts` that no
reader could check against the brief by hand.

## The contract contradicts itself, and the contradiction is not academic

Step 3–4 say `spot = last candle's close`, then `computeBounds(spot, widthPct)`.
Step 6 says IL runs **from entry** (`candles[0].close`) to the final price.

Measured on the three committed snapshots, before writing any code:

| Pool | Entry | Spot | Entry inside a spot-centred ±1% | ±5% | ±10% | ±25% |
|---|---|---|---|---|---|---|
| raydium-clmm | 82.882210 | 72.543854 | no | no | no | **yes** |
| pancakeswap-v3 | 1.000815 | 0.997343 | yes | yes | yes | yes |
| orca | 83.725555 | 72.542219 | no | no | no | **yes** |

On **two of three pools**, the entry price falls outside its own range for every
half-width up to 10%. `concentratedIl` rejects a position opened outside its range, so
the contract's step order could not run at the widths the product is actually about.

The brief settles it. Its own worked example on the result card is
`Ambang ±10%   $65,14 – $79,62` with `masuk $72,38` and `akhir $68,10`:

```
midpoint of [65.14, 79.62] = 72.38 = the ENTRY price
entry - 10%                = 65.14   (matches)
entry + 10%                = 79.62   (matches)
spot  - 10%                = 61.29   (does not match)
```

The range is centred on the **entry**, not on the last close. Confirmed with the user
before implementing. `simulate` therefore builds `computeBounds(entryPrice, widthPct)`
and reports `spot`, `entryPrice` and `spotVsEntryPct` separately, so a range centred on
entry cannot be mistaken for one centred on today.

Consequence for session 14: the range curve has no hole. Every width from 1 to 99
simulates, which is asserted directly.

## A real bug the tests found: a dead guard

`clampParams` originally took `availableDays` and clamped `lookbackDays` against
`min(configMax, availableDays)`. That made the window guard in `sliceWindow`
**unreachable** — every request longer than the snapshot was rejected by the clamp first,
with a message about configured bounds, and the contract's
`Requested 90 days but snapshot has 61.` could never be produced.

Two guards where one is dead code is worse than one guard that names both numbers. The
fix: `clampParams` answers only "is this inside the configured bounds", `sliceWindow`
answers "can the snapshot fill it". Both are now tested, including the regression that a
window of 730 (inside config, beyond any snapshot) reaches `sliceWindow` rather than the
clamp.

The test that found this was originally written wrong: it asserted
`/Requested 5000 days/` and got `lookbackDays must be within [7, 216]`. The failure was
the code's fault, not the test's.

## `includeCosts: false` still reports every cost

The contract's rule is that cost terms are reported but excluded from `netUsd`. That is
what makes the disclosure possible: the UI can say "biaya masuk/keluar $10,88 tidak
dihitung" only because the numbers are still there. Zeroing them would remove the
disclosure along with the subtraction. `costsIncluded` carries the flag.

## `breakEvenDay` excludes rebalance costs, deliberately

The threshold is `|IL| + entry + exit`. Folding a variable number of rebalances into it
would let a position reach break-even **earlier** by having already lost more money on
rebalances. The two questions — "when does it pay for itself" and "did the rebalances pay
for themselves" — are different, and the summary shows both.

## Measured on the committed Raydium snapshot

90-day window, entry 104.1207, spot 72.5439, widthPct 10, size $1,000:

```
share            = 1000 / (5586527.3295 + 1000)  = 0.000178970042
sum volume       = 2,272,439,388
mean fraction    = 0.498138
fee.mid          = 624.162527   (independently recomputed: exact match)
IL               = -0.162751   =>  -162.751 USD
entry + exit     = 2.27 + 2.27
rebalances       = 3
netUsd           = 450.535
breakEvenDay     = 13   (cum day 12 = 164.826, target 165.470, cum day 13 = 183.502)
timeInRange      = 0.498138
```

The fee was verified by recomputing `sum(volume * tier * share * fractionInRange)`
straight from the definition in a separate script — `624.162527` both ways.

**That fee is 62.4% of the position over 90 days.** It is arithmetically correct given
the inputs (a $1,000 position in a $5.59M pool trading $25M/day at 0.30%), and it is
large enough to need a product-presentation decision before session 21: the number is
real but a judge may read it as a modelling error. Options are to state the volume
assumption more loudly, or to default `size` higher so the share is less dominant. Not
decided here.

## Sabotage checks

| Sabotage | Tests failed |
|---|---|
| Bounds from `spot` instead of `entryPrice` | **25 of 33** in `simulate-behaviour.test.ts` |
| Costs subtracted even when `includeCosts: false` | **5** across two files |
| `netVsHodlUsd` sign flipped | **1** |

The first is the sharpest and it fails loudly: the error message from
`concentratedIl` names the entry price and the wrong bounds, and `countExits` adds
"A position is opened inside its range; a series that starts outside means the bounds
were built from the wrong price." The sabotage is self-diagnosing.

The third fails only one test, which is expected — a sign flip in a term nothing else
depends on. That is why the magnitude is asserted (`-95.115901556901`, derived
independently) rather than only its sign.

One sabotage run had to be discarded and redone: two jobs edited the same file, so the
second backup captured the first sabotage and the restore left a marker behind. Redone
cleanly in isolation. This is the second time in two sessions that a multi-job sabotage
script has leaked state — single-file scripts are safer.

## Test 9

`test 9 — simulate() is pure` passes by name, with six assertions: identical hash on two
calls, byte-identical canonical JSON, no input mutation, same hash under reordered params,
no timestamp outside the candles, and independence from `resultId`.

## Verification

```
lint        clean
typecheck   clean
test        762 passed (41 files)   — 640 before this session
check:arch  layer purity 44 files / file size 102 files, largest 322 /
            test coverage 37 source files, 31 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```
