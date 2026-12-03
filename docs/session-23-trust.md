# Session 23 — Methodology page and live judge lab

## What shipped

Two screens whose only job is to be checkable.

```
#/methodology    what the engine computes, assumes, refuses, and cannot do
#/judge-lab      six claims, one button, six live numbers
```

The methodology page is prose and arithmetic: six formulas in the order the
computation runs, a table of assumptions with *why* and *what if it is wrong*, three
explicit refusals, four counts scanned from the repository, the data attribution, and
a limitations list. The judge lab runs the real engine against the committed
snapshots and prints what it produced, what that was compared against, and how long
it took.

Neither screen takes a query. They describe the product, not a position.

## The judge lab, measured

Real output from the production bundle, Chromium, `#/judge-lab`:

```
Ready. 2 committed snapshots loaded.   ->   6 of 6 passed in 83.7 ms.
✓ Impermanent loss, constant product, k = 2
    -5.72%  |  expected -5.72%                             18.9 ms
✓ Impermanent loss, CLMM wide range, converges to constant product
    -1.61%  |  expected -1.61%                              0.7 ms
✓ Fee is exactly zero when every day is out of range
    exactly 0  |  expected exactly 0                        1.2 ms
✓ Costs flip the sign of net
    +$8.96 → -$15.51  |  expected positive without costs, non-positive with them
                                                           35.3 ms
✓ Snapshot hash matches the committed file
    sha256:cf751e6a738c…4e88fc  |  expected sha256:cf751e6a738c…4e88fc
                                                           17.9 ms
✓ Recomputation produces the same result hash
    sha256:161efb66e896…634682  |  expected sha256:161efb66e896…634682
                                                            9.7 ms
skipped: USDT / USDC (4sC7TFsm…) has no known fee tier.
```

Before the click: zero rows, no pass count, no elapsed time, no hash. The elapsed
column is the part a screenshot of precomputed answers could not fake, which is why
the checks run on the click rather than in a `useMemo` on mount.

## PancakeSwap is dropped, with a reason

`config/config.json` records no `dexDefaults` entry for `pancakeswap-v3-solana`, so
`defaultPosition` returns `null` and the lab cannot build a position. That is the
product working as designed — asking rather than inventing a fee — and it means the
lab covers 2 of 3 committed snapshots.

The page says so instead of quietly checking fewer. `useJudgeTargets` keeps a
`skipped` list with the reason, and the render test asserts the line is present. The
first draft of my own test fixture asserted all three targets and crashed on import
with `No resolvable fee tier for 4sC7TFsm…` — the fixture was wrong, not the code.

## Three real defects the tests found

### Check 2 was red on the real data, and the tolerance was right

The convergence check compared a ±10⁶ range against the constant-product value with a
10⁻⁵ tolerance. Measured on the committed Raydium snapshot the gap was
**1.61×10⁻⁵** — red.

The residual falls as `1/√F`, not `1/F`, because the concentrated value function is
written in terms of the square roots of the bounds. Widening the range by `F` only
shrinks the truncation error by `√F`:

| factor | gap | relative |
|---|---|---|
| 10² | 1.79×10⁻³ | 1.1×10⁻¹ |
| 10⁴ | 1.63×10⁻⁴ | 1.0×10⁻² |
| 10⁶ | **1.61×10⁻⁵** | 1.0×10⁻³ |
| 10⁷ | 5.09×10⁻⁶ | 3.2×10⁻⁴ |
| 10⁸ | **1.61×10⁻⁶** | 1.0×10⁻⁴ |

The factor had been chosen against a rate that does not hold. **The factor moved to
10⁸; the tolerance stayed at 10⁻⁵.** Loosening a tolerance to make a row green is the
failure mode this page exists to argue against, so the number that changed was the one
that was wrong about the maths.

### Check 3 printed `+$0.00` for a claim about exactness

The check asserts `total === 0`, not `< 1e-9`: a residue would let a position that
never earned anything clear a `fee > 0` test and render as `$0.00` while being a lie.
But the row then displayed `formatUsdSigned(total)`, which prints `+$0.00` for a
residue of `1e-18` as readily as for a true zero — the display could not show the
thing the check was proving.

The row now shows the value its comparison actually reads:

```
actual    exactly 0
expected  exactly 0
```

