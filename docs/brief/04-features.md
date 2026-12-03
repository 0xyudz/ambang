# 04 — Features and UI

Read `00-mission.md` first. The one-question contract governs every feature here.

## 1. MVP — must ship by day 9

18 features. After day 9 there is a scope freeze: no new features, only finishing and fixing.

### Find (2)

**P1 — Pool search.** Paste a token address, a pool address, or a symbol. Uses
`/onchain/search/pools`.

**P2 — Pool list per token.** One row per pool: TVL, 24h volume, transaction count, pool age,
**available history depth**, and fee tier with its source label. Pools with fewer than 30
days of history cannot be selected for a long lookback.

Phase 0 measured the real ceiling: a deep SOL/USDC pool carries 183 daily candles, and the
deepest pool found anywhere on Solana carries 625. Treat "available history depth" as the
binding constraint on every lookback choice, and show it in the row before the user picks.

### Size (8)

**S1 — Configurator.** Size, width, lookback, **fee tier (pre-filled, editable)**, rebalance
toggle. The fee is an input, not a measurement: G2 measured `pool_fee_percentage` as null for
every Solana pool sampled. Whatever it is pre-filled with, the label says where it came from.
**S2 — Spot price and absolute bounds.** Renders as `spot $72.38 -> range $65.14-$79.62`.
**S3 — IL engine, constant product.**
**S4 — IL engine, concentrated liquidity.**
**S5 — Fee revenue with the mandatory TVL sensitivity band.**
**S6 — Cost model:** entry, exit, per-rebalance.
**S7 — Result card:** fee, IL, net vs HODL, time in range, break-even, exit count.
**S8 — Range Curve.** Dual curve, with and without costs, optimum marked.

### Diagnose (3)

**D1 — Range verdict.** The subject is the range, not the token:

```
Ambang +-10%  ->  At the threshold
3 risks: 29% of the window out of range, cost threshold 34 days, 4 rebalances
```

**D2 — Position Health Score.** Four components shown separately, plus the mandatory label
that this is computed by Ambang, not a Coingecko field.

**D3 — Rolling entry distribution.** Win rate, median, p5, p95, worst case, and the sentence
"entering on N of M dates produced a positive net".

### Manage (1)

**M1 — Position diagnosis.** Manual input: pool, range, entry date, size. Output: current IL,
how many times price exited the range, and the optimal width for that same period. This is
the retention loop, and it needs no wallet, so a judge can test it in 20 seconds.

### Trust (4)

**T1 — Snapshot hash pipeline.** Built on day 3, not retrofitted. Every snapshot carries
`canonicalHash`.

**T2 — Receipt.** Every simulation produces a receipt with `engineVersion`, `snapshotHash`,
`params`, `resultHash`, stamped as a Solana memo transaction. The memo carries only
`resultId` and `resultHash`, so a reader can check it without our app.

**T3 — `scripts/verify.mjs`.** Judge-runnable, zero dependencies. Loads the committed
snapshot, recomputes on the judge's machine, compares against the on-chain memo. Never
routes through our server.

**T4 — Assumptions printed next to every number.** Not in a tooltip:

```
Fee $412   estimate - fee tier 0.25% - a typical tier for this venue - TVL held constant
IL -$180   CLMM model - entry $72.38 - final $68.10
Net $184   includes entry/exit cost $6 - 3 rebalances - slippage 0.1%
```

## 2. Stretch — days 10 to 12

**P3 — Compare pools for the same pair.** Three to five pools side by side, with the same
range simulated in each.

**E1 — Deep link to a DEX** with pool and range pre-filled. No routing, no signature.

**E2 — Jupiter quote validation.** Read-only `GET /swap/v1/quote`. Compare `priceImpactPct`
against our `slippagePct` for three pools and publish the error rate. This strengthens the
"the numbers are right" claim with an external check.

**M2 — Wallet adapter, read-only.** `@solana/wallet-adapter` with Phantom and Solflare. Read
token balances, detect likely LP positions, offer to pre-fill. No signature, no transaction.

**O1 — Shareable PNG card** with attribution.
**O2 — CSV export**, one row per day.
**O3 — JSON export**, full params and result, for reproduction.

**R1 — RWA lane.** Only if gate G4 passed. Flag tokenized-stock pools, show market hours,
open-gap distribution, and premium against the underlying via `/rwas/{id}/market-chart`.

## 3. Out of scope

- Token-level Buy / Watch / Avoid verdicts.
- Token quality scores.
- Backtesting token selection.
- Transaction routing or signing.
- APR aggregation as a headline metric.

APR may appear **only** as contrast: show the pool's current APR next to the simulated net
return, with the difference. That proves the premise instead of weakening it.

## 4. Screens

Seven screens, each its own folder under `app/src/pages/`.

1. **Pool picker** — search, list, history-depth warnings.
2. **Configurator** — size, width, lookback, rebalance toggle, live absolute bounds.
3. **Result** — the card, assumptions inline under every figure.
4. **Range Curve** — slider moves the curve, toggle switches curves, optimum marker moves.
5. **Rolling entry** — distribution, percentiles, the "N of M dates" sentence.
6. **Methodology** — formulas, assumptions, clamp count, test count, limitations, attribution.
7. **Judge lab** — one button, six checks.

## 5. Judge lab — six checks, one button

```
1. IL CP k=2                    -> -5.72%
2. IL CLMM wide range           -> converges to CP
3. Fee = 0 when all days out    -> 0
4. Costs flip net sign          -> sign changes
5. Snapshot hash matches memo   -> match
6. Recompute produces same hash -> identical
```

This is 30 seconds of the three-minute video, and it is what judges remember.

## 6. UI rules

- Product surface is English, with `en-US` number formatting. Code, identifiers and
  comments are English. The wordmark and the CLI stay Indonesian (see `docs/language.md`).
- Never show a number without its assumption line.
- Never show a fee figure without the sensitivity band.
- Never show an IL figure without stating the model used.
- Render missing data as `—` with a reason, never as `0`.
- Show "Data by Coingecko API" wherever Coingecko data appears.
- Every chart is hand-built SVG. No chart library. 100 points does not justify a dependency.
