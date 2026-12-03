# Session 22 — range curve and rolling entry pages

Read: `docs/brief/04-features.md` S8 and D3, and section 6.

Create these files:

```
app/src/components/charts/LineChart.tsx
app/src/components/charts/Histogram.tsx
app/src/components/charts/Axis.tsx
app/src/pages/range-curve/RangeCurvePage.tsx
app/src/pages/rolling-entry/RollingEntryPage.tsx
```

Five files.

## Hand-built SVG, no chart library

100 points does not justify a dependency, and a dependency would fight the design tokens.
Build two small primitives and compose them.

`LineChart.tsx`:

- Props: series (array of `{ points: {x,y}[], colour, label }`), x/y domains, formatters,
  optional vertical marker, optional shaded band.
- Responsive via `viewBox` and `preserveAspectRatio`. No measuring the DOM.
- Axis labels formatted with the Indonesian formatters from `core/format/`.
- Hover: a vertical guide and a tooltip with the nearest point. Keyboard accessible — arrow
  keys move the guide. This is a data tool; a chart that only works with a mouse is
  half-finished.

`Histogram.tsx`: for the rolling entry distribution. Bars plus p5/median/p95 markers.

`Axis.tsx`: ticks, labels, grid lines, shared by both.

## Range curve page

Two curves on one chart: `Include costs: off` and `Include costs: on`.

- The x-axis is width in percent, y-axis is net USD.
- The optimum of each curve is marked with a dot and a label.
- The headline above the chart states the finding in words, computed, not hardcoded:

  ```
  Without costs, the best width is 6%.
  With costs, the best width is 14%.
  Costs move the best width out by 8 points.
  ```

  If the two optima are the same, say so: `Costs do not move the best width on this data.`
  Do not manufacture a shift to make the demo prettier. And if a curve is monotonically
  increasing on the committed data, show **where it flattens** rather than presenting a
  monotone curve as evidence that wider is better — it is evidence of range coverage, not a
  recommendation.
- A slider above the chart moves a vertical marker showing where the user's current width
  sits, with the net at that width read out beneath.

## Rolling entry page

- The distribution histogram of `netPct` across entry dates.
- The five numbers: `winRate`, `median`, `p5`, `p95`, `worst`, each with its English label.
- The sentence, computed:

  ```
  Entering on 47 of 60 dates produced a positive net.
  ```

- The failure count, stated explicitly:

  ```
  3 dates could not be simulated: not enough data at the edge of the window.
  ```

- The disclaimer, in English, visible not hidden:

  ```
  This distribution is not a strategy backtest. It is the spread of outcomes for one and
  the same range on every possible entry date.
  ```

## Empty and partial states

Every one of these must render something honest:

- Fewer than 10 entry dates → show the count and say a distribution needs at least 10.
- All outcomes negative → show it. Do not soften.
- Snapshot too short for the horizon → say how many days are available.

## Do not

- Do not animate the chart on load. It delays the number.
- Do not use colour alone to distinguish the two curves. Label them, and use dash patterns.
- Do not show a curve with holes without marking the skipped points. Session 14 returns a
  `skipped` count for exactly this.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build
```

Paste the build output. Then confirm in the browser: moving the width slider moves the marker
and updates the readout, and the two optima are both visible.

Suggested commit: `session-22: hand-built SVG charts for range curve and rolling entry`