`check-fee.test.ts` asserts both the raw float (`toBe(0)`, plus `Object.is(total, -0)
=== false`) and that the row does not print a dollar sign. A positive control runs the
same series against a range that does contain it and asserts the total is `> 0`, so
the zero cannot be a constant.

### Check 6 went red showing two identical hashes

With a deliberately broken hasher the row failed — and printed the same digest in both
the actual and expected columns, because `verifyResult` checks two things: the
snapshot still hashes to its recorded digest, *and* recomputation reproduces the
receipt's `resultHash`. A wrong hasher moves both hashes together, so the result-hash
pair agrees while the snapshot no longer does. The row was reporting the dimension that
had not failed.

`verdict()` now branches: a result-hash mismatch shows the two hashes, a snapshot
mismatch names the snapshot.

```
actual    snapshot hash mismatch
expected  a snapshot matching its recorded hash
```

This was caught by asserting `actual !== expected` on a red row, which is a strange
thing to require until you see a red row where they are equal.

## The price axis had to be logarithmic

The CLMM figure draws the position value against price, with the held value as a
straight line, and the vertical gap between them is impermanent loss. The figure's
whole claim is that gap.

Impermanent loss is a function of the price **ratio**: a 2× move and a 0.5× move lose
exactly the same amount. On a linear axis the 2× move sits three times further right
of the entry than the 0.5× move sits left of it, so the drawing showed a large loss on
one side and a small one on the other while the formula printed above it said they were
equal. **The picture argued against the sentence.**

`core/format/log-scale.ts` adds `logScaleOf` and `geometricTicks`, and
`figureScales` now builds `x` from the former. The entry price lands in the middle of
the plot and the two moves are equidistant, which is the property the formula is built
on and now the property the reader can see.

`geometricTicks` labels 1/2/5 × a power of ten — `$0.50`, `$1.00`, `$2.00` — which is
the right grid for a multiplicative axis and is not what `niceTicks` produces.

### The price axis printed four ticks as `$1, $1, $2, $2`

Found by looking at the rendered page, not by the suite. `formatUsdCompact` rounds to
whole dollars below $1,000, which is correct for a value axis (`$412`, `$600`) and
wrong for a price axis: on a `$0.50–$2.00` domain it collapsed four distinct ticks into
two labels, and printed **both range bounds as `$1`**. Two different prices wearing one
label is the one thing an axis must never do.

`formatUsdPrice` picks its decimals from the magnitude — two above $0.1, three below —
and fixes them per magnitude so `$1.10` does not print as `$1.1`. `formatUsdCompact`
keeps its job on value axes.

The render test asserts the labels are **distinct**, not merely present:

```ts
const labels = [...figure.matchAll(/text-anchor="middle">([^<]+)</g)].map((m) => m[1]);
expect(new Set(labels).size).toBe(labels.length);
```

## Published counts are scanned, not typed

`app/src/state/build-facts.ts` is generated by `npm run facts` from
`scripts/lib/facts-scan.mjs`, and the page prints it verbatim. `build-facts.test.ts`
re-runs the scan and compares, so a seventh clamp landing without the page being
regenerated fails the suite.

That mechanism fired four times during this session: adding a module moved
`coreModules` from 49 to 50, and adding test files moved `testFiles` from 113 to 118.

**Test *cases* are deliberately not published.** Vitest reports 1891 while a regex over
`it(` counts fewer, because `describe.each` expands one table into many cases that
appear once in the source. A count that cannot be derived exactly is a count that will
eventually be published wrong, so the page reports test **files** — which a directory
walk counts exactly — and says so in `CASE_COUNT_NOTE`.

## Gate facts are quoted, not remembered

`GATE_FACTS` holds five numbers from `docs/gates.md`, and `gate-facts.test.ts` reads
the markdown and asserts each figure appears in the sentence that states it. The
document is prose, so the assertion is textual rather than a table parse: the claim is
that the page and the prose agree, not that markdown can be re-read.

The fee-tier row quotes the measured failure exactly — **0 of 12** pools across **7**
DEXes — and says "typical tier for the venue" rather than "DEX default", because no
venue here publishes one tier for all pools.

## Modules

