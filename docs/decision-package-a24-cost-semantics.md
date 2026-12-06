# Decision package — A24 cost semantics

**Status:** decision package only. **Read-only.** Nothing in this document has been
implemented. No source file, formula, fixture, receipt, config value or hash was changed
while producing it. `config.version` is still `1.0.0`,
`tests/fixtures/receipt-sample.json` is untouched, `HEAD` is still `78600d8`, and
`npm run verify -- tests/fixtures/receipt-sample.json` still reports **MATCH**
(`sha256:c7ade67e…bbd5b2`).

**Date:** 2026-12-05

**Purpose.** The reviewed package (`docs/decision-package-a5-a6-a24.md`) proposed a
one-line arithmetic change for A24 and left one methodological question open: what to do
when a pool's fee tier is unknown. This document answers a question that sits *under*
that one, and that the previous package did not ask:

> **Does A24 conflate the pool's fee tier with the user's swap execution cost?**

If it does, A24 must not ship as written, whatever happens to P1. If it does not, A24 is
still a correctness fix — but its *framing* is a separate, cheaper decision, and it turns
out that the framing fix costs no hash at all.

**How to read this.** §0 is the answer. §1–§5 are the evidence. §6 is the recommendation
and the explicit P1 verdict. Every number below was measured against the committed
repository during this review; where a number cannot be produced, the text says so and
says why.

---

## 0. The answer, in one page

### 0.1 The verdict, stated three ways

**Does A24 equate the pool fee tier with the user's swap execution cost?**

