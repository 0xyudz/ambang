# Session 21 â€” result page

Read: `docs/brief/04-features.md` S7, D1, D2, T4, and section 6.

Create these files:

```
app/src/pages/result/ResultPage.tsx
app/src/pages/result/ResultCard.tsx
app/src/pages/result/AssumptionLine.tsx
app/src/pages/result/BandDisplay.tsx
app/src/pages/result/HealthBreakdown.tsx
app/src/pages/result/useRunSimulation.ts
```

Six files. This is the page judges will look at longest, so get the density right.

## The card, exactly

```
Ambang Â±10%          Di ambang
$65,14 â€“ $79,62

Fee        $412      rentang $280 â€“ $590
IL        -$180
Net        $184
Ambang aman 71%      34 hari sampai ambang biaya
```

Then, under each figure, its assumption line in smaller type. Not a tooltip. Not an info
icon. Visible text.

## `AssumptionLine.tsx`

One component, takes the string from `core/format/assumptions.ts` and renders it muted,
below the figure it belongs to. Never optional â€” make the prop required so a caller cannot
forget it.

## `BandDisplay.tsx`

Renders the three fee values as a range, never as a single number:

```
$412
rentang $280 â€“ $590
```

- If `low === high`, render one number and the note `TVL tidak tersedia`, because a band of
  one value means the sensitivity could not be computed.
- The band is never hidden behind a toggle.

## `HealthBreakdown.tsx`

The four components, each with its points and its max, as four small bars:

```
Waktu di ambang      35/35
Fee menutup biaya    18/30
Penurunan nilai      14/20
Rasio biaya          11/15
```

Plus the mandatory line, in English because it is a methodological disclosure:

> Computed by Ambang from simulation output. Not a Coingecko field.

- When `isComplete` is false, the band reads **Data belum cukup** and the incomplete
  component is visually marked with the reason. The total is shown but muted.

## `ResultCard.tsx`

Composes the figures, the assumption lines, the band, and the health breakdown.

Verdict line, subject is the range, never the token:

```
Ambang Â±10%  â†’  Di ambang
3 risiko: 29% waktu di luar ambang Â· ambang biaya 34 hari Â· 4 rebalance
```

The risks are generated from the summary, in order of severity. If there are no risks, say
`Tidak ada risiko yang terdeteksi dalam jendela ini.` and nothing else â€” do not manufacture
a positive verdict to balance it.

## `useRunSimulation.ts`

Calls `runSimulation` from the application layer, holds loading and error state.

- On error, render the message and the reason. Never render zeros.
- On success, hold the `receipt` too, because the result page shows the hash and the verify
  command.
- Show `Menghitungâ€¦` while it runs. The sweep is fast but the first render is not instant.

## Footer of the card

```
Receipt: sha256:9c21â€¦      cek sendiri â†’  node scripts/verify.mjs <receipt>
```

With the full hash available on click, and a copy button. The verify command must be
copy-pasteable.

## Do not

- Do not show APR as a headline. If you show it at all, show it as contrast, next to the
  simulated net, with the difference stated:

  ```
  APR pool saat ini   18,4%
  Net simulasi Anda   +12,1%
  Selisih             6,3 poin â€” APR mengukur range yang bukan milik Anda
  ```

  That sentence is the product thesis. If you cannot compute the pool APR from the snapshot,
  omit the block entirely. Do not estimate it.
- Do not round the hash. Show it whole or show the first 8 characters with the full value
  available.
- Do not use a green/red semantic that implies "buy". Use the band vocabulary.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build
```

Paste the build output, then confirm on screen that every number has a visible assumption
line beneath it.

Suggested commit: `session-21: result page with inline assumptions and health breakdown`
