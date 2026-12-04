# Session 28 — The period is the axis

## What changed, and why

Session 27 replaced the width curve with a **width × window heatmap**. It was a real
improvement: it added the axis the curve was missing, and it made "no width survives every
period" sayable. But it made an assumption nobody had tested — that the grid has *two*
interesting axes.

It has one. Measured across all five fee-tier pools on the committed snapshots, the **width
axis is monotone in every single row**:

| Pool | ±1% | ±2% | ±3% | ±5% | ±7% | ±10% | ±15% | ±20% | ±30% | ±50% | ±99% |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MU / USDC | 0% | 20% | 43% | 62% | 72% | 82% | 87% | 87% | 89% | 89% | 89% |
| Raydium SOL/USDC | 12% | 22% | 36% | 51% | 60% | 68% | 82% | 84% | 96% | 100% | 100% |
| Orca SOL/USDC | 23% | 47% | 58% | 70% | 76% | 84% | 87% | 91% | 100% | 100% | 100% |
| SKHY / USDC | 0% | 12% | 29% | 54% | 69% | 72% | 80% | 91% | 96% | 96% | 97% |
| SPCX / USDC | 0% | 2% | 11% | 22% | 26% | 33% | 37% | 38% | 41% | 43% | 49% |

All 55 numbers are non-decreasing left to right. Eleven columns of one gradient can only say
"wider", and the product refuses to say "wider" because the model has no capital-efficiency
term. So the picture was spending 11 of its 16 columns on a claim it was not allowed to make.

The **period** axis is the opposite. At ±15% on Raydium the profile runs **94 → 88 → 83 → 82 →
96**. It dips, and the dip is at 60 days — which is the worst period on three of the five
pools, and never the shortest or the longest. That is structure a reader can be wrong about,
because they will live through one period rather than the average of five.

So: **the width became a `<select>` and the period became the x axis.** The grid is still
computed in full and exhaustively; the selector's numbers still come from it. Only the
presentation changed.

## The screen, as decisions

**The grid is unchanged.** `assembleGrid`, `computeRow`, `narrowestRobust` and the engine are
untouched. No `resultHash` moved, no fixture changed, no memo invalidated. This was a
presentation change and it is provable as one.

**A new core module reads the grid down the period axis.** `core/format/period-profile.ts`
returns `PeriodProfile` for one width: one point per configured period, plus `worst`, `best`,
`measured` and `spreadPct`. The screen's claim lives in `core/`, not in a `.tsx`, so it is
testable without React — the same rule the rest of `core/format` follows.

**The vertical axis is fixed at 0–100%, never fitted to the data.** A fitted axis would make
the 96%→98% stretch on MU fill the chart and look as dramatic as a profile that fell 80
points, and two pools could not be compared across screenshots.

**A gap in the profile splits the line.** `segments()` returns runs of consecutive measured
points and each run is its own `<path>`. An unmeasured period is a hollow dashed ring on the
plot floor with an em dash and a reason in the readout — never a zero. Drawing through a gap
would invent a collapse to zero and back, which is the most alarming shape the chart can
produce and the least true.

**The verdict prints a figure when nothing cleared the target.** "No width held up" alone
makes a grid that reached 49% indistinguishable from one that reached 3%. On SPCX the sentence
now reads: *"The highest worst-period share was 49% at ±99%."*

**Only the horizontal arrow keys move the selection.** The chart has one axis; `ArrowUp` and
`ArrowDown` are left to the browser so they scroll the page as usual. Swallowing them would
leave a reader believing the chart had responded.

**Selecting a new width clears the period selection.** The readout describes a period on a
line; keeping it across a width change would leave it describing a period the reader did not
choose on a line they did not pick.

**`survival-band.ts` and its test were deleted.** The five-band colour system existed only to
tint heatmap cells. With no cells there is no band, and an orphaned module that looks
load-bearing is worse than no module. The `--chart-band-0..4` tokens went with it.

## Defects found, all by tests, measurement, or the screenshot

| Defect | Found by | Fix |
|---|---|---|
| The width axis was monotone on every pool — the heatmap's premise was false | Measuring all five pools before designing | Demote width to a selector, promote period to the axis |
| `ProfileMarks.Point` was 44 lines | `eslint` `max-lines-per-function` | Extracted `MissingPoint` |
| The verdict's figure was asserted document-wide, so it passed with the figure deleted | **Sabotage pass** | Assert on the `.stability__verdict` element |
| The test's expected figure was 58% when the real value is 50% | The tightened assertion | Corrected to the measured value |
| `survivalY` axis-fitted assertion was written backwards | `profile-geometry.test.ts` | Asserted the points stay in the top tenth |
| **The target label collided with the first point's value** at ±10% on Raydium | **Reading the captured screenshot** | Moved the label to the right edge, below the rule |
| **The profile summary printed twice** — once in the headline, once under the chart | **Reading the captured screenshot** | `ownWidthNote` returns `null` when the drawn width is the reader's own |

The last two are the ones no test caught and no arithmetic check could have caught. Both are
correct in the DOM and wrong on screen: the collision is two `<text>` elements at overlapping
coordinates, and the duplication is two identical sentences in two correct places. A render
test asserts that each element exists; only looking at the picture shows they are on top of
each other.

The duplication also produced a better rule than a layout fix: the card opens on the reader's
own width, so the reading under the chart already describes it. Repeating it in the headline
states one measurement twice, a screen apart, which reads as two measurements that happen to
agree. The headline sentence now appears only once the selector has moved away — which is the
one situation where it carries information the rest of the card does not.

The fifth row is worth keeping too: a loose assertion had been **passing on an unrelated
match in the same document**. The sabotage pass is what surfaced it, which is exactly what the
sabotage pass is for.

## Sabotage checks

Each case patches one real source file by exact anchor replacement, runs the affected test
files, records how many go red, and restores the file in a `finally`.

| Sabotage | File | Tests failed |
|---|---|---|
| `survivalY` fits the axis to the data | `profile-geometry.ts` | **4** |
| `segments` draws through a gap | `profile-geometry.ts` | **4** |
| `extreme` lets a `null` become the worst period | `period-profile.ts` | **1** |
| `stabilityVerdict` omits the figure when nothing cleared | `stability-copy.ts` | **2** |
| `stepSlot` swallows the vertical arrow keys | `profile-keys.ts` | **1** |

## Verification

```
typecheck     tsc --noEmit                                    clean
lint          eslint .                                        clean
test          2783 tests / 193 files                          passed
check:arch    layer purity 191 files / file size 472 files /
              test coverage 107 source files, 91 tested, 16 exempt (types)
check:guards  13 guards held, 5 controls clean
build         264 modules
build:engine  dist/engine.mjs 30.51 kB
verify        tests/fixtures/receipt-sample.json               MATCH
```

## Open, unchanged by this session

- No git remote; the public repo still has to be created.
- Vercel deploy not performed; screenshots must be re-captured from the live URL.
- `docs/gates.json` absent until `npm run gates -- --run`.
- `scripts/stamp.mjs` not run; no on-chain memo.
- `LICENSE` skipped per the owner's answer.
- Three-minute video not recorded.
