# Session 22 — Hand-built SVG charts

## What shipped

Two screens that answer the same question from two angles, drawn without a chart
library:

```
#/curve?pool=…&date=…&size=…&width=…&lookback=…&fee=…&costs=…
#/rolling?pool=…&date=…&size=…&width=…&lookback=…&fee=…&costs=…
```

Both carry the result page's query verbatim, because they ask the same engine the
same question with the same seven parameters. A chart that could only be reached by
re-configuring the position would be a chart about a different position.

```
Threshold curve
Without costs, net rises at every step, so the best width is the widest one
measured, ±99%. Every width from ±85% to ±99% lands within 1% of that.

With costs, net rises at every step, so the best width is the widest one measured,
±99%. Every width from ±85% to ±99% lands within 1% of that.

Costs do not move the best width on this data.

With costs included, 90% of the rise from ±1% to ±99% is already there by ±34%.
```

```
Rolling entry
Entering on 124 of 187 dates produced a positive net.
Every one of the 187 entry dates could be simulated.

WIN RATE 66.3%   MEDIAN +$70.31   5TH PERCENTILE -$83.30
95TH PERCENTILE +$239.82   WORST ENTRY -$146.39
```

Measured on the committed Raydium snapshot, `$1,000`, ±10%, 90 days, costs on.

## The finding the brief expected is not in the data

The session prompt asks the curve screen to show that costs shift the optimum
outward. On all three committed snapshots the sweep is **monotonically increasing**
and both curves peak at the last width measured, so there is no shift to report and
`curveFinding` says so:

```
Costs do not move the best width on this data.
```

Manufacturing the expected sentence would have been easy — the plateau tolerance is
a parameter and the peak is a `max` over an array — and it would have been a
fabricated claim about real data in the exact place a judge can recompute it. So the
shift sentence has three branches (wider, narrower, unchanged) and the committed
data selects the third.

What the screen shows instead is **where the curve stops rising**, which is the real
finding: 90% of the total rise is already there by ±34%, and the last 65 percentage
points of width buy 10% of the result.

## A monotone curve must not be drawn as advice

A rising line reads as a recommendation. This one rises because a wider range is in
range for more of the window, not because the position earns more per dollar — the
model has no capital-efficiency term, because tick-level liquidity is not in the
Coingecko API. `CURVE_DISCLOSURE` states that on the page, beside the chart, and
`curve-card-render.test.tsx` asserts it is rendered rather than merely defined.

## Both optima coincide, so the dots must be nested rings

Both curves peak at ±99%, which is the last point and the highest one. Two filled
dots land on the same pixel and the reader concludes the second optimum was never
marked. `MarkerDots` draws the first as a filled circle and each subsequent one as a
progressively larger ring, and the labels are staggered.

The stagger was the harder half. The first draft clamped the label to
`PLOT.top + 10` when there was no room above the dot — which is exactly the case
here, since the dot sits on the plot's top edge — so **both labels were clamped onto
the same baseline** and the ring stagger was thrown away. The fix is to flip the
label **below** the dot instead of clamping it:

```ts
function labelBaseline(cy: number, offset: number): number {
  const above = cy - offset;
  if (above >= PLOT.top + LABEL_LIFT) return above;

  return Math.min(PLOT.bottom - 4, cy + offset);
}
```

Caught by `chart-render.test.tsx` asserting the two `y` attributes differ, not by
looking at the screen.

## Two defects found only by looking at the rendered page

Every test was green and both screenshots were wrong.

### The value axis had two labels on a domain of −$81…$992

`niceTicks` snapped the step with `niceStep`, which rounds **up**. A `$1,073` span
asking for five ticks shares `$268.58`, which snapped to `$500`, leaving `$0` and
`$500` as the only labels. The data reached `$992`: the entire top half of the plot
had no reference point.

Rounding up is correct for histogram **bins** — a bin has to be at least as wide as
its share of the range, or the range needs more bins than asked for — and wrong for
an axis, which wants the step whose resulting **count** is closest to the target.
The obvious repair (snap to nearest) overshoots in the other direction: a narrow
domain asking for eight labels got eleven. So `niceTickStep` enumerates the
candidates across one decade either side and picks by count:

```ts
function betterStep(candidate, incumbent, domain) {
  const distance = (step) => Math.abs(tickCount(domain.min, domain.max, step) - domain.target);
  if (distance(candidate) !== distance(incumbent)) {
    return distance(candidate) < distance(incumbent) ? candidate : incumbent;
  }
  return candidate < incumbent ? candidate : incumbent;  // a tie goes narrower
}
```

