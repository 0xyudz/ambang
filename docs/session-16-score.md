# Session 16 — position health score

## The subject is the position, structurally

A judge from the Coingecko team will look at a 0–100 number on an LP tool and check
whether it is a reskinned token screener. It is not, and that is enforced by the
signature rather than by a promise: `computePositionHealth(summary: Summary, config)`
takes simulation output and nothing else. There is no token price, market cap, holder
count or trade volume anywhere in the input, so a function that cannot see token data
cannot score the token.

The mandatory label travels with the score, in English, in the code and later in the
README:

> *"Computed by Ambang from simulation output. Not a Coingecko field."*

## The measured score

Raydium SOL/USDC, the committed snapshot, 90 days, `widthPct` 10, $1,000, costs
included:

| Component | Points | Max | Detail |
|---|---|---|---|
| time in range | 17.435 | 35 | time in range 49.81% |
| fee covers cost | 30.000 | 30 | fee 624.16 covers costs 10.88 |
| drawdown | 13.490 | 20 | impermanent loss −16.28% |
| cost ratio | 14.477 | 15 | cost/fee 1.74% |
| **total** | **75.402** | **100** | band **safe** |

The score moves with the position, not with the token. Same pool, same window, only
the half-width changes:

| Width | Total | Band | Time in range | IL |
|---|---|---|---|---|
| 1 | 56.95 | borderline | 9.36% | −17.74% |
| 10 | 75.40 | safe | 49.81% | −16.28% |
| 30 | 90.06 | safe | 84.78% | −10.97% |
| 99 | 98.94 | safe | 100.00% | −2.48% |

That is the whole point: the number answers "is my range right?", and the only thing
that changes between rows is the range.

## The four scales

Each is its own exported function in `components.ts`, so a change to one scale fails
its own test instead of quietly moving the total.

| Component | Weight | Scale | Edge cases |
|---|---|---|---|
| `scoreTimeInRange` | 35 | `0..1` → `0..35`, linear, clamped | `null` → 0 points **and** `isMissing` |
| `scoreFeeCoversCost` | 30 | `fee >= costs` → 30, else `30 * fee / costs` | `costs === 0` → full marks |
| `scoreDrawdown` | 20 | `0` → 20, `−0.5` or worse → 0, linear | positive IL → full marks |
| `scoreCostRatio` | 15 | `cost/fee` `0%` → 15, `50%` → 0, above stays 0 | `fee === 0` → 0, never full marks |

**The drawdown component is measured by impermanent loss.** IL is the only loss-like
quantity the simulation produces: it is what the position gave up relative to holding,
and it is what "drawdown" means for an LP position in this model. The parameter is
named `ilPct` and the detail says "impermanent loss" rather than hiding the substitution
behind the band name.

## Incomplete is a state, not a zero

The most important design decision in this session is what happens when a component has
no data. A missing value must **not** score zero, because zero is a real bad result and
"unknown" is not.

So `Component` carries an `isMissing` flag, and any missing component forces
`band: "incomplete"` with `isComplete: false`. The rule is tested in the strongest form
available: with custom weights, a partial total of 30 out of 40 is above the config's
safe threshold of 20, and the band is **still** `incomplete`. A partial total is not a
verdict.

`timeInRange` is the only component that can currently be missing (it is `null` for an
empty series), but the flag is on every component so the rule is general rather than a
special case for one field.

The edge cases from the contract are all explicit:

- `costs === 0` → full points on fee-covers-cost. There were no costs to cover.
- `fee === 0 && costs > 0` → 0 points.
- `fee === 0 && costs === 0` → 0 points on cost ratio, detail `"nothing to compare"`.
  Full marks for an empty comparison would be a lie.
- `ilPct` positive → full drawdown points.

## Which fee the score uses

`Summary.fee` is a three-value band because TVL is a single snapshot and the fee is
uncertain. A single score cannot be a band, so it uses `mid` — the central assumption,
which is the observed TVL. `low` would score every position pessimistically and `high`
optimistically; `mid` is the only edge that corresponds to a measurement rather than a
stress case.

This is pinned by a test that sets `low = 0`, `mid = 100`, `high = 1000` with costs of
200 and asserts the fee-covers-cost component scores exactly 15 — not 0 (low) and not
30 (high).

## `max` follows the weights

`max` is the sum of the configured weights, not a hardcoded 100. A test runs the same
summary under `{10, 10, 10, 10}` and asserts `max === 40`, so a config change reweights
the score without silently changing what the bands mean.

## Wiring into `simulate()`

`buildOutput` now assembles the summary once, then calls `computePositionHealth(summary,
input.config)` for `health`. The `health: null` placeholder and `scorePending` flag are
gone from `SimulateOutput`. The one existing test that asserted the placeholder was
updated to assert the real score: complete, four components, `total <= max`.

That is the only change to `simulate.ts` this session, as the contract required.

## Files: two sources, two tests

| File | Effective lines | Responsibility |
|---|---|---|
| `core/engine/score/components.ts` | 117 | the four scales, each its own function |
| `core/engine/score/position-health.ts` | 50 | assemble, sum, band, incomplete state |
| `tests/unit/engine/score/components.test.ts` | 37 tests | every scale pinned at ends and midpoints |
| `tests/unit/engine/score/position-health.test.ts` | 24 tests | aggregate, bands, incomplete, mid fee, max |

**Deviation from the prompt.** The contract names three files and one test
(`tests/unit/score/position-health.test.ts`). The mirror rule and `check:arch` require a
test per source file and the deeper path
(`core/engine/score/x.ts` → `tests/unit/engine/score/x.test.ts`), so there are two
sources and two tests. The checker was not relaxed; the prompt's flatter path is
overridden, as it has been every session since the rule was adopted.

## Sabotage checks

One file per script, backup restored in the same command, markers asserted zero after.

`components.ts`:

| Sabotage | Tests failed |
|---|---|
| Null time-in-range no longer sets `isMissing` | **2** |
| `costs === 0` scores zero instead of full | **1** |
| Drawdown ignores the IL scale | **1** |
| Empty cost comparison awards full marks | **2** |

`position-health.ts`:

| Sabotage | Tests failed |
|---|---|
| `incomplete` band ignored | **2** |
| Fee-covers-cost uses `low` instead of `mid` | **2** |
| `max` hardcoded to 100 | **2** |

The `incomplete` sabotage is the one that matters most: removing the guard lets a
partial total read as `safe` or `borderline`, which is exactly the failure the whole
incomplete state exists to prevent.

## Verification

```
lint        clean
typecheck   clean
test        933 passed (48 files)   — 872 before this session
check:arch  layer purity 51 files / file size 116 files, largest 322 /
            test coverage 44 source files, 38 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```

## Test 9

Not applicable: `computePositionHealth` and the four components are pure. They read only
their arguments, write nothing, and return a fresh object. `simulate`'s purity was
established in session 13.
