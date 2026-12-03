# Session 23 — methodology page and judge lab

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

1. **What Ambang computes** — one paragraph, plain. The formulas for CP IL, CLMM IL,
   fraction in range, fee revenue, cost model, and the score. Render with `Formula.tsx`, which
   renders text plus a small SVG for the CLMM piecewise curve.
2. **What Ambang assumes** — a table. Every assumption with the reason it exists:

   | Assumption | Why it exists | What breaks if it is wrong |
   |---|---|---|
   | Pool TVL held steady across the whole window | The API returns one current reserve; there is no TVL history on Solana | The fee could be too high or too low, so it is reported as a band |
   | Daily volume is spread evenly across each candle's price range | OHLC records four prices and one volume, never the order inside the day | Time in range is an estimate |
   | Your share is size / (tvl + size), against total TVL | That is exact for a constant-product pool | On a concentrated pool the share is **understated** — the fee is conservative, not an upper bound |
   | Slippage is estimated from pool depth | A real quote needs routing and live pool state | A large position pays more than the model says |
   | The fee tier is a typical tier for the venue, or one you typed | `pool_fee_percentage` is null on every Solana pool sampled (0 of 12, 7 DEXes) | The fee could be several basis points off |
   | The range is centred on the entry price, not today's price | A range that does not contain its own entry cannot answer the question | Every bound on the site would read as wrong |

   The CLMM share row corrects the brief, which called it an upper bound. It is the opposite:
   `reserve_in_usd` includes capital idle at the current price, so dividing by it understates
   the share. `core/engine/fees/share-of-pool.ts` states the same thing.

3. **What Ambang does not do** — no routing, no signing, no token verdicts, no price
   prediction, no APR aggregation.
4. **Counts.** Computed at build time from the actual repo, not typed by hand:

   ```
   6 clamp functions, 4 layers, 50 core modules, 123 test files
   ```

   If you cannot compute a count, omit it. A wrong count on a credibility page is worse than
   no count. Test **cases** are deliberately not published: `describe.each` expands one table
   into many cases that no regex can count exactly, so the page publishes test **files**,
   which a directory walk counts exactly, and says so.
5. **Attribution.**

## `Limitations.tsx`

The honest list, in English. Each item names the consequence, not just the gap:

- `There is no TVL history. The fee is shown as a band, not a single number.`
- `Time in range assumes the day's volume is spread evenly across its price range.`
- `On a concentrated pool your share is computed against total TVL, so the fee is
  conservative rather than an upper bound.`
- `Slippage is a model estimate, not a quote.`
- `There is no price prediction. Every number comes from historical candles.`

If gate G3 failed, add the history limitation with the actual number of days available. If
gate G2 failed, add the fee-tier limitation with the actual non-null rate. The gates file has
the numbers — use them, do not restate them loosely.

## Judge lab

One button, six checks, each green or red with the actual computed value beside it:

```
1. IL constant product, k=2          -5.72%      ✓
2. IL CLMM, wide range → CP          -5.70%      ✓
3. Fee = 0 when all days outside      exactly 0   ✓
4. Costs flip net sign               +$8.96 → -$15.51 ✓
5. Snapshot hash matches             sha256:…    ✓
6. Recompute produces same hash      sha256:…    ✓
```

`checks.ts` exports an array of check definitions, each with `name`, `run()`, and an
`expected` description. `run()` returns `{ passed, actual, expected }`.

Rules:

- Every check runs against the committed snapshot and the real engine. No stubs, no
  precomputed answers.
- Check 4 must **search**, not look up: construct the case from real data, find a real pool
  and width where the sign flips, and print both numbers. If no such case exists in the
  committed snapshots, the check reports `no such case` rather than passing.
- Check 3's `actual` must read `exactly 0`, not `$0.00`: the same text prints for a residue,
  and exactness is the whole claim.
- Check 5 and 6 recompute hashes in the browser using a pure-TS SHA-256 (not WebCrypto —
  `Hasher` is synchronous and is used inside pure functions), so a judge sees the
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