`niceStep` is untouched: the histogram's bins still round up, and the axis and the
bins still agree about which numbers are round.

### `ENTRY DATES` printed through `p5 -$83.30`

The top margin was 20 units and held **two** rows of text — the value axis's name,
and the chart's own annotations above the plot. They shared a baseline, so on the
rolling screen the axis name ran straight through the first marker label.

`PLOT.top` is now 44, and the two rows are named constants rather than arithmetic
repeated at each call site:

```ts
export const PLOT = { left: 72, right: 736, top: 44, bottom: 300 } as const;
export const ANNOTATION_ROW = PLOT.top - 6;    // the chart's own labels
export const AXIS_NAME_ROW = PLOT.top - 26;    // the value axis's name
```

`chart-geometry.test.ts` asserts the rows are distinct and far enough apart to hold
two lines of 11px text.

## Modules

Both screens needed the same arithmetic, and none of it belongs in a component: a
dot's position is a claim, and a claim that only exists inside JSX can only be tested
by rendering.

| File | Claim |
|---|---|
| `core/format/chart-scale.ts` | `scaleOf`, `niceTicks`, `niceTickStep`, `niceStep` |
| `core/format/chart-guide.ts` | `nearestIndex`, `stepIndex` — which sample a key or pointer selects |
| `core/format/histogram-bins.ts` | `histogramBins`, `binsDomain`; counts live outside the readonly bin |
| `core/format/curve-claim.ts` | `curveFinding`, `FLATTEN_SHARE = 0.9` |
| `core/format/rolling-claim.ts` | `ROLLING_DISCLAIMER`, `rollingFinding` |
| `core/format/rolling-readiness.ts` | `rollingReadiness` — a refusal as a sentence, not a throw |
| `components/charts/chart-geometry.ts` | the viewBox, `PLOT`, `xScaleOf`/`yScaleOf`, `linePath` |
| `components/charts/chart-layers.tsx` | `SeriesPaths`, `MarkerDots`, `Marker`, `PlotFrame` |
| `components/charts/Axis.tsx` | ticks, grid lines, labels — one axis, both orientations |
| `components/charts/LineChart.tsx` | the curve chart and its visible readout |
| `components/charts/Histogram.tsx` | bars anchored at zero, three labelled rules |
| `pages/range-curve/sweep-curves.ts` | the single place both sweeps and the finding are produced |
| `pages/range-curve/curve-series.ts` | two series, one shared y-domain, the markers |
| `pages/range-curve/CurveCard.tsx` | slider, chart, headline, footnotes |
| `pages/rolling-entry/rolling-run.ts` | a snapshot to a distribution, as a value |
| `pages/rolling-entry/RollingHistogram.tsx` | dollars on a percent axis, labelled in dollars |
| `pages/position/position-link.ts` | the link reader three screens share |
| `routes.ts` | `parseRoute` — the hash, read into a screen |

## Decisions worth naming

**The y-domain is shared.** Costs-off and costs-on are the same quantity measured two
ways, and the reader's question is the gap. Two independent domains would each fill
the plot and the gap would be drawn at a different scale than the thing it is a gap
in. One domain, computed over both series, is the only drawing in which the gap is
to scale.

**Skipped widths are counted, not drawn through.** The sweep runs to ±100% and a
100% half-width puts the lower bound at zero, so every committed snapshot skips
exactly one width per curve. A line drawn through the hole would claim a measurement
that does not exist. The line stops at the last measured width and the count is
stated: `2 widths could not be simulated and are not drawn.`

**The readout is a `<p>`, not a `<title>`.** A tooltip is invisible to a keyboard
user, invisible to a screen reader that is not hovering, and invisible in a
screenshot. The chart is focusable, arrow keys move the guide one sample, Home/End
jump to the ends, and the readout below the chart is selectable text.

**Series are told apart by dash as well as colour.** The second series is dashed and
the legend draws each swatch with its own dash, so the two curves stay separable in
greyscale, for a colour-blind reader, and in a slide deck.

**The histogram's markers are divided by the size.** The bars are bins of `netPct`
and the markers are the same distribution's percentiles, so a marker sits at
`value / sizeUsd` — the same division `assemble-summary.ts` used to derive `netPct`.
The first draft put the raw dollar figure on the percent axis, which places `-$83.30`
at `-8,330%` and draws the marker outside the viewBox with no error anywhere. The
labels stay in dollars, because "the bad case costs $83" is the sentence a reader
wants.

