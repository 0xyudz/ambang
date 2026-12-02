# Session 22 â€” range curve and rolling entry pages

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
- Hover: a vertical guide and a tooltip with the nearest point. Keyboard accessible â€” arrow
  keys move the guide. This is a data tool; a chart that only works with a mouse is
  half-finished.

`Histogram.tsx`: for the rolling entry distribution. Bars plus p5/median/p95 markers.

`Axis.tsx`: ticks, labels, grid lines, shared by both.

## Range curve page

Two curves on one chart: `Sertakan biaya: mati` and `Sertakan biaya: hidup`.

- The x-axis is width in percent, y-axis is net USD.
- The optimum of each curve is marked with a dot and a label.
- The headline above the chart states the finding in words, computed, not hardcoded:

  ```
  Tanpa biaya, lebar terbaik 6%.
  Dengan biaya, lebar terbaik 14%.
  Biaya menggeser ambang terbaik keluar sejauh 8 poin.
  ```

  If the two optima are the same, say so: `Biaya tidak menggeser lebar terbaik pada data
  ini.` Do not manufacture a shift to make the demo prettier.
- A slider above the chart moves a vertical marker showing where the user's current width
  sits, with the net at that width read out beneath.

## Rolling entry page

- The distribution histogram of `netPct` across entry dates.
- The five numbers: `winRate`, `median`, `p5`, `p95`, `worst`, each with its label in
  Indonesian.
- The sentence, computed:

  ```
  Masuk pada 47 dari 60 tanggal menghasilkan net positif.
  ```

- The failure count, stated explicitly:

  ```
  3 tanggal tidak bisa disimulasikan: data tidak cukup di ujung jendela.
  ```

- The disclaimer, in Indonesian, visible not hidden:

  ```
  Distribusi ini bukan backtest strategi. Ini sebaran hasil untuk satu range yang sama
  pada setiap tanggal masuk yang mungkin.
  ```

## Empty and partial states

Every one of these must render something honest:

- Fewer than 10 entry dates â†’ show the count and say a distribution needs at least 10.
- All outcomes negative â†’ show it. Do not soften.
- Snapshot too short for the horizon â†’ say how many days are available.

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