**No — not in its arithmetic.** A24 replaces `config.costs.swapFee` (a fixed `0.25%`)
with `params.feeTier` (the pool's tier) in `computeSwapCost`. The quantity it installs is
the fee **the position pays to the pool it is joining**. That is the same quantity the
revenue line already credits: the pool's tier, seen from the payer side instead of the
payee side. One pool, one tier, two directions. Making the two directions agree is not a
conflation; disagreeing is the bug.

**Yes — in its framing, and the framing is what reaches the screen.** The names are
`config.costs.swapFee`, `computeSwapCost`, `swapCost`, and the sentence the result card
prints is `including entry/exit cost $X`. Not one of those names says *pool fee*. A reader
— or a judge — is entitled to read "swap cost" as "what my swap costs", and that is a
different number. Measured at $10,000 on the deepest committed pool: the model's entry
cost is **0.17834%**, a real aggregator quote for the same pair at the same size is
**0.03448%** — a factor of **5.17×**. So the framing risk is not pedantic.

**And the distinction is unavoidable, because the aggregator does not use the pool being
LP'd.** For both committed SOL/USDC pools at $100, $1,000 and $10,000,
`routeUsesThePool = false`. The route goes through BisonFi, Hadron, Deriverse, Scorch,
Byreal, Raydium CLMM and Whirlpool. A quote for *the user's swap* is therefore not a
measurement of *the position's entry cost*, and cannot be substituted for one.

### 0.2 The three quantities that must never be merged

This is the whole of the audit in one table.

| # | quantity | value on the tracked Orca pool | where it comes from | is it the user's execution cost? |
|---|---|---|---|---|
| 1 | the pool's **fee tier** (LP side, earned) | `0.3000%` | `snapshot.pool.feeTier`, source `dex-default` — **not measured** | no |
| 2 | the pool fee **the position pays** entering/exiting | `0.3000%` | arithmetic: the pool charges its tier | no — it is the LP-side mirror of row 1 |
| 3 | what a **user's swap** actually costs | `≈0.034%` at $10,000 | aggregator quote, measured this review | yes |

**A24 equates row 1 and row 2.** That is correct and is the point of A24. **A24 does not
equate either of them with row 3**, and must never be described as making the cost line
"the real swap cost". The rest of this document is the evidence for that sentence.

### 0.3 What that means for the decision

| question | answer |
|---|---|
| Does A24 conflate tier with execution cost in the arithmetic? | **No.** |
| Does A24's naming create that conflation? | **Yes**, today, in `swapFee` / "swap cost" / "entry/exit cost". |
| Can the naming be fixed without moving `resultHash`? | **Yes** — measured. The split is a format-layer derivation, like `slippageUsed` already is. |
| Is a route quote (option C) a viable alternative? | **No.** Not reachable, and not the same trade. |
| Is P1 still blocking? | **Yes**, but only for the arithmetic half. The disclosure half is not blocked. |

**Recommendation: split A24 into A24a (disclosure, hash-neutral, ship now) and A24b
(arithmetic, hash-moving, gated on P1).** §6 gives the full recommendation and the P1
verdict.

---

## 1. The dependency trace, end to end

Nothing below is inferred from names. Each link was read in the committed source at
`HEAD = 78600d8`.

### 1.1 `params.feeTier` — the revenue side

```
core/engine/simulate.ts:58    clampParams(input.params, input.config)
core/engine/clamp-params.ts:50  feeTier: clampFeeTier(params.feeTier, clamps.feeTier.min, clamps.feeTier.max)
core/validation/clamps.ts:69-70 clampNumber("feeTier", value, min, max)
```

Then:

```
simulate.ts:71-77   computeFeeBandSeries({
                      candles,
                      params: { feeTier: params.feeTier, sizeUsd: params.size },   // <- line 73
                      tvlUsd,
                      bounds,
                      factors: { low: config.tvlBand.lowFactor, high: config.tvlBand.highFactor },
                    })
core/engine/fees/sensitivity-band.ts:179-181   computeFeeSeries(..., { feeTier: input.params.feeTier, share })
core/engine/fees/daily-fee.ts:56   volumeUsd * feeTier * share * fractionInRange
core/engine/fees/daily-fee.ts:104-107   assertFactors: feeTier must be finite and >= 0
```

`computeFeeBandSeries` runs the same series three times at three TVL assumptions and
returns `{ low, mid, high }`. The band is what the screen shows; `mid` is what the score
and the net use.

**Provenance of that number, in the engine: none.** `SimParams.feeTier` is a bare
`number`. `core/types/sim-params.ts:27` says so deliberately: *"The engine computes; it
does not decide where a number came from."*

### 1.2 `config.costs.swapFee` — the cost side, today

```
simulate.ts:89    costs: costBreakdown({ input, params, tvlUsd, candles, bounds })
simulate.ts:172-196
  :173-178   slippagePct = estimateSlippage({ sizeUsd, reserveInUsd: tvlUsd,
                                              coefficient: config.costs.slippageCoefficient,
                                              cap: config.costs.slippageCap })
  :180-186   swapCost = computeSwapCost({ sizeUsd: params.size,
                                          swapFee: input.config.costs.swapFee,   // <- line 182, the A24 target
                                          slippagePct,
                                          gasUsd: params.gasUsd,
                                          swappedFraction: params.swappedFraction })
  :188       rebalanceCount = countExits(candles, bounds)
  :190-195   { entryCost: swapCost, exitCost: swapCost, rebalanceCount,
               rebalanceCost: computeRebalanceCost(swapCost, rebalanceCount) }
```

`core/engine/costs/swap-cost.ts:46`:

```
sizeUsd * (swapFee * swappedFraction + slippagePct) + gasUsd
```

`config/config.json` → `"costs": { "swapFee": 0.0025, ... }`, parsed at
`config/parse-sections.ts:57-61`.

`core/engine/costs/rebalance-cost.ts` → `swapCost * 2 * rebalanceCount`. A rebalance is an
exit plus an entry, so it pays two legs.

**The break in the chain is here, and it is one line.** `params.feeTier` never reaches
`computeSwapCost`. The two lines describe the same pool at two different fees.

### 1.3 From the four cost terms to `netUsd`

```
core/engine/assemble-summary.ts:43   grossNet  = fee.mid - |ilUsd|
                        :44   totalCosts = entryCost + exitCost + rebalanceCost
                        :48   netUsd    = includeCosts ? grossNet - totalCosts : grossNet
                        :67-68 netPct   = netUsd / size
                        :71   netVsHodlUsd = netUsd - (heldValue - size)
                        :73-76 breakEvenDay = findBreakEvenDay(
                                  cumulativeFeeByDay(feeDailyMid),
                                  |ilUsd| + entryCost + exitCost)     // rebalances excluded
```

Two consequences that matter for A24:

1. **`includeCosts: false` does not remove the cost terms from the output.** They are
   still computed and still stored on `Summary`. So A24 moves `resultHash` even for a
   receipt whose `netUsd` never saw a cost. Measured, §5.6.
2. **`breakEvenDay` excludes `rebalanceCost`.** A24 can therefore move it only through
   the entry and exit legs. Measured at $10,000 / ±10% / 90d: **0 days of movement on all
   seven runnable pools** (§5.2).

### 1.4 The three downstream consumers of `netUsd`

```
core/engine/score/position-health.ts:56   costs = entryCost + exitCost + rebalanceCost
                                  :57-62  [timeInRange, feeCoversCost(fee.mid, costs), drawdown, costRatio(costs, fee.mid)]
core/engine/stability/stability-row.ts:63-68   simulate(...) ; if (summary.netUsd > 0) wins += 1
core/engine/rolling/outcomes.ts:99-108         simulate(...) ; { netUsd, netPct, exitCount, timeInRange }
```

So A24 propagates into **three** published surfaces beyond the result page: the health
score (two of its four components take the cost total directly), the Stability survival
grid (a boolean on `netUsd > 0`), and the Rolling entry distribution (`netUsd`, `netPct`,
median, p5). §5 measures each one **with only `config.costs.swapFee` changed**, so no
revenue term moves and the delta is attributable to the cost line alone.

### 1.5 Where the tier's provenance actually lives

```
core/types/pool-meta.ts:18-21   FeeTier = { value: number; source: "api" | "dex-default" | "user" }
core/types/snapshot.ts          snapshot.pool.feeTier: FeeTier | null     <- inside snapshotHash
core/format/assumption-lines.ts:89-97   feeTierUsed() re-derives it at render time
app/src/state/fee-prefill.ts            prefillFeeTier() resolves it for the form
```

Measured across the nine committed snapshots (§5.7): **api 0, dex-default 6, user 0,
null 3.** Not one committed snapshot has a tier the API measured.

The engine cannot see any of this. `SimParams.feeTier` is a `number`, and
`clamps.feeTier.min = 0`, so **a zero tier is a legal value**. That means
`feeTier === 0 ⇒ unknown` is a false identity, not a gate — and a zero tier zeroes the
revenue band as well (`[0.00, 0.00, 0.00]`, measured §5.5), so "tier missing" and "tier is
genuinely zero" are indistinguishable by value.

**This is why P1 cannot be implemented inside `core/engine/`.** It has to live at the
application boundary, where `snapshot.pool.feeTier` is visible. That is a refinement of
the previous package's P1, and §6 states it as such.

---

## 2. Economic semantics: six cost components, and what can be established about each

The engine models one cost line and calls it `swapCost`. Economically that line is a sum
of **six** things, of which it models three (one of them wrongly, until A24) and two not
at all. The table below is the audit's core finding: the pool fee tier is **one** of the
six, and it is the only one that is a property of the pool.

| # | component | who pays | who receives | pool-dependent? | route-dependent? | API-establishable? | status today |
|---|---|---|---|---|---|---|---|
| 1 | **pool fee** (revenue side) | every swapper in the pool | the LPs, pro rata | **yes** — the pool contract | no | **no** — `pool_fee_percentage` null 6/6 committed, 100/100 live | configured assumption (`dexDefaults`, 6/9 snapshots) |
| 2 | **pool fee on entry/exit** (cost side) | the entrant | the pool's LPs — *including the entrant* | **yes** — the same tier as row 1 | no, *provided the route goes through this pool* | no | **fixed 0.25% constant — the A24 defect** |
| 3 | **router / aggregator fee** | the swapper | the router | no | **yes** | **no** — Jupiter returns `platformFee: null` | **not modelled** |
| 4 | **price impact** | the swapper (as worse execution) | the pool's LPs / arbitrageurs | yes (depth) | **yes** (split across pools) | indirectly, via `reserve_in_usd` → `estimateSlippage` | **estimated**, labelled "slippage estimate" everywhere |
| 5 | **network fee** (Solana base) | the signer | the validator | no | no | no | configured constant `$0.02` |
| 6 | **priority fee** (compute units) | the signer | the validator | no | indirectly (longer route ⇒ more CUs) | **no** from Coingecko; Jupiter returns `prioritizationFeeLamports` | **not modelled** |

Rows 1 and 2 are **the same quantity viewed from opposite sides**. A24 is the statement
that they must be equal. Rows 3, 4, 5 and 6 are the ones that make up *the user's swap
execution cost*, and only row 4 is modelled at all.

### 2.1 Evidence that row 1 ≠ row 3: the venue-restricted quote

If "pool fee tier = user swap execution cost" were true, a route restricted to a 0.30%
venue would cost about 0.30%. Measured, $10,000 of SOL → USDC, same moment, one venue at a
time:

| route restriction | HTTP | total cost vs best route | of which price impact | residual (fee + spread) |
|---|---|---|---|---|
| none (all venues) | 200 | 0.00000% | 0.00420% | −0.00420% |
| `dexes=Orca` | **400** `NO_ROUTES_FOUND` | — | — | — |
| `dexes=PancakeSwap V3 (Solana)` | **400** `NO_ROUTES_FOUND` | — | — | — |
| `dexes=Raydium CLMM` | 200 | **0.08977%** | 0.12480% | −0.03504% |
| `dexes=Meteora DLMM` | 200 | **0.14371%** | 0.17873% | −0.03502% |
| `dexes=Whirlpool` | 200 | **0.05834%** | 0.09339% | −0.03505% |

Two findings:

- The whole-route cost through a *single* concentrated venue at $10,000 is
  **0.06–0.14%**, not the 0.30% tier. The tier is an input to the cost, not the cost.
- The two venues whose tier this product actually tracks for its SOL/USDC pools
  (Orca, PancakeSwap v3) **cannot route this trade at all** at that size. So there is no
  observation of "the user's swap cost" on either of them to compare against.

### 2.2 Evidence that the quote is not the position's entry cost

For the two committed SOL/USDC pools, at three sizes, the aggregator's `routePlan`
`ammKey` never names the pool being LP'd:

| committed pool | size | route | `routeUsesThePool` |
|---|---|---|---|
| `Czfq3xZZ` (orca SOL/USDC) | $100 / $1,000 / $10,000 | BisonFi · BisonFi · Hadron > BisonFi | **false / false / false** |
| `3ucNos4N` (raydium-clmm SOL/USDC) | $100 / $1,000 / $10,000 | Raydium CLMM > Byreal · … | **false / false / false** |

So a quote measures *a different trade*, through *different pools*, paying *different
tiers*. Using it as the position's entry cost would be a worse error than the one A24
fixes: it would replace a labelled assumption with an unlabelled substitution.

### 2.3 The magnitude, stated so it cannot be mistaken for validation

| quantity | $10,000, SOL/USDC |
|---|---|
| aggregator total execution cost (best route) | **0.03448%** |
| of which price impact | 0.00600% |
| of which residual (fee + spread) | 0.02848% |
| model's total entry cost on Orca (deepest committed pool) | **0.17834%** |
| ratio | **5.17×** |

**This is not a validation of the model, and must not be presented as one.** The route did
not go through the committed pool; the aggregator paid other pools' fees, not Orca's
0.30%; the reference price is the $10 quote, not a mid; and it is one pair at one moment.
What it establishes is narrow and sufficient: **a real user's execution cost on this pair
at this size is on the order of hundredths of a percent, and the pool's fee tier is not
that number.**

### 2.4 Two cost defects A24 does *not* fix, disclosed so they are not mistaken for it

**(a) The pool fee is rebated to the entrant, and the engine does not model it.** The
entrant becomes an LP, so the pool fee it pays partly returns to it. The net cost of the
component is `poolFee · (1 − share)`, not `poolFee`. Measured:

| pool | reserve | size | share | pool-fee term | returned to self | self-rebate share |
|---|---|---|---|---|---|---|
| `Czfq3xZZ` | $17,768,458 | $1,000 | 0.0056% | $1.50 | $0.0001 | **0.006%** |
| `Czfq3xZZ` | $17,768,458 | $1,000,000 | 5.3281% | $1,500.00 | $79.92 | **5.328%** |
| `DPAU7wDy` | $2,273,761 | $1,000 | 0.0440% | $1.50 | $0.0007 | 0.044% |
| `DPAU7wDy` | $2,273,761 | $1,000,000 | 30.5459% | $1,500.00 | $458.19 | **30.546%** |

The engine charges the full term, so it **overstates** the pool-fee cost — by a negligible
amount at $1,000 and by 5.3%–30.5% at $1,000,000 on shallow pools. A24 does not fix this
and does not make it worse.

**(b) `exitCost === entryCost` is a modelling choice with a measured consequence.** Four
of the five committed pools are **100% one token at exit** (out of range), so a real exit
converts the whole position:

| pool | entry | spot | move | in range at exit? | base share at exit | quote share |
|---|---|---|---|---|---|---|
| `13MEx6gj` | 952.3954 | 768.5270 | −19.31% | **NO — one-sided** | 100.00% | 0.00% |
| `3ucNos4N` | 102.9477 | 68.7426 | −33.23% | **NO — one-sided** | 100.00% | 0.00% |
| `Czfq3xZZ` | 102.9477 | 68.7426 | −33.23% | **NO — one-sided** | 100.00% | 0.00% |
| `DPAU7wDy` | 175.9529 | 143.4989 | −18.44% | **NO — one-sided** | 100.00% | 0.00% |
| `FjuBy7jj` | 149.6143 | 138.7616 | −7.25% | yes | 84.57% | 15.43% |

The engine charges `swappedFraction = 0.5` on both legs. On the four one-sided pools the
real exit swap converts **1.0**, so the exit pool-fee is **understated by 2×** — the
opposite direction from A24's overcharge on a 0.25%-assumed pool, and A24 does not fix it.

Both are recorded here so that a reader cannot attribute them to A24, and so that a later
review does not rediscover them as if they were new.

---

## 3. The four alternatives, compared

### 3.1 Option A — fixed configurable constant (today)

`config.costs.swapFee = 0.0025`, one number for every pool on every venue.

- **Accuracy:** right only for a 0.25% pool. A 0.01% pool is overcharged 25× on its pool
  fee; a 4% pool is undercharged 16×. `rebalanceCost` multiplies the error by `2 × exits`.
- **Limitation that matters:** the revenue line already charges `params.feeTier`, so the
  two lines describe the same pool at two different fees. On a 0.01% pool the cost line is
  **6×** the revenue line (measured, `docs/methodology.md` §3.6).
- **Complexity:** zero.
- **Reproducibility:** perfect — one config constant, inside the hash.
- **Verdict:** this is the defect, not an option.

### 3.2 Option B — venue-specific labelled tier (`params.feeTier`) — the A24 change

- **Accuracy:** the cost line charges exactly the tier the revenue line credits. Internally
  consistent by construction. Still an **assumption** about the pool, not a measurement —
  and 3 of 9 committed snapshots have no tier at all.
- **Limitation:** it fixes row 2 of §2, and nothing else. Rows 3, 5 and 6 remain unmodelled
  and row 4 remains an estimate. It is not a swap-execution-cost model and must not be
  described as one.
- **Complexity:** one line at `simulate.ts:182`, plus deleting `config.costs.swapFee` so
  there is one definition rather than two.
- **Reproducibility:** perfect, once the tier is in `params` — which it already is.
- **Measured spread it closes:** on the fixture, `entryCost` moves `$1.359501 → $1.609501`
  and `netUsd` moves `$450.535312 → $448.535312`. Across the seven runnable pools at
  $10,000 it moves `netUsd` by $0.00 (both 0.25% pools), −$20.00 (Orca, twice), −$25.00
  (meteora), −$30.00 (meteora). §5.1.
- **Verdict:** **approve the arithmetic.** Reject the framing (§0.1).

### 3.3 Option C — actual route quote

Fetch a Jupiter quote for the position's size and use its realised cost.

- **Accuracy:** would be the highest, *if the quote measured the same trade*. It does not.
  Measured: `routeUsesThePool = false` on both committed SOL/USDC pools at every size
  tried (§2.2). The quote pays other pools' tiers.
- **Reachability:** **not reachable as a substitute.** `dexes=Orca` and
  `dexes=PancakeSwap V3 (Solana)` both return `HTTP 400 NO_ROUTES_FOUND` at $10,000 — the
  two venues whose tiers this product tracks cannot be quoted at the size that matters.
- **What the quote does and does not contain:** top-level keys are
  `inputMint, inAmount, outputMint, outAmount, otherAmountThreshold, swapMode, slippageBps,
  platformFee, priceImpactPct, routePlan, contextSlot, timeTaken, swapUsdValue,
  mostReliableAmmsQuoteReport, longtailMarketQuoteReport, useIncurredSlippageForQuoting,
  useRewards, loadedLongtailToken, instructionVersion, transactionVersion`.
  `platformFee` is `null`; no key inside `swapInfo` matches `/fee|cost|tier/`; and
  `swap-instructions` exposes only `prioritizationFeeLamports` (0 in the sample) and
  `computeUnitLimit` (1,400,000). **There is no pool-fee or tier field anywhere in the
  response.** So even a perfect route could not tell you which tier it paid.
- **Reproducibility:** **fails the product's central claim.** A quote is a live,
  route-dependent, time-dependent value. It cannot be re-derived years later from a
  committed snapshot, so it cannot be inside `resultHash`, so the receipt would no longer
  prove the arithmetic.
- **Complexity:** a new adapter (`adapters/jupiter/` holds only `.gitkeep` today), a
  network call in a product that keeps every Coingecko call in `scripts/`, and a cached
  value whose staleness would need its own disclosure.
- **Verdict:** **reject.** Not because quotes are bad, but because this quote is a
  different trade and because a live number cannot enter a verifiable receipt.

### 3.4 Option D — user-provided tier

The user types the tier; the product never invents one.

- **Accuracy:** as good as the user. It is the only option that can be *correct* on a pool
  with no API data, and it is honest about who supplied the number.
- **Limitation:** it is not a measurement either, and it needs a provenance label — which
  already exists (`FeeTierSource = "api" | "dex-default" | "user"`, rendered by
  `FEE_SOURCE_CLAIM` / `FEE_SOURCE_SHORT`).
- **Complexity:** zero new machinery. **This is already what the configurator does** when
  a tier is unrecorded: `prefillFeeTier` → `typicalTier` → `null` → empty field →
  `readSpec` rejects → `buildParams` returns `null`. Verified by reading the chain, not
  assumed.
- **Reproducibility:** perfect — a typed tier lands in `params`, which is inside
  `resultHash`.
- **Verdict:** **this is the right behaviour, and it is already implemented on one path.**
  What is missing is that the engine, receipt and `verify.mjs` paths have no equivalent
  gate (§4.3).

### 3.5 Comparison

| | accuracy on a known pool | accuracy on an unknown pool | reproducible in a receipt | reachable from this API | complexity | conflates tier with execution cost? |
|---|---|---|---|---|---|---|
| **A** fixed constant | low — wrong on every non-0.25% pool | low, and silently | yes | yes | none | **yes** — a fixed "swap fee" reads as a swap cost |
| **B** venue/pool tier | **internally consistent** | refuses (with P1) | yes | yes | one line | **no**, if named correctly |
| **C** route quote | high, for a *different* trade | n/a | **no** | **no** | high | no — but it *is* the execution cost, so it would replace the concept, not refine it |
| **D** user-typed tier | as good as the user | as good as the user | yes | yes | none (exists) | no |

---

## 4. Why the configurator requires a fee tier, and whether that requirement is right

### 4.1 The requirement is revenue-driven, not execution-cost-driven

`computeDailyFee` computes `volumeUsd × feeTier × share × fractionInRange`, and
`assertFactors` (`daily-fee.ts:104-107`) requires a finite, non-negative `feeTier`. There
is no other source for it anywhere in `core/engine/`. So a tier is **required by
construction** for the revenue line — the line that produces `fee.low/mid/high`, the line
the whole product is about.

Measured, to show the requirement is real and not a formality:

| `feeTier` | fee band `[low, mid, high]` on `Czfq3xZZ` / 2026-12-04 |
|---|---|
| `0` | `[0.00, 0.00, 0.00]` |
| `0.003` | `[3762.86, 7523.61, 15038.75]` |

And the cost line at the same tier (`Czfq3xZZ`, $10,000):

| `feeTier` | pool-fee term | slippage term | gas | `entryCost` |
|---|---|---|---|---|
| 0.00% | $0.00 | $2.8140 | $0.02 | $2.8340 |
| 0.25% | $12.50 | $2.8140 | $0.02 | $15.3340 |
| 0.30% | $15.00 | $2.8140 | $0.02 | $17.8340 |
| 4.00% | $200.00 | $2.8140 | $0.02 | $202.8340 |

**So the field is needed for both lines — but for different reasons.** The revenue line
cannot run without it. The cost line can run without it, and does today, by substituting a
constant. That asymmetry is the defect. After A24 the field is needed for both, which is
why the unresolved-tier question becomes blocking rather than cosmetic.

### 4.2 Why the product does not simply invent a tier

`config.feeTier.dexDefaults` covers five DEX ids. The committed snapshots use four, and one
is absent:

| dex | in `dexDefaults` | committed snapshots |
|---|---|---|
| `orca` | 0.003 | 2 |
| `meteora` | 0.003 | 3 |
| `raydium-clmm` | 0.0025 | 3 |
| **`pancakeswap-v3-solana`** | **absent** | **2** |
| `raydium` | 0.0025 | 0 |
| `pumpswap` | 0.0025 | 0 |

No venue here has a "default" tier in the sense the name suggests. Raydium CLMM publishes
four (0.01%, 0.05%, 0.25%, 1%) bound to an `AmmConfig` chosen at pool creation; Orca
publishes nine and states each tier for a pair is a *separate pool*; PancakeSwap v3 on
Solana lists seventeen from 0.01% to 4%. That is why the copy says *"a typical tier for
this venue, not your pool's tier"* rather than "the DEX default" — the wording was
corrected in an earlier stage and the correction was right.

Measured spread on a PancakeSwap pool across tiers the venue actually offers
(`4sC7TFsm`, $10,000, revenue held fixed):

| assumed tier | `entryCost` | pool-fee total over the run | `fee.mid` at that tier |
|---|---|---|---|
| 0.01% | $23.1936 | $1.00 | $11.74 |
| 0.05% | $25.1936 | $5.00 | $58.69 |
| 0.25% | $35.1936 | $25.00 | $293.46 |
| 1.00% | $72.6936 | $100.00 | $1173.85 |
| 4.00% | $222.6936 | $400.00 | $4695.38 |

**A 9.6× spread in the entry cost and a 400× spread in revenue across tiers the venue
offers.** Any single number chosen here is wrong for most of its pools. This is the
measurement behind rejecting option B (invent 0.05%).

### 4.3 The form enforces it; the engine, receipt and verifier do not

The configurator chain, read end to end:

```
app/src/state/fee-prefill.ts        prefillFeeTier(snapshot)
  → snapshot.pool.feeTier if non-null
  → typicalTier(snapshot.pool.dex, APP_CONFIG.feeTier)   // null for pancakeswap-v3-solana
  → null
app/src/pages/configurator/FeeTierField.tsx:59-79   note() → "a tier is not recorded for this venue"
app/src/pages/configurator/param-fields.ts:101-109  readSpec(SPECS.feeTier, "") → { value: null, error: "Fee tier is required." }
app/src/pages/configurator/param-fields.ts:211-224  buildParams → null while any field is unreadable
```

So **the PancakeSwap run is already blocked in the UI today**, before A24. Option D is
therefore not new behaviour for the form. It *is* new behaviour for:

- `core/engine/` — which sees a bare `number` and cannot distinguish typed from defaulted;
- `application/run-simulation.ts` — no gate;
- `application/verify-result.ts:109-114` — compares `engineVersion` only, never provenance;
- `scripts/verify.mjs` / `scripts/lib/verify-report.mjs:50-54` — compares
  `receipt.engineVersion` against `config.version`, and the recompute at `:213-234` uses
  the **current** `config.json`.

**Refinement of P1.** The previous package asked "refuse, invent, or keep 0.25%". The
trace above says *where* the refusal must live, and it is not in `simulate()`: the engine
cannot see provenance, and `feeTier === 0` is a legal value so it cannot be used as a
sentinel. The gate belongs at the application boundary, where `snapshot.pool.feeTier` is
readable. §6.2 states this as a redefinition rather than an approval.

---

## 5. Downstream effects, measured with single-variable isolation only

**Method, stated before the numbers.** Every table below changes **exactly one thing**:
`config.costs.swapFee`, from `0.0025` to `params.feeTier`. `params`, the snapshot, the
candles, the IL model, the revenue line and the config version are untouched. A24's real
implementation changes `params.feeTier` as well, which moves the revenue line — that is a
**different** experiment and is deliberately not run here, because attributing a combined
delta to the cost component would be wrong.

Proof that the isolation held (§5.8): the `fee.low/mid/high` and `ilUsd` terms are
**byte-identical** between the two runs on all seven runnable pools.

### 5.1 The cost line, per pool, at $10,000 / ±10% / 90 days

| pool | date | dex | tier | src | `entryCost` today | `entryCost` after | Δ/leg | exits | Δ total | Δ `netUsd` | health | rebalance tax |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `13MEx6gj` | 12-04 | meteora | 0.30% | dex-default | $30.2669 | $32.7669 | +$2.50 | 4 | +$25.00 | **−$25.00** | 73.7→73.0 | 0.2268→0.2456 |
| `3ucNos4N` | 12-02 | raydium-clmm | 0.25% | dex-default | $21.4701 | $21.4701 | $0.00 | 3 | $0.00 | $0.00 | 74.9→74.9 | 0.0248→0.0248 |
| `3ucNos4N` | 12-04 | raydium-clmm | 0.25% | dex-default | $21.8270 | $21.8270 | $0.00 | 3 | $0.00 | $0.00 | 73.2→73.2 | 0.0258→0.0258 |
| `Czfq3xZZ` | 12-02 | orca | 0.30% | dex-default | $15.1462 | $17.6462 | +$2.50 | 3 | +$20.00 | **−$20.00** | 75.4→75.4 | 0.0120→0.0139 |
| `Czfq3xZZ` | 12-04 | orca | 0.30% | dex-default | $15.3340 | $17.8340 | +$2.50 | 3 | +$20.00 | **−$20.00** | 73.7→73.6 | 0.0122→0.0142 |
| `DPAU7wDy` | 12-04 | meteora | 0.30% | dex-default | $34.5100 | $37.0100 | +$2.50 | 5 | +$30.00 | **−$30.00** | 60.4→60.4 | 0.5949→0.6380 |
| `FjuBy7jj` | 12-04 | raydium-clmm | 0.25% | dex-default | $32.1834 | $32.1834 | $0.00 | 5 | $0.00 | $0.00 | 87.5→87.5 | 0.1457→0.1457 |
| `4sC7TFsm` | both | pancakeswap-v3-solana | **null** | — | **blocked** | — | — | — | — | — | — | — |

Two facts the table makes unavoidable:

- **The change is exactly zero on both 0.25% pools.** A24 is not a general repricing; it is
  a correction that is invisible where the constant happened to be right.
- **The two PancakeSwap snapshots cannot be measured at all.** They are the pools the
  product most needs the fix on, and they are the two the fix cannot reach without P1.

The identity behind every row, verified arithmetically:

```
Δtotal = Δswap × (2 + 2 × exits),   Δswap = size × (tier − 0.0025) × swappedFraction
```

Measured vs predicted, all seven pools: **max |diff| = 5.68e−14** (§5.9).

### 5.2 `breakEvenDay`

Unchanged on all seven runnable pools at $10,000 / ±10% / 90d (5→5, 15→15, 33→33, 8→8,
10→10, 6→6, 35→35). Consistent with `assemble-summary.ts:73-76`, which excludes
`rebalanceCost` from the threshold and so sees only the entry+exit legs — and those move by
$2.50 against fee accumulations in the thousands.

### 5.3 The fixture, decomposed

The committed receipt (`3ucNos4N` / 2026-12-02, `$1,000`, `feeTier: 0.003`), term by term:

| term | value |
|---|---|
| `size` | $1,000 |
| `swappedFraction` | 0.5 |
| `config.costs.swapFee` (what the code reads) | 0.0025 |
| `params.feeTier` (what the revenue line reads) | 0.003 |
| `slippagePct` | 0.008950% |
| `gasUsd` | $0.02 |
| pool-fee term **today** | $1.250000 |
| pool-fee term **after A24** | $1.500000 |
| slippage term | $0.089501 |
| `entryCost` **today** | **$1.359501** (engine reports `$1.359501`) |
| `entryCost` **after A24** | $1.609501 |
| Δ per leg | $0.250000 |
| exits = 3, mult = 8 ⇒ Δ total | $2.000000 |
| `fee.mid` | $624.162527 |
| `netUsd` today → after | $450.535312 → **$448.535312** |
| `netPct` today → after | 45.053531% → **44.853531%** |

Shares of the shipped cost line: pool fee **91.95%**, slippage estimate 6.58%, gas 1.47%.
After A24: 93.20% / 5.56% / 1.24%.

**This is the single most important number in the document.** On the committed fixture,
**92% of the cost line is the pool fee**, and the pool fee is the one component the product
cannot measure. The slippage estimate — the component that is at least derived from a
measured `reserve_in_usd` — is 6.6%. A product that called this line "the swap cost" would
be attributing a 92% assumption to a measured quantity.

### 5.4 At $1,000,000 the same substitution

| pool | date | slippage | Δ entry | mult | Δ `netUsd` | `netPct` before → after |
|---|---|---|---|---|---|---|
| `13MEx6gj` | 12-04 | 5.000% | +$250.00 | 10 | **−$2,500.00** | −43.916% → −44.166% |
| `Czfq3xZZ` | 12-02 | 2.626% | +$250.00 | 8 | **−$2,000.00** | 33.943% → 33.743% |
| `Czfq3xZZ` | 12-04 | 2.814% | +$250.00 | 8 | **−$2,000.00** | 29.311% → 29.111% |
| `DPAU7wDy` | 12-04 | 5.000% | +$250.00 | 12 | **−$3,000.00** | −57.971% → −58.271% |
| `3ucNos4N` | both | 5.000% | $0.00 | 8 | $0.00 | unchanged |
| `FjuBy7jj` | 12-04 | 5.000% | $0.00 | 12 | $0.00 | unchanged |

The slippage cap binds at `size > 0.1 × reserve` (`cap/coefficient = 0.05/0.5`), and it
binds **within** `clamps.size.max = $10,000,000` on all six committed pools:

| pool | reserve | size at which the cap binds | binds inside the clamp? |
|---|---|---|---|
| `13MEx6gj` | $2,817,395 | $281,739 | **yes** |
| `3ucNos4N` | $5,372,277 | $537,228 | **yes** |
| `4sC7TFsm` | $2,198,891 | $219,889 | **yes** |
| `Czfq3xZZ` | $17,768,458 | $1,776,846 | **yes** |
| `DPAU7wDy` | $2,273,761 | $227,376 | **yes** |
| `FjuBy7jj` | $2,542,790 | $254,279 | **yes** |

So at large sizes the slippage term saturates at 5% and the pool-fee term keeps growing —
which is the opposite of what a real depth-based cost does, and is a second reason the
"swap cost" label is unsafe.

### 5.5 How much of the cost line is assumption: the slippage coefficient sweep

Single variable: `config.costs.slippageCoefficient`. Everything else fixed, $10,000.

| coefficient | Orca slippage | Orca `entryCost` | slippage share | DPAU7wDy slippage | DPAU7wDy `entryCost` | slippage share |
|---|---|---|---|---|---|---|
| 0 | 0.0000% | $15.0200 | 0.0% | 0.0000% | $15.0200 | 0.0% |
| 0.25 | 0.0141% | $16.4270 | 8.6% | 0.1100% | $26.0150 | 42.3% |
| **0.5 (config)** | 0.0281% | $17.8340 | **15.8%** | 0.2199% | $37.0100 | **59.4%** |
| 1 | 0.0563% | $20.6480 | 27.3% | 0.4398% | $59.0000 | 74.5% |
| 5 | 0.2814% | $43.1598 | 65.2% | 2.1990% | $234.9200 | 93.6% |
| 10 | 0.5628% | $71.2995 | 78.9% | 4.3980% | $454.8200 | **96.7%** |

On a shallow pool the *unmeasured* coefficient dominates the *unmeasured* tier. So
correcting the tier while leaving the coefficient at an uncalibrated `0.5` is a partial
correction — worth making, but not worth claiming as accuracy.

### 5.6 Stability, isolated (only `config.costs.swapFee` changes)

`size = $10,000`, `lookback = 90`, `includeCosts = true`. Survival = share of windows with
`netUsd > 0`, which is exactly what `stability-row.ts:68` tests.

| pool | width | window | survival before | after | **Δ pp** |
|---|---|---|---|---|---|
| `13MEx6gj` | ±5% | 14d | 36.00% | 28.67% | **−7.33** |
| `13MEx6gj` | ±5% | 30d | 41.04% | 35.82% | **−5.22** |
| `13MEx6gj` | ±10% | 30d | 75.37% | 71.64% | −3.73 |
| `13MEx6gj` | ±10% | 7d | 63.69% | 62.42% | −1.27 |
| `DPAU7wDy` | ±10% | 7d | 52.14% | 46.43% | **−5.71** |
| `DPAU7wDy` | ±5% | 7d | 17.14% | 12.86% | −4.29 |
| `DPAU7wDy` | ±10% | 14d | 57.89% | 54.14% | −3.76 |
| `DPAU7wDy` | ±20% | 7d | 79.29% | 76.43% | −2.86 |
| `Czfq3xZZ` | ±1% | 30d | 22.87% | 20.74% | −2.13 |
| `Czfq3xZZ` | ±1% | 14d | 40.20% | 38.24% | −1.96 |
| `Czfq3xZZ` | ±1% | 7d | 50.24% | 48.34% | −1.90 |
| `3ucNos4N`, `FjuBy7jj` (both 0.25%) | all | all | — | — | **0.00** |

**Worst move: −7.33 percentage points** (`13MEx6gj`, ±5% / 14d). Every cell has 0 failures,
so no window dropped out and no cell is a sample-size artifact.

This matters because the Stability grid is a *published surface* and the result page does
not show it. A user who runs the result page at ±10% / 90d and then opens Stability sees a
different arithmetic than the one their receipt covers.

### 5.7 Rolling entry distribution, isolated

`horizon = 30`, `minEntryDates = 10`, `size = $10,000`, `width = 10`.

| pool | tier | n | win rate before → after | **Δ pp** | median before → after | **Δ median** | p5 before → after |
|---|---|---|---|---|---|---|---|
| `13MEx6gj` | 0.30% | 134 | 0.7537 → 0.7164 | **−3.73** | 146.3205 → 133.8721 | **−$12.45** | −169.4840 → −194.2340 |
| `DPAU7wDy` | 0.30% | 117 | 0.5897 → 0.5641 | **−2.56** | 59.0963 → 36.1920 | **−$22.90** | −207.6754 → −225.6754 |
| `Czfq3xZZ` | 0.30% | 188 | 0.8564 → 0.8564 | 0.00 | 2031.8927 → 2016.8927 | −$15.00 | −437.2815 → −447.2815 |
| `3ucNos4N` | 0.25% | 189 | 0.6720 → 0.6720 | 0.00 | 663.3817 → 663.3817 | $0.00 | unchanged |
| `FjuBy7jj` | 0.25% | 146 | 0.2945 → 0.2945 | 0.00 | −235.7300 → −235.7300 | $0.00 | unchanged |

**Worst move: −3.73 pp win rate and −$22.90 median** (`DPAU7wDy`). Zero failures in every
row.

### 5.8 Proof the isolation held

`fee.low`, `fee.mid`, `fee.high` and `ilUsd` compared between the shipped config and the
cost-only-changed config, all seven runnable pools:

| pool | `fee.mid` | identical? | `ilUsd` | identical? |
|---|---|---|---|---|
| `13MEx6gj` | 1067.423123 | true | −57.240882 | true |
| `3ucNos4N` (12-02) | 5192.989888 | true | −1627.512073 | true |
| `3ucNos4N` (12-04) | 5071.121405 | true | −1844.458308 | true |
| `Czfq3xZZ` (12-02) | 7598.324476 | true | −1627.627751 | true |
| `Czfq3xZZ` (12-04) | 7523.606239 | true | −1844.458308 | true |
| `DPAU7wDy` | 580.080979 | true | −51.739511 | true |
| `FjuBy7jj` | 2209.312819 | true | −144.521694 | true |

**All revenue and IL terms byte-identical across the cost-only change: true.** Every delta
in §5.1–§5.7 is therefore attributable to the cost line and to nothing else.

### 5.9 The identity check

| pool | date | measured Δtotal | predicted `Δswap × (2 + 2·exits)` | difference |
|---|---|---|---|---|
| `13MEx6gj` | 12-04 | $25.000000 | $25.000000 | 5.68e−14 |
| `3ucNos4N` | 12-02 | $0.000000 | $0.000000 | 0 |
| `3ucNos4N` | 12-04 | $0.000000 | $0.000000 | 0 |
| `Czfq3xZZ` | 12-02 | $20.000000 | $20.000000 | −1.42e−14 |
| `Czfq3xZZ` | 12-04 | $20.000000 | $20.000000 | 1.42e−14 |
| `DPAU7wDy` | 12-04 | $30.000000 | $30.000000 | 0 |
| `FjuBy7jj` | 12-04 | $0.000000 | $0.000000 | 0 |

### 5.10 `resultHash` moves even when `includeCosts: false`

`assemble-summary.ts:63-66` stores the cost terms unconditionally. Measured on the same
snapshot and the same params except the toggle:

| `includeCosts` | `netUsd` | `entryCost` | `resultHash` |
|---|---|---|---|
| true | 5556.4761 | 15.3340 | `sha256:ef06526f…1dd8f` |
| false | 5679.1479 | 15.3340 | `sha256:9cbd58fe…efc773` |

So A24 is a hash-moving change on **every** receipt, not only the ones where costs affect
the answer. This is a fact about the change's blast radius, not an argument against it.

### 5.11 The regression risk, stated honestly

A24 replaces one wrong constant with one assumed tier. Where the true tier *is* 0.25%, today
is right and A24 is right only if the snapshot's tier is also 0.25%. The full grid:

| true tier | venue assumes | today charges | A24 charges | today | A24 |
|---|---|---|---|---|---|
| 0.01% | 0.25% | 0.25% | 0.25% | wrong | wrong |
| 0.01% | 0.30% | 0.25% | 0.30% | wrong | wrong |
| 0.05% | 0.25% | 0.25% | 0.25% | wrong | wrong |
| 0.05% | 0.30% | 0.25% | 0.30% | wrong | wrong |
| **0.25%** | **0.25%** | 0.25% | 0.25% | **RIGHT** | **RIGHT** |
| **0.25%** | 0.30% | 0.25% | 0.30% | **RIGHT** | wrong |
| 0.30% | 0.25% | 0.25% | 0.25% | wrong | wrong |
| **0.30%** | **0.30%** | 0.25% | 0.30% | wrong | **RIGHT** |
| 1.00% | 0.25% | 0.25% | 0.25% | wrong | wrong |
| 1.00% | 0.30% | 0.25% | 0.30% | wrong | wrong |

A24 is strictly better on exactly one row, strictly worse on exactly one row, and
indifferent on the rest. **That is the honest framing of the change: it buys internal
consistency, not accuracy.** The accuracy comes from getting the tier right, which is P1
and, ultimately, from an API field that does not exist on Solana.

### 5.12 Tier provenance across the nine committed snapshots

| pool | date | dex | type | `feeTier` |
|---|---|---|---|---|
| `13MEx6gj` | 12-04 | meteora | unknown | `{value: 0.003, source: "dex-default"}` |
| `3ucNos4N` | 12-02 | raydium-clmm | clmm | **`null`** |
| `3ucNos4N` | 12-04 | raydium-clmm | clmm | `{value: 0.0025, source: "dex-default"}` |
| `4sC7TFsm` | 12-02 | pancakeswap-v3-solana | clmm | **`null`** |
| `4sC7TFsm` | 12-04 | pancakeswap-v3-solana | clmm | **`null`** |
| `Czfq3xZZ` | 12-02 | orca | clmm | `{value: 0.003, source: "dex-default"}` |
| `Czfq3xZZ` | 12-04 | orca | clmm | `{value: 0.003, source: "dex-default"}` |
| `DPAU7wDy` | 12-04 | meteora | unknown | `{value: 0.003, source: "dex-default"}` |
| `FjuBy7jj` | 12-04 | raydium-clmm | clmm | `{value: 0.0025, source: "dex-default"}` |

**`{"api": 0, "dex-default": 6, "user": 0, "null": 3}`.** Zero of nine snapshots have a
tier the API measured.

### 5.13 What the screen says today

`core/format/assumptions.ts:184-194`:

```
Net  including entry/exit cost $X · N rebalance · slippage Y%
```

A single "entry/exit cost" total that is **pool fee + slippage estimate + gas**, with the
split not shown and no word naming the pool fee. The label is not itself a conflation —
but it is the one place a reader would look for one, and it does not answer them.

**The split is computable at render time without touching the engine.** `params.feeTier`,
`params.swappedFraction` and `params.gasUsd` are all in the receipt's `params`, and
`slippageUsed` (`assumption-lines.ts:108-118`) already re-derives the slippage estimate
from the snapshot at render time. So the pool-fee term
`size × feeTier × swappedFraction` and the gas term are both available where the sentence
is built. **That means the disclosure half of A24 does not require a hash move** — it is a
format-layer change, exactly like the A5 copy fix that was already shipped hash-neutrally.

---

## 6. Recommendation, and the P1 verdict

### 6.1 Split A24 into two decisions

| # | change | moves `resultHash`? | needs P1? | ship |
|---|---|---|---|---|
| **A24a** | Split the cost assumption line into **pool fee / slippage estimate / gas**, and name the pool-fee term as the pool's fee tier with its provenance | **no** — format layer, derived from `params` + `snapshot` at render time | **no** | **now** |
| **A24b** | `swapFee ← params.feeTier` at `simulate.ts:182`; delete `config.costs.swapFee` | **yes** — every receipt | **yes** | after P1, with the 1.1.0 bump |

A24a is the answer to the question this document was commissioned to ask. It removes the
conflation from the product's language at zero hash cost, and it does so before the
arithmetic moves — so a judge reading the shipped 1.0.0 receipts sees the split, and a
later 1.1.0 receipt sees the split *and* the corrected arithmetic.

### 6.2 P1 — **redefine, then approve**

The previous package asked: refuse · invent 0.05% · keep 0.25%. **I recommend option A
(refuse), with the gate moved to the application boundary.** That is a redefinition, not a
plain approval, and here is why the plain version is not implementable:

- `SimParams.feeTier` is a bare `number`, so `simulate()` cannot tell a typed tier from a
  defaulted one. Provenance lives in `snapshot.pool.feeTier`, which is inside
  `snapshotHash` and unreachable from the engine.
- `clamps.feeTier.min = 0`, so a zero tier is legal. `feeTier === 0 ⇒ unknown` would be a
  false identity, not a gate.
- A zero tier is not harmless: it zeroes the revenue band too (`[0, 0, 0]`, measured), so
  a missing tier that fell back to `0` would silently turn a fee-earning pool into a
  fee-free one.

**The gate therefore goes where the provenance is:**

1. `application/run-simulation.ts` — refuse when `snapshot.pool.feeTier === null` **and**
   `typicalTier(dex, config)` returns `null`, unless the caller explicitly supplies a
   tier. This mirrors what `buildParams` already does in the form.
2. `application/verify-result.ts` — carry the resolved `FeeTierSource` beside the receipt
   (outside `resultHash`, like `resultId` and `createdAt`) so a verifier can say *which*
   tier the run used and who supplied it.
3. `scripts/verify.mjs` — needs the version pin from E5 regardless, because
   `verify-report.mjs:50-54` compares `receipt.engineVersion` against `config.version` and
   the recompute at `:213-234` uses the **current** `config.json`. A bump retires the
   committed fixture unless a pin exists.

**Option B (invent 0.05%) — rejected.** A 9.6× entry-cost spread and a 400× revenue spread
across tiers the venue actually offers (§4.2). Any single number is wrong for most of its
pools.

**Option C (keep 0.25%) — rejected.** It reintroduces the exact defect for exactly the
pools with no data, which is the worst possible subset to be wrong about.

### 6.3 The other four questions, answered

| # | question | verdict |
|---|---|---|
| **Q1** | Should the cost line use a route quote (option C of §3)? | **No.** Not reachable (`NO_ROUTES_FOUND` on both tracked venues), not the same trade (`routeUsesThePool = false`), and not reproducible in a receipt. |
| **Q2** | Should the product disclose the unmodelled components? | **Yes.** Router fee, priority fee and the self-rebate are named in §2 and in the methodology; the cost line should say which components it contains and which it does not. |
| **Q3** | Should the slippage coefficient be re-derived? | **Out of scope here, but flagged.** At `0.5` it is 15.8% of Orca's entry cost and 59.4% of `DPAU7wDy`'s; the cap saturates within `clamps.size.max` on all six pools. Correcting the tier while leaving this uncalibrated is a partial correction. |
| **Q4** | Should `exitCost === entryCost` stay? | **Yes, for now**, but it must be disclosed: four of five committed pools are 100% one token at exit, so the exit pool-fee is understated 2× there (§2.4b). This is a separate decision and must not be bundled into A24. |

### 6.4 The approval sheet

Approve or reject each line independently. Lines 1 and 2 are separable, and line 1 is
strictly cheaper.

```
[ ] A24a  split the cost assumption line into pool fee / slippage / gas   (no hash move)
[ ] A24b  swapFee <- params.feeTier at simulate.ts:182                    (moves resultHash)
[ ] E3    delete config.costs.swapFee once A24b lands                     (moves resultHash)
[ ] P1    refuse on an unresolved tier, gated in application/ + verify.mjs
[ ] E4    config.version 1.0.0 -> 1.1.0                                   (moves resultHash)
[ ] E5    verify.mjs --engine <version> pin                               (retires nothing)
[ ] E6    keep receipt-sample.json; add a v1.1.0 fixture                  (adds evidence)
[ ] Q2    name the three unmodelled components on the cost line           (no hash move)
[ ] Q4    disclose exitCost == entryCost as a known understatement        (no hash move)
```

**A24b cannot be coded until P1 is answered. A24a can be coded today.**

---

## 7. What I did not do, and what I am not claiming

**Not done, by the rules of this stage:**

- No source file, formula, fixture, receipt, config value or hash was changed.
- No alternative was implemented, not even partially.
- No `resultHash` or `engineVersion` was moved. `HEAD` is still `78600d8`.
- No migration file was written.
- Nothing was committed.
- No existing document was edited. This is a new file.
- **No simulation was re-run with more than one changed parameter.** Every delta in §5
  changes `config.costs.swapFee` and nothing else, and §5.8 proves the revenue and IL
  terms were byte-identical across the pair. An earlier probe in this stage changed
  `feeTier` as well and reported a combined delta of +$177.90; that number was wrong for
  exactly this reason and is **not** reproduced anywhere in this document.
- No probe script, `.txt` output or scratch file was left behind.

**What I am not claiming:**

- **That A24 makes the cost line accurate.** It makes it internally consistent. Where the
  true tier is 0.25% and the snapshot assumes 0.30%, A24 is *worse* than today (§5.11).
- **That the aggregator quote validates the model.** It does not; it measures a different
  trade through different pools (§2.2).
- **That the pool fee tier is knowable.** It is `null` on 6 of 6 committed pools and 100 of
  100 live Solana pools across 11 DEXes. Every tier in this product is an assumption with a
  provenance label, and after A24 the cost line inherits that.
- **That A24 fixes the cost line.** It fixes one component of six. The self-rebate, the
  exit composition, the router fee and the priority fee are all still missing (§2.4, §6.3).
- **That P1 as previously worded is implementable.** It is not, inside `core/engine/`. §6.2
  is a redefinition, and the previous package's P1 should be read as superseded by it.

---

## Appendix — measurement provenance

Every figure above was produced by a read-only probe against the committed repository and
the live APIs on 2026-12-05. The probes were deleted after the numbers were recorded; the
repository was verified to be byte-identical before and after, except for this file.

| section | what was measured | source |
|---|---|---|
| §1 | dependency trace | committed source at `78600d8`, read directly |
| §2.1 | venue-restricted quotes | Jupiter `GET /swap/v1/quote` with `dexes=` |
| §2.2 | route membership | `routePlan[].swapInfo.ammKey` vs committed pool addresses |
| §2.3 | observed vs modelled cost | Jupiter quote + `computeSwapCost` |
| §2.4 | self-rebate, exit composition | `shareOfPool`, `computeBounds`, CLMM token amounts |
| §4.1 | revenue requirement for a tier | `computeFeeBandSeries` at `feeTier ∈ {0, 0.003}` |
| §4.2 | PancakeSwap tier spread | `computeSwapCost` + `simulate` over 5 tiers |
| §4.3 | form chain | `fee-prefill.ts`, `param-fields.ts`, `FeeTierField.tsx` read directly |
| §5.1–§5.5 | cost-line isolation | `simulate` × 2 configs per pool, 7 pools |
| §5.6 | Stability | `stabilityRowAt` × 2 configs, 5 pools × 5 widths × 5 windows |
| §5.7 | Rolling | `computeOutcomes` + `summarizeOutcomes` × 2 configs, 5 pools |
| §5.8 | isolation proof | `fee.{low,mid,high}` and `ilUsd` compared pairwise |
| §5.10 | hash under `includeCosts: false` | `buildReceipt` at both toggle values |
| §5.12 | tier provenance | the nine committed snapshot files |

**Live API re-checks, 2026-12-05:**

- `GET /onchain/networks/solana/pools/{address}` on all six committed pools:
  `pool_fee_percentage` is `null` on **6 of 6**. `reserve_in_usd` is present on all six. No
  other key matches `/fee|cost|slippage|impact|route/i` except `pool_fee_percentage`.
- Jupiter `GET /swap/v1/quote` returns HTTP 200 with no pool-fee or tier field at top level
  or inside `swapInfo`. `platformFee: null`.
- Jupiter `POST /swap/v1/swap-instructions` exposes `prioritizationFeeLamports` (0) and
  `computeUnitLimit` (1,400,000) and no LP-fee field at any depth ≤ 3.

**Repository state at the end of this review:** `HEAD = 78600d8`, `git status` 34 entries
before and 35 after (34 pre-existing + this file), `config.version = 1.0.0`,
`tests/fixtures/receipt-sample.json` untouched, `npm run verify` **MATCH**
(`sha256:c7ade67e…bbd5b2`).