**A short snapshot is a sentence, not a throw.** `enumerateEntryDates` refuses fewer
than `minEntryDates` samples by throwing, which is the right rule and the wrong
behaviour on a render path: a throw unmounts the page and the reader sees a blank
screen. `rollingReadiness` calls the same function with a floor of zero, keeps the
count, and writes the refusal itself. A bad horizon still throws — that is a config
bug, not a property of the data.

**`minEntryDates` is validated.** `rollingReadiness` rejects a negative or
non-integer floor with a `RangeError`. Without it, `minEntryDates: -1` compares true
against every snapshot and declares a series with no entry dates ready — the blank
screen this module exists to prevent, arriving by another route.

## Verification

```
lint         eslint .                                     clean
typecheck    tsc --noEmit                                 clean
test         vitest run                                   1611 tests / 102 files passed
check:arch   layer purity 102 files / file size 262 files, largest 322 /
             test coverage 63 source files, 57 tested, 6 exempt (types)
build        165 modules
             dist/index.html                 0.55 kB │ gzip:   0.34 kB
             dist/assets/index-DCezdPtP.css 18.19 kB │ gzip:   3.74 kB
             dist/assets/index-DBiniSgX.js 325.52 kB │ gzip: 101.09 kB
             dist/engine.mjs preserved (28668 bytes), dist/data 5 files
```

Session 22 added 20 test files and 256 tests over the session-21 baseline of 82
files / 1355 tests.

## Sabotage checks

One file per case, backup restored in the same command, markers asserted zero, no
leftover `__bk` files. Every case kills at least one test.

| Sabotage | File | Tests failed |
|---|---|---|
| Flatten share `0.9` → `0.5` | `core/format/curve-claim.ts` | **3** |
| Per-curve y-domain instead of one shared domain | `curve-series.ts` | **1** |
| Skipped widths dropped from the count | `curve-series.ts` | **1** |
| Disclaimer softened into the thing it denies | `core/format/rolling-claim.ts` | **1** |
| Readout rendered as a `<div>` instead of a `<p>` | `LineChart.tsx` | **1** |
| Both series drawn solid, colour as the only cue | `curve-series.ts` | **2** |
| Blank query refused instead of falling back | `position-link.ts` | **2** |
| Histogram markers placed in dollars on a percent axis | `RollingHistogram.tsx` | **1** |
| Negative `minEntryDates` accepted as a floor | `rolling-readiness.ts` | **1** |
| Tick step rounded up again, blanking the top of the axis | `chart-scale.ts` | **2** |
| Axis name put back on the annotation row | `chart-geometry.ts` | **1** |

## Browser check — `vite preview`, production bundle

Chromium, 1280×1400, both screens driven through the real UI. Zero console errors,
zero page errors, no horizontal overflow.

```
series paths             2
legend labels            ["Costs excluded","Costs included"]
dash arrays              ["none","7 4"]
markers                  2
marker labels            ["best without costs","best with costs"]
marker radii             ["4","7"]          ← nested rings, not one dot
marker label y           ["56.0","70.6"]    ← staggered, not clamped together
slider value             10  →  51
guide x before/after     ["133.0","410.8"]  ← the marker moves with the slider
guide label before/after ["your width ±10%","your width ±51%"]
readout @10              +$357.38 net with costs excluded, +$346.51 with costs included.
readout @51              +$953.17 net with costs excluded, +$950.45 with costs included.
svg focused              chart__svg
readout after →          ±1%: -$80.91 … Costs take $16.31.
readout after Home       ±1%: -$80.91 … Costs take $16.31.
readout after End        ±99%: +$991.97 … Costs take $2.72.
rolling bars             11
stat labels              ["p5 -$83.30","median +$70.31","p95 +$239.82"]
stat x                   ["152.5","338.0","542.6"]   ← inside the plot, in order
stats items              5
stat values              ["66.3%","+$70.31","-$83.30","+$239.82","-$146.39"]
overflow                 {"body":1280,"viewport":1280}
```

The two defects above were found here, not in the suite: the value axis read `$0`
and `$500` on a domain reaching `$992`, and `ENTRY DATES` printed through
`p5 -$83.30`. Both are now fixed and pinned by tests, and both screenshots were
re-read after the fix.

## Not done here

`#/methodology` and `#/judge-lab` are still placeholders, and the result card does
not link to the two chart screens yet. That is session 23 and 24.
