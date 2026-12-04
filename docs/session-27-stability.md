# Session 27 — The period you picked

> **Superseded in part by [session 28](session-28-period-profile.md).** The heatmap described
> here was replaced by a period-axis profile after measurement showed the width axis is
> monotone on every pool. The arithmetic in this document — the survival share, the worst
> period, the exhaustive grid, the separate `failures` count — is unchanged and still ships.
> The five-band colour system and the heatmap modules are gone.

## What changed, and why

Ambang's first screen answered **"is my range right?"** and the answer was a curve: net
result against width, one line with costs and one without. On all six committed pools that
curve rose monotonically. The screen could only ever say "wider", which is a fact about
range coverage and not advice, and the product had already promised not to give advice.

The pivot replaces it with a different question:

> **How much of this result is the period you picked?**

A width that earned 12% over the last 30 days may have earned it *because of those 30
days*. The stability grid re-runs the same position from **every starting point the
snapshot holds**, at five period lengths, and reports the share of starts that ended ahead
after costs. That is a property of the pool's history, not of the token, and it is
measurable with the data already committed.

The replacement is not a re-skin: F1–F8 all survive, and the curve screen's own arithmetic
is what the grid calls — one `simulate()` per window per width.

## The grid, as decisions

**Exhaustive, not sampled.** An earlier version simulated a fixed budget of starting points
per cell. The published `robustWidthPct` moved with the budget: ±30% → ±20% → ±15% on
Raydium and ±20% → ±15% on SKHY at budgets 20/40/60. A number that changes when the budget
changes is a property of the budget, so sampling was rejected as fabricated precision. The
exhaustive grid is about 1.4 s for 28,842 simulations on the largest snapshot — affordable,
so there was no reason to approximate.

**The cell value is a survival share, never a median.** The question is "how often did this
work", and a median net hides the tail. A zero is **not** a survival: the test is
`netUsd > 0` with costs included.

**The headline is the worst period, not the average.** An average across period lengths lets
a strong 7-day row carry a failing 120-day row. `robustWidthPct` is the **narrowest** width
whose *worst* period clears `survivalTarget` (0.8), and it is `null` when no width does.

**`robustWidthPct` is only published once every configured width has a row.** `assembleGrid`
checks completeness first, because a width that never got measured must not be reported as
the narrowest that held.

**Refused windows are counted separately.** `failures` is its own field and is never folded
into `windows`, so a share cannot be silently inflated by dropping the windows the engine
refused.

**Five bands, top edge at the target, rounded.** `bandEdges(0.8)` produces
`0, 0.2, 0.4, 0.6, 0.8`; the arithmetic `0.8 * 3 / 4` is `0.6000000000000001` in binary
floating point, so the edges pass through `toPrecision(12)` before comparison.

**An unmeasured cell is its own band**, drawn with a hatch pattern and an em dash, with the
reason in the readout. It is never a `0`.

**Rejected after measurement: "break-even width".** The width at which net crosses zero
swings from ±1.0% to ±15.5% depending on the window. That is not a property of the pool, so
it is not published.

## Defects found, all by tests that were written before the code was trusted

| Defect | How it surfaced | Fix |
|---|---|---|
| **Cells transposed** | A card test asserted the reader's own width appeared in the readout and got a different cell's share | `Cells` now iterates `widthsPct` as columns; `cellReadout` reads `grid.rows[selection.column]` |
| **Rows sized from the wrong axis** | The first real screenshot showed cells filling only the top 5/11 of the plot | `StabilityHeatmap` takes `rows` from `windowDays.length`, not `grid.rows.length` |
| **`moveSelection` complexity 9** | ESLint | Four direction branches replaced by a `STEPS` table |
| **`parse-sections.ts` at 170 lines** | ESLint | `parseStability` moved to `config/parse-stability.ts` |
| **`HeatmapMarks.tsx` at 161 lines** | ESLint | Split into `HeatmapMarks.tsx` (furniture), `heatmap-cells.tsx`, `heatmap-band.ts` |

The transposition is worth dwelling on. `StabilityGrid.rows` is indexed by **width** while
the screen draws widths as **columns**. Every number in the grid was correct, every cell was
drawn, the counts matched — and every cell sat under the wrong header. Only a test that
asserted a *label* against a *number* could see it, which is why the regression test uses a
non-square grid where a transposed read cannot coincide with the correct one.

Both defects now have sabotage-verified tests: reverting each fix turns the suite red.

## Deleted

The curve screen went, and with it the entire `LineChart` stack — 12 modules whose only
remaining consumer was their own test:

`LineChart.tsx`, `ChartCanvas.tsx`, `PlotLayers.tsx`, `SampleGuide.tsx`, `GuideBand.tsx`,
`ChartLegend.tsx`, `chart-layers.tsx`, `chart-series.ts`, `canvas-handlers.ts`,
`chart-interaction.ts`, `useChartSelection.ts`, `ChartAxes.tsx`, plus
`app/src/pages/range-curve/`, `core/engine/curve/`, `core/format/curve-claim.ts` and their
tests. Leaving a chart engine behind a deleted screen would tell a judge there is still a
curve screen.

Survivors: `Axis.tsx`, `chart-geometry.ts`, `Histogram.tsx`, all still used by the
trading-hours chart, the rolling histogram and the methodology figures.

## Measured output, exhaustive, size $1,000

| Pool | `robustWidthPct` | worst share at that width | ms |
|---|---|---|---|
| Orca SOL/USDC | ±10% | 84% | 528 |
| Raydium SOL/USDC | ±15% | 82% | 451 |
| PancakeSwap USDT/USDC | **none** | — | 1142 |
| MU / USDC | ±10% | 82% | 201 |
| SPCX / USDC | **none** | — | 217 |
| SKHY / USDC | ±15% | 80% | 147 |

Two of six pools have no width that survives every period. That is the finding the curve
screen could not express: a monotone curve never says "none".

## Verification

```
typecheck     tsc --noEmit                                    clean
lint          eslint .                                        clean
test          2633 tests / 180 files                          passed
check:arch    layer purity 171 files / file size 432 files /
              test coverage 100 source files, 86 tested, 14 exempt
check:guards  13 guards held, 5 controls clean
build         243 modules, 395.92 kB
build:engine  dist/engine.mjs 30,510 bytes (unchanged — Summary did not move)
facts         6 clamps, 4 layers, 75 core modules, 180 test files
verify        receipt-sample-2026-12-03                       MATCH
```

## Sabotage checks

| Sabotage | File | Tests failed |
|---|---|---|
| `cellReadout` reads `rows[selection.row]` / `cells[selection.column]` | `heatmap-readout.ts` | **2** |
| `StabilityHeatmap` sizes rows from `grid.rows.length` | `StabilityHeatmap.tsx` | **1** |

Both measured by backing up the file, applying the patch, running the suite and restoring in
the same command.

## Browser check

The production bundle was served from `dist/` and driven with Playwright. The stability
screenshot is a capture of the finished grid — the capture waits on `svg.heatmap` rather
than a timeout, because photographing the progress line would be a screenshot of nothing.

## Open, unchanged by this session

- No git remote; the public repo still has to be created.
- Vercel deploy not performed; screenshots must be re-captured from the live URL.
- `docs/gates.json` absent until `npm run gates -- --run`.
- `scripts/stamp.mjs` not run; no on-chain memo.
- `LICENSE` skipped per the owner's answer.
- Three-minute video not recorded.
