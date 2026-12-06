# Phase 3 findings — what re-measuring changed, and one bug it exposed

**Status:** Phase 3 complete. All gates green. One product-level defect found and fixed
in the copy layer, hash-neutrally. No engine arithmetic changed, no `resultHash` moved.

**Date:** 2026-12-05

---

## 1. Why the literals had to move

The tapes in `data/tapes/` were rebuilt at schema version 2 to carry the A1 price
orientation and A2 day-boundary fixes. Every figure derived from them therefore had to
be re-measured. The rule applied throughout was that a changed number needs a **named
cause**, not a new baseline.

Each delta below was verified by rebuilding the histogram from freshly fetched rows
under both the old and the new rule, and confirming that each rule reproduces its own
committed file exactly. That turns "the number changed" into "the number changed because
the pricing rule changed".

### Orca ±30% measured fee: `$5.4947` → `$10.9869`

| | v1 | v2 |
|---|---|---|
| tape volume | $152,881,473.73 | $152,855,368.36 |
| buckets | 9,914 | 1,217 |
| in-band volume | $39,055,197.69 | $78,092,340.29 |
| in-band share | 25.55% | 51.09% |
| volume below the candle low | **50.54%** | **0.00%** |

In v1, 50.54% of the volume — $77.26 M — was priced with the **quote** token's USD
price and formed a cluster near `$1.00`, far below the band's `$66.91` floor, so it
contributed nothing. Base-normalised, that same volume is priced in SOL and lands
inside the band. In-band volume rose by a factor of **1.9995**; the measured fee
doubled for the same reason. Bucket count collapsed because two price scales became one.

### PancakeSwap pages/trades: `8 / 2,397` → `9 / 2,403`

The recorder now sends `include_anomalous=true` (A3), reaching 6 flagged rows the
default request never returns. They carry $2.00 of volume, so the day total is
unchanged to the cent, but the row and page counts are not.

### PancakeSwap ±1% measured fee: `$1.0481` → `$1.1299`

Same cause as Orca, but subtler, because both tokens here trade near `$1.00`. 48.85% of
the volume ($491,818) was priced at the quote token's USD price. Across the buy rows,
v1's price sat on average **+0.17% above** the true base price, and above it on 979 of
1,193 rows. The ±1% band's upper edge is `1.004744`, so v1 pushed those buys just over
the edge and dropped them. Re-priced, they belong inside: in-band volume goes
`$922,278` → `$994,220` while the day total holds at `$1,006,864.28`.

**This was not assumed.** Re-fetching the day and rebuilding under both rules
reproduced the committed figures exactly (`$922,278.27` and `$994,219.67`). My first
draft of this explanation blamed per-row volume instability; that was wrong, and the
rebuild disproved it — the two files share the same 2,397 used rows and the same day
total.

---

## 2. The bug the re-measurement exposed

`feeGapVerdictLine` printed **"the model overcharged on this day"** whenever
`ratio < 1`. With a prefix tape that verdict is unsound, and on the Orca case it is
backwards.

```
measured floor  = $10.9869     from 69.36% of the day
normalised      = $15.8404
model charged   = $15.3942
ratio printed   = 0.7137       -> "the model overcharged"
actual          = model is 2.82% LOW -> it undercharged, slightly
```

The arithmetic is not wrong; the *inference* is. `ratio = measured / estimated` and
`measured` is a floor when the tape is incomplete, so:

| ratio | what the floor proves |
|---|---|
| `> 1` | the model undercharged — the truth is at least this much larger |
| `< 1` | **nothing** — the truth could be `0.71×` or `3×` the model's figure |

A floor below the model's figure is consistent with either direction. The prefix, not
the measurement, was deciding the verdict.

This is the same defect class as A22 (a ratio printed as if it meant something the data
cannot support) and A5 (a label asserting a direction the arithmetic does not back). It
is also precisely what Phase 3 was asked to check: *"ensure invalid results are never
displayed as valid."*

### The fix

`core/format/fee-audit-copy.ts` now splits the verdict four ways:

- `ratio === null`, no volume in band → the two agree
- `ratio === null`, volume in band → the model undercharged
- within tolerance of 1 → the two agree, and that is a result
- `ratio > 1` → the model undercharged (provable from a floor)
- `ratio < 1`, tape complete → the model overcharged (a measurement, not a floor)
- `ratio < 1`, tape incomplete → **the direction is not established**, with the
  coverage named so the non-answer is checkable

### Why this cost no hash

The verdict is a format string rendered *from* `result`, not part of it. `resultHash`
covers `engineVersion, snapshotHash, params, result`; `core/format/` is downstream of
all four. Verified after the change:

```
npm run verify -- tests/fixtures/receipt-sample.json
resultHash  stored   sha256:c7ade67e…bbd5b2
            computed sha256:c7ade67e…bbd5b2
MATCH
```

---

## 3. A docstring claim that is no longer reproducible

`core/engine/fees/measured-fee.ts` claimed, as a measured example, that at Orca ±1% the
model charged nothing while "1.81% of the recorded tape's volume — $2.77 M of a
$152.9 M prefix — traded *inside* it". On the v2 tape that is **false**: the ±1% band
around the real entry price contains **no volume at all** ($0.00), because the entry
was 95.59 and the day traded between 62.25 and 71.51. The figure was an artefact of the
mis-oriented v1 tape, where quote-priced volume sat near `$1.00` and could fall inside a
band drawn for a completely different asset.

I scanned 24 band centres and widths and found **zero** cases where the model charges
nothing while the v2 tape shows volume in band. That is structural, not coincidental: if
the model's fraction is zero then no price in the candle's `[low, high]` is in the band,
and every recorded trade price lies inside `[low, high]` — verified, 0.00% of volume on
both tapes falls outside its own candle span. The `ratio === null` branch is therefore
unreachable on internally consistent data, and is kept as a guard rather than as a
demonstrated case.

The docstring now uses the PancakeSwap ±1% case instead, which is real and measured:
the model's fraction was **0.6793** while **98.74%** of volume traded inside the band.

---

## 4. Coverage re-check after re-recording

| | Orca | PancakeSwap |
|---|---|---|
| coverage | 69.36% | 100.0367% |
| cause | `prefix` | `measurement-residue` |
| complete | `false` | `true` |
| excess | — | $369.13 |
| volume below candle low | 0.00% | 0.00% |
| volume above candle high | 0.00% | 0.00% |
| off-day rows excluded | 21 | 0 |
| anomalous rows excluded | 12 | 6 |

Orca's 69.36% is a **prefix** — the run stopped at the 400-page quota
(`config.quota.maxCallsPerRun`), not at an endpoint limit. PancakeSwap's excess is
**measurement residue** between two pipelines with zero off-day rows. Neither is
clamped.

The A22 conclusion is unchanged by the re-record: the two causes remain distinct, and
`tapeCoverage` still returns them as a discriminated union so `formatPct(null)` stays
unrepresentable.

---

## 5. Gate results

| gate | result |
|---|---|
| `vitest run` | **3,006 passed / 208 files** |
| `tsc --noEmit` | clean |
| `eslint .` | clean |
| `check:arch` | 216 files / 515 files / 119 sources, 102 tested, 17 exempt |
| `check:guards` | 13 held, 5 controls clean |
| `build` | 428.11 kB, gzip 132.21 kB |
| `build:engine` | 31.32 kB, gzip 7.85 kB |
| `verify receipt-sample.json` | **MATCH**, `sha256:c7ade67e…bbd5b2` |
| `facts` | 6 clamps, 4 layers, 89 core modules, 208 test files |

Baseline before this stage: 2,913 tests / 201 files. Now 3,006 / 208 — 93 new tests.

---

## 6. What is still open, and deliberately not done

- **A5/A6 and A24 remain unimplemented.** Both move `resultHash` and need approval;
  see `docs/migration-a5-a6-a24.md`. A24 additionally needs the unresolved-tier
  decision (§3.4) before it can be written.
- **The Orca tape is a permanent prefix** (`complete=false`, 400 pages, 120,000 trades).
  Every Orca measured figure is a floor, and the verdict line now says so instead of
  inferring a direction from it.
- **PancakeSwap has no resolvable fee tier** — `feeTier.dexDefaults` has no entry and
  both snapshots record `null`. Unchanged by this stage; it is A24's blocking decision.