| File | Claim |
|---|---|
| `core/format/log-scale.ts` | `logScaleOf`, `geometricTicks` — a multiplicative axis |
| `scripts/lib/facts-scan.mjs` | the counts, read off the repository |
| `scripts/facts.mjs` | writes `build-facts.ts`; no timestamp, so bytes are stable |
| `pages/methodology/formulas.ts` | the six, in the order of the computation |
| `pages/methodology/formula-il.ts` | constant product and concentrated IL |
| `pages/methodology/formula-fee.ts` | fee revenue and the cost model |
| `pages/methodology/formula-range.ts` | `fractionFormula`, `scoreFormula(weights)` |
| `pages/methodology/assumptions-table.ts` | data rows, then model rows |
| `pages/methodology/limitation-list.ts` | data limits, model limits, `noPrediction` |
| `pages/methodology/gate-facts.ts` | the five measured Phase 0 figures |
| `pages/methodology/fact-rows.ts` | each count with the command that reproduces it |
| `pages/methodology/curve-points.ts` | the figure's two curves, as arithmetic |
| `pages/methodology/figure-scale.ts` | `x` logarithmic, `y` linear and inverted |
| `pages/judge-lab/check-types.ts` | `JudgeTarget`, `CheckOutcome`, `cannotRun` |
| `pages/judge-lab/check-il.ts` | checks 1 and 2 |
| `pages/judge-lab/check-fee.ts` | checks 3 and 4 |
| `pages/judge-lab/check-hash.ts` | checks 5 and 6 |
| `pages/judge-lab/checks.ts` | `JUDGE_CHECKS`, `runLab`, per-row timing |
| `pages/judge-lab/lab-copy.ts` | `buttonLabel`, `summaryText` |
| `pages/judge-lab/LabView.tsx` | the render, with no state |

## Decisions worth naming

**The button exists because a screenshot cannot show a time.** Running the checks on
mount would be faster and would make the page's claim unfalsifiable. Six rows appearing
on a click, each with its own elapsed milliseconds, is a computation the reader caused.

**One button, not six.** Six rows that appear together are one claim — the engine is
right about six things. Per-check buttons would invite the reading that the greens are
independent evidence rather than a single demonstration.

**A thrown check is still a row.** `runLab` wraps each `run` and turns the exception's
own message into the row's detail. A page that showed nothing because one assertion hit
an edge case would be worse than one showing five greens and one red with the message.
`checks.test.ts` throws from the hasher and asserts four greens, two reds, and the
message verbatim.

**`cannotRun` is shared.** A check with no snapshot returns `actual: "—"`,
`expected: "a committed snapshot to check"`, and a sentence. A check that reported
`passed: false` with a dash and no sentence would be indistinguishable from one that
measured a wrong value.

**Check 4 searches; it does not look up.** The brief asks for a real pool and width
where costs flip the sign. A remembered `widthPct: 2` would still be green if the
engine changed underneath it. `flipsFor` walks the whole width range twice — once
without costs, once with — and `firstFlip` takes the first real case. If none exists
the row says `actual: "no such case"` and **fails**, because a pass with nothing
demonstrated is a claim nobody measured.

The test proves the search is a search by shrinking the window to `20..21`, where the
known flip is outside it, and asserting the refusal.

**The flip is specific.** On the committed snapshots exactly one width flips, at a 2%
half-width on Raydium, and only for Raydium: Orca has zero flips across its whole range
and PancakeSwap is not checked. Widths 1 and 3 do not flip, and the test asserts that —
a row reporting width 2 for a flip that happened anywhere would be reporting a case that
does not exist.

**`Hasher` stays synchronous.** `crypto.subtle.digest` is async, and `Hasher` is called
inside pure functions (`buildReceipt`, `verifyResult`). Widening the type to accept a
promise would make the engine, the receipt builder, the verifier and the whole suite
async to satisfy one screen. The pure-TS `core/hash/sha256.ts` is the same function
`scripts/verify.mjs` bundles into `dist/engine.mjs`, so the hash on the page is the hash
a judge's terminal prints.

**Check 6 goes through `verifyResult` rather than rebuilding the hash itself.** That is
the use case the printed verify command runs. If the row is green, the terminal command is
green, and there is no second implementation to drift.

**The entry-centred assumption is in the table.** The range is centred on the first
close of the window, not on today's price — the most surprising decision in the engine
and the one a reader is most likely to have assumed the opposite of. It was dropped
accidentally during a file split and restored as `entryAssumption()`, with a test that
asserts the wording.

**Two assumption rows contradict the brief where the brief is wrong.** The CLMM share is
called *conservative, not an upper bound* (`reserve_in_usd` includes idle capital, so
dividing by it understates the share), and history is called *shallow* rather than
multi-year. The page agrees with the engine, not with the document that commissioned it.

