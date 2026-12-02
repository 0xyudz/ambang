# Session 23 â€” methodology page and judge lab

Read: `docs/brief/04-features.md` sections 4, 5 and 6, and `docs/brief/05-delivery.md`
section 7.

Create these files:

```
app/src/pages/methodology/MethodologyPage.tsx
app/src/pages/methodology/Formula.tsx
app/src/pages/methodology/Limitations.tsx
app/src/pages/judge-lab/JudgeLabPage.tsx
app/src/pages/judge-lab/checks.ts
app/src/pages/judge-lab/CheckRow.tsx
```

Six files. This session is what turns a good tool into a credible one.

## Methodology page

Sections, in this order:

1. **What Ambang computes** â€” one paragraph, plain. The formulas for CP IL, CLMM IL,
   fraction in range, fee revenue, cost model, and the score. Render with `Formula.tsx`, which
   renders text plus a small SVG for the CLMM piecewise curve.
2. **What Ambang assumes** â€” a table. Every assumption with the reason it exists:

   | Asumsi | Kenapa | Dampak kalau salah |
   |---|---|---|
   | TVL konstan sepanjang jendela | API tidak menyediakan riwayat TVL | fee bisa lebih tinggi atau lebih rendah; karena itu ada rentang |
   | Volume harian terdistribusi merata di dalam candle | OHLC tidak menyimpan distribusi intraday | waktu di dalam ambang adalah perkiraan |
   | Seluruh TVL aktif di dalam range Anda | CLMM memusatkan likuiditas | share fee Anda adalah batas atas |
   | Slippage memakai model kedalaman sederhana | bukan kutipan bursa | biaya bisa lebih besar pada posisi besar |
   | Fee tier dari default DEX atau input Anda | `pool_fee_percentage` selalu null di Solana (0 dari 12 pool, 7 DEX) | fee bisa berbeda beberapa basis poin |

3. **What Ambang does not do** â€” no routing, no signing, no token verdicts, no price
   prediction, no APR aggregation.
4. **Counts.** Computed at build time from the actual repo, not typed by hand:

   ```
   12 parameter, 12 clamp, 34 tes, 4 lapisan
   ```

   If you cannot compute a count, omit it. A wrong count on a credibility page is worse than
   no count.
5. **Attribution.**

## `Limitations.tsx`

The honest list, in Indonesian. Each item names the consequence, not just the gap:

- `Riwayat TVL tidak tersedia. Fee ditampilkan sebagai rentang, bukan satu angka.`
- `Waktu di dalam ambang memakai asumsi distribusi seragam. Angka ini perkiraan.`
- `Share fee di pool CLMM adalah batas atas, bukan nilai yang diharapkan.`
- `Slippage adalah estimasi model, bukan kutipan.`
- `Tidak ada prediksi harga. Semua angka berasal dari data historis.`

If gate G3 failed, add the history limitation with the actual number of days available. If
gate G2 failed, add the fee-tier limitation with the actual non-null rate. The gates file has
the numbers â€” use them, do not restate them loosely.

## Judge lab

One button, six checks, each green or red with the actual computed value beside it:

```
1. IL constant product, k=2          -5,72%     âœ“
2. IL CLMM, wide range â†’ CP          -5,70%     âœ“
3. Fee = 0 when all days outside      $0,00     âœ“
4. Costs flip net sign               +$12 â†’ -$4 âœ“
5. Snapshot hash matches             sha256:â€¦   âœ“
6. Recompute produces same hash      sha256:â€¦   âœ“
```

`checks.ts` exports an array of check definitions, each with `name`, `run()`, and an
`expected` description. `run()` returns `{ passed, actual, expected }`.

Rules:

- Every check runs against the committed snapshot and the real engine. No stubs, no
  precomputed answers.
- Check 4 must construct its case from real data â€” find a real pool and width where the sign
  flips, and print both numbers. If no such case exists in the committed snapshots, the check
  reports `tidak ada kasus` rather than passing.
- Check 5 and 6 recompute hashes in the browser using WebCrypto, so a judge sees the
  verification work without a terminal. The terminal path stays as the primary one.
- Each row shows the elapsed milliseconds. Fast is part of the claim.

## Do not

- Do not make the judge lab a static screenshot. It must actually compute.
- Do not hide a failing check. A red check with a clear reason is more credible than six
  greens that cannot fail.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build
```

Paste the build output, then click the button and paste the six rows with their values.

Suggested commit: `session-23: methodology page and live judge lab`
