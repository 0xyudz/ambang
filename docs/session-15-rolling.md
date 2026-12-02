# Session 15 — rolling entry distribution

## What this answers

One backtest is a story. A distribution is evidence. "This range worked if you
entered on 3 March" says nothing; "it worked for 187 of 187 possible 30-day entry
dates, and the fifth-percentile path still lost money" is a claim a judge can weigh.

That is also the honest counter to APR: APR is one number from one path, this is the
spread of every path that was available.

## The measured distribution

Raydium SOL/USDC, the committed snapshot, 216 candles, 30-day horizon, `widthPct` 10,
$1,000, costs included:

| | |
|---|---|
| Candle count | 216 |
| Possible 30-day entry dates | **187** (216 − 30 + 1) |
| Outcomes simulated | 187 |
| Failures | **0** |
| Win rate | 0.716578 |
| Median net | 101.290076 |
| p5 net | **−71.883172** |
| p95 net | 298.685915 |
| Worst | −137.544504 |
| Best | 459.270379 |

The first entry, pinned in `outcomes.test.ts`, nets **156.811335** (15.68%) over its
30-day window with 2 range exits and time-in-range 0.797265.

The number the page should lead with is **p5, not the median**. The fifth-percentile
path loses money on a range that is profitable on average, and a summary that showed
only the median would hide that. `outcomes.test.ts` asserts `p5 < 0` explicitly so the
fact cannot be quietly lost.

Zero failures is itself a measured result, and it has a cause: bounds are built from
the **entry price** (session 13), so the entry is always inside its own range and
`concentratedIl` never rejects a clean window. On clean data there is nothing to fail.

## Files: three sources, three tests

| File | Effective lines | Responsibility |
|---|---|---|
| `core/engine/rolling/entry-dates.ts` | 34 | which entry dates the snapshot supports |
| `core/engine/rolling/outcomes.ts` | 79 | one simulation per entry, failures collected with reasons |
| `core/engine/rolling/percentiles.ts` | 49 | win rate, median, p5, p95, worst, best |
| `tests/unit/engine/rolling/entry-dates.test.ts` | 17 tests | window arithmetic |
| `tests/unit/engine/rolling/outcomes.test.ts` | 18 tests | measured distribution + failure accounting |
| `tests/unit/engine/rolling/percentiles.test.ts` | 24 tests | interpolation arithmetic, synthetic by design |

**Path deviation.** The contract names `tests/unit/rolling/percentiles.test.ts` and
three source files with no `outcomes`/`entry-dates` tests at all. The mirror rule
(`core/engine/rolling/x.ts` → `tests/unit/engine/rolling/x.test.ts`) and
`check:arch`'s `expectedTestPath` require the deeper path and require a test per
source file. The checker was not relaxed; the prompt's flatter path is overridden, as
it has been every session since the rule was adopted.

## The horizon rule, and the off-by-one it avoids

The prose says "every candle that has at least `horizonDays` candles **after** it".
Taken literally that needs `horizonDays + 1` candles and excludes the entry from its
own horizon.

`computeOutcomes` slices `[entry, entry + horizonDays)` — the window **includes** the
entry candle, and it is the entry candle's close that becomes the entry price. Handing
`simulate` a 31-candle window with `lookbackDays: 30` would make it slice the last 30
and drop the entry entirely: the position would open on day 1 and every sample in the
distribution would be shifted.

So the rule is the one the window itself needs: `index + horizonDays <= candles.length`.
That yields 187 dates from 216 candles, and `outcomes.test.ts` pins the count.

## Failures cluster — measured, not assumed

A separate synthetic block puts one zero-price candle at index 5 of a 40-candle series
with a 10-day horizon. The first expectation was **one** failure. The run produced
**six**.

The reason is structural: a zero close poisons **every window that contains it**, not
only the window that starts on it, because every daily row in every window is valued
against that candle. Entries 0..4 fail in the daily row
(`priceNow must be a positive finite number`); entry 5 fails earlier, at
`computeBounds` (`spot must be a positive finite number`).

This is exactly the clustering the module comment warns about, now demonstrated rather
than asserted. A failing entry is not noise to drop — it is concentrated in the periods
where a range is most likely to break, which is precisely when dropping it would bias
the distribution upward. So failures are returned with their reasons, and `count` is
kept separate from `failures` so a 25-sample summary cannot be read as a 31-sample one.

## Caller mistakes throw; market outcomes are collected

Two kinds of bad entry, deliberately not conflated:

- **Caller mistake** — an entry date with no full window, or a non-positive horizon.
  Throws before any simulation runs. The date should have come from
  `enumerateEntryDates`, so counting it as a failure would hide a bug behind a
  plausible-looking number.
- **Market outcome** — a window that exists but that `simulate` refuses. Collected with
  its reason.

## The percentile method is named

Ranks are interpolated linearly: `h = (n − 1) * p`, then `sorted[floor(h)]` blended
toward `sorted[ceil(h)]` by the fractional part. This is NumPy's default
`percentile(..., method="linear")`, R's `quantile(type = 7)`, and Excel's
`PERCENTILE.INC`; all three agree on every value. The test pins a hand-computed case
(1..100 gives median 50.5, p5 5.95, p95 95.05) rather than trusting any of them.

Nearest-rank was rejected: on 100 samples it answers "the 5th value" and throws away
that the 5th and 6th are both plausible.

**Empty is null, not zero.** A distribution over zero samples has no median, no p5 and
no win rate. Typing them `number` would force a `0` that renders as a real measurement;
they are `number | null` so the UI must draw an em dash.

**Zero is not a win.** `winRate` counts `netUsd > 0`. Breaking even is not winning.

## Sabotage checks

One file per script, backup restored in the same command, markers asserted zero after.

| Sabotage | File | Tests failed |
|---|---|---|
| Nearest-rank instead of linear interpolation | `percentiles.ts` | **5** |
| Zero counts as a win (`>= 0`) | `percentiles.ts` | **3** |
| Empty returns zeros instead of nulls | `percentiles.ts` | **1** |
| Off-by-one horizon (`<` instead of `<=`) | `entry-dates.ts` | **5** |
| Failures silently dropped | `outcomes.ts` | **3** |
| Horizon not applied (`lookbackDays` not overridden) | `outcomes.ts` | **10** |

The horizon sabotage is the loudest, and correctly so: without the override the base
`lookbackDays: 90` leaks into every window and all 187 samples become the 90-day
simulation, which is why 10 tests fail rather than one.

## Verification

```
lint        clean
typecheck   clean
test        872 passed (46 files)   — 813 before this session
check:arch  layer purity 49 files / file size 112 files, largest 322 /
            test coverage 42 source files, 36 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```

## Test 9

Not applicable: `enumerateEntryDates`, `computeOutcomes` and `summarizeOutcomes` are
pure, and the purity of `simulate` was established in session 13. Purity is still
asserted directly — `enumerateEntryDates` and `computeOutcomes` do not mutate the candle
series, and `summarizeOutcomes` does not mutate the caller's outcome order.