**The score formula interpolates the configured weights.** A test changes the weights,
asserts the published text changes, and asserts the `(max N)` total moves with them — so
the page cannot go stale the moment a weight moves.

## Verification

```
lint         eslint app scripts core                         clean
typecheck    tsc --noEmit                                    clean
test         vitest run                    1891 tests / 118 files passed
check:arch   layer purity 124 files / file size 314 files, largest 322 /
             test coverage 64 source files, 58 tested, 6 exempt (types)
check:guards 13 guards held, 5 controls clean
build        199 modules
             dist/index.html                 0.55 kB │ gzip:   0.35 kB
             dist/assets/index-CuK0dN_l.css 24.23 kB │ gzip:   4.62 kB
             dist/assets/index-Du156KQz.js 357.59 kB │ gzip: 110.97 kB
             dist/engine.mjs preserved, dist/data 5 files
```

The CSS shrank by 0.09 kB between the first and last build of this session: the
`Placeholder` component was deleted when the last two screens stopped being
placeholders, and its `.placeholder h1`, `.placeholder p` and `.placeholder__note`
rules were left behind. Dead CSS does not fail any gate — it is invisible to the
typechecker, the linter, the arch scan and the suite — so it was found by grepping
the stylesheet for the name of the component that no longer exists.

Session 23 added 16 test files and 280 tests over the session-22 baseline of 102 files
/ 1611 tests.

## Sabotage checks

Ten cases, each patching one real source file by exact anchor replacement with a
match-count assertion, backup restored in the same command, zero leftover `__bk` files.
All ten killed.

| Sabotage | File | Result |
|---|---|---|
| Price axis goes back to linear | `figure-scale.ts` | **KILL** |
| Price axis prints whole dollars again | `figure-axes.tsx` | **KILL** |
| Convergence factor back to 10⁶ | `check-il.ts` | **KILL** |
| Check 4 looks up a remembered width | `check-fee.ts` | **KILL** |
| Fee row rounds zero and residue alike | `check-fee.ts` | **KILL** |
| A thrown check takes the lab down | `checks.ts` | **KILL** |
| Snapshot mismatch prints two equal hashes | `check-hash.ts` | **KILL** |
| Summary prints a pass count before a run | `lab-copy.ts` | **KILL** |
| Published counts typed by hand | `build-facts.ts` | **KILL** |
| Geometric ticks use 1/3/7 factors | `log-scale.ts` | **KILL** |

The first attempt at the last case was a **no-op**: replacing `[1,2,5]` with
`[1,2,5,10,20,50]` changes nothing, because `10/20/50 × 10ⁿ` are duplicates of
`1/2/5 × 10ⁿ⁺¹`. It survived the suite for the right reason — the code was unchanged —
and was replaced with `[1,3,7]`, which is a real change.

## Browser check — `vite preview`, production bundle

Chromium, both screens driven through the real UI. Zero console errors, zero page
errors.

```
#/judge-lab
heading           Judge lab
button            Run the six checks -> Run again
summary           Ready. 2 committed snapshots loaded. -> 6 of 6 passed in 83.7 ms.
rows before/after 0 -> 6
marks             ✓ ✓ ✓ ✓ ✓ ✓
times             18.9 ms  0.7 ms  1.2 ms  35.3 ms  17.9 ms  9.7 ms
skipped           USDT / USDC (4sC7TFsm…) has no known fee tier.
values            -5.72% | -1.61% | exactly 0 | +$8.96 → -$15.51
                  sha256:cf751e6a738c…4e88fc | sha256:161efb66e896…634682
console errors    0
page errors       0

#/methodology
heading           Methodology
sections          What Ambang computes | What Ambang assumes | What Ambang does not do |
                  How big it is | Where the data comes from | What Ambang cannot do
figure            866x410 viewBox 0 0 760 360
paths             2
price axis        $0.50  $1.00  $2.00        <- distinct, the defect above
value axis        $600  $800  $1 K  $1.2 K  $1.4 K
tables            1 (7 assumption rows)
fact rows         4
errors            console 0, page 0
```

The zero-rows-before-the-click assertion is the one that matters most: it is the
difference between a page that computes and a page that displays.

## Not done here

The result card still does not link to the two chart screens or to the methodology
page. That is session 24, with the delivery work.
