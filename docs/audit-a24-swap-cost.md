# A24 — the swap-cost line does not use the pool's fee tier

**Status:** audit only. No code changed, no `resultHash` moved, no fixture touched.
**Date:** 2026-12-05
**Verdict:** confirmed. The cost line charges a **fixed 0.25%** to every pool at
every fee tier, while the revenue line charges the pool's own tier. On a 0.01%
pool the two lines differ by 25× on the one cost the product calls certain.

---

## 1. What the code does

`core/engine/costs/swap-cost.ts`:

```
cost = sizeUsd * (swapFee * swappedFraction + slippagePct) + gasUsd
```

`core/engine/simulate.ts:180-186`:

```ts
const swapCost = computeSwapCost({
  sizeUsd: params.size,
  swapFee: input.config.costs.swapFee,   // <- the global constant
  slippagePct,
  gasUsd: params.gasUsd,
  swappedFraction: params.swappedFraction,
});
```

`config/config.json`:

```json
"costs": { "swapFee": 0.0025, "gasUsd": 0.02, "slippageCoefficient": 0.5, "slippageCap": 0.05 }
```

`params.feeTier` — the tier the user chose, the one that drives the **revenue**
line via `computeFeeBandSeries` — is never read on the cost path. The two lines
therefore describe the same pool at two different fee tiers.

### Proof, not inference

Same snapshot, same $10,000, same width, only `feeTier` changed from 0.0001 to
0.003:

| pool | dex | entryCost @ 0.01% | entryCost @ 0.30% | fee.mid @ 0.01% | fee.mid @ 0.30% |
|---|---|---|---|---|---|
| 13MEx6gj | meteora | $30.2669 | **$30.2669** | $5.19 | $155.57 |
| 3ucNos4N | raydium-clmm | $21.8270 | **$21.8270** | $29.85 | $895.53 |
| 4sC7TFsm | pancakeswap-v3-solana | $35.2587 | **$35.2587** | $9.54 | $286.14 |
| Czfq3xZZ | orca | $15.3340 | **$15.3340** | $29.57 | $887.13 |
| DPAU7wDy | meteora | $34.5100 | **$34.5100** | $14.92 | $447.61 |
| FjuBy7jj | raydium-clmm | $32.1834 | **$32.1834** | $50.99 | $1,529.80 |

`entryCost` is byte-identical across a 30× tier change; `fee.mid` scales 30×. One
of those two numbers is wrong, and it is the cost.

---

## 2. What the entry cost is actually made of

$10,000 entry, `swappedFraction = 0.5`, tier as recorded:

| pool | dex | tier used | pool-fee term | slippage term | gas | total | pool fee share |
|---|---|---|---|---|---|---|---|
| 13MEx6gj | meteora | 0.003 | $12.5000 | $17.7469 | $0.02 | $30.2669 | 41.3% |
| 3ucNos4N | raydium-clmm | 0.0025 | $12.5000 | $9.3070 | $0.02 | $21.8270 | 57.3% |
| 4sC7TFsm | pancakeswap-v3-solana | *(none)* | $12.5000 | $22.7387 | $0.02 | $35.2587 | 35.5% |
| Czfq3xZZ | orca | 0.003 | $12.5000 | $2.8140 | $0.02 | $15.3340 | 81.5% |
| DPAU7wDy | meteora | 0.003 | $12.5000 | $21.9900 | $0.02 | $34.5100 | 36.2% |
| FjuBy7jj | raydium-clmm | 0.0025 | $12.5000 | $19.6634 | $0.02 | $32.1834 | 38.8% |

The pool-fee term is the **same $12.50 on every pool** because it is
`10000 × 0.0025 × 0.5` regardless of venue. On Orca it is 81.5% of the cost line.

### The overcharge, measured

A 0.01% pool charged 0.25% pays **25× the swap fee it should**, on every round
trip, and `rebalanceCost` multiplies it by `2 × rebalanceCount`:

| pool | size | swap-fee term charged | correct | overcharge |
|---|---|---|---|---|
| 13MEx6gj (4 round trips) | $10,000 | $12.50 | $0.50 | **$96.00** |
| 13MEx6gj (4 round trips) | $1,000,000 | $1,250.00 | $50.00 | **$9,600.00** |
| 3ucNos4N (2 round trips) | $1,000,000 | $1,250.00 | $50.00 | **$4,800.00** |
| 4sC7TFsm (1 round trip) | $1,000,000 | $1,250.00 | $50.00 | **$2,400.00** |

At $10,000 on a 0.01% pool with four rebalances the overcharge is $96 against a
`fee.mid` of $5.19 — the cost line is **19× the entire revenue estimate**.

The reverse error also exists: on a 0.30% pool the same code charges 0.25%,
**under**charging by 0.05% and flattering the position. `config.costs.swapFee`
happens to sit near the most common tier, so the error is small for a typical
pool and large at both ends.

---

## 3. The tier-resolution gap

`config.feeTier.dexDefaults` covers 5 DEXes. The committed snapshots use 4, and
one is not covered:

| dex | in `dexDefaults` | committed snapshots |
|---|---|---|
| orca | 0.003 | 2 |
| meteora | 0.003 | 3 |
| raydium-clmm | 0.0025 | 3 |
| **pancakeswap-v3-solana** | **absent** | **2** |
| raydium | 0.0025 | 0 |
| pumpswap | 0.0025 | 0 |

`snapshot.pool.feeTier` is `null` for both PancakeSwap snapshots *and* for
`3ucNos4N` on 2026-12-02, so `resolveFeeTier` → `typicalTier` returns `null` and
the product has no tier at all for those runs. A cost fix that reads "the pool's
tier" must decide what to do when there is none — and it must not invent 0.25%.

---

## 4. What the data can and cannot support

Probed live on 2026-12-05.

### `trades/range` — every field on a row

```
block_number, block_timestamp, from_token_address, from_token_amount,
is_anomalous, kind, price_from_in_currency_token, price_from_in_usd,
price_to_in_currency_token, price_to_in_usd, to_token_address,
to_token_amount, tx_from_address, tx_hash, volume_in_usd
```

**No fee, cost, slippage, route or price-impact field.** A trade row cannot tell
you what was paid, only what was traded.

### pool resource — every field

```
address, base_token_price_native_currency, base_token_price_quote_token,
base_token_price_usd, fdv_usd, locked_liquidity_percentage, market_cap_usd,
name, pool_created_at, pool_fee_percentage, pool_name, price_change_percentage,
quote_token_price_base_token, quote_token_price_native_currency,
quote_token_price_usd, reserve_in_usd, transactions, volume_usd
```

The only fee field is `pool_fee_percentage`, and it is **null for 100 of 100**
live Solana pools sampled across 11 DEXes (pumpswap 60, orca 13, raydium-clmm 7,
meteora 6, manifest 4, zerofi 3, humidifi 2, pancakeswap-v3-solana 2,
meteora-damm-v2 1, byreal 1, raydium 1). This confirms Phase 0's G2 finding at a
larger sample: the API does not publish a Solana pool's fee tier.

### Consequence

There is **no measured swap cost** available from this API. Every cost figure
this product prints is a model output, and the only honest options are to model
it from the pool's tier (when known) or to say it is unknown.

---

## 5. The cost decomposition, and what each part can be sourced from

The product currently collapses five distinct costs into one line and calls the
result a swap fee. They are not the same thing and they are not all knowable.

| cost | what it is | source available today | can it be measured? |
|---|---|---|---|
| **Pool fee** | the LP fee the pool charges, e.g. 0.30% | `pool_fee_percentage` (null 100/100), else `config.feeTier.dexDefaults[dex]`, else `params.feeTier` | **No** from the API; it is a *chosen* tier, and the UI already says so |
| **Swap fee** | what the router charges on top, if anything | none | **No** |
| **Price impact / slippage** | the move your own trade causes | `reserve_in_usd` → `estimateSlippage` | **Estimated**, not quoted. The code already says "estimate" everywhere |
| **Routing fee** | aggregator/platform fee | none | **No** |
| **Gas** | network fee per transaction | `config.costs.gasUsd` | **No** — a configured constant, and the UI says so |
| **Priority fee** | Solana compute-unit price | none in this API | **No** |

So the correct decomposition is not "add four more fields". It is:

1. **The pool fee must be the tier the run is actually using.** That number
   already exists in `params.feeTier` and is already the one the revenue line
   uses. Using a different number on the cost line is the defect.
2. **Slippage stays an estimate**, and stays labelled one.
3. **Gas stays a configured constant**, and stays labelled one.
4. **Routing fee and priority fee are not modelled at all**, and the honest move
   is to say so in the assumption line rather than to invent a percentage.

The single change that makes the line internally consistent is: replace
`config.costs.swapFee` with `params.feeTier` in `simulate.ts:182`. Everything
else in the decomposition is either already modelled or unavailable, and the
product already discloses which is which.

---

## 6. Why this is not just "a rounding difference"

Two costs on the same screen, both certain, both about the same trade, computed
at two different fee tiers:

```
fee.mid  = volume × 0.0001 × share × fractionInRange     <- the pool's real tier
entryCost = size × 0.0025 × 0.5 + slippage + gas         <- a constant
```

A reader comparing them is comparing a revenue figure at 0.01% against a cost
figure at 0.25%. On the Orca 0.01% case that makes the cost line look 25× worse
than the fee line, which is the direction that makes the product **wrongly
pessimistic** — and, on a 1% pool, wrongly optimistic. Either way the "net"
figure is not a subtraction of like quantities.

The A5 finding is the same shape one layer up: a label said "conservative" while
the arithmetic was the opposite. Here a number says "swap fee" while the value is
a constant that is not the pool's fee.

---

## 7. Recommendation

**Change one argument, and disclose the rest.**

1. `simulate.ts` passes `params.feeTier` as `swapFee`, not `config.costs.swapFee`.
   The pool fee on the cost line then equals the pool fee on the revenue line by
   construction, and neither can drift from the other.
2. When the tier is unresolved — `feeTier.dexDefaults` has no entry for the DEX
   and the user did not supply one — the run must say the pool fee is unknown
   rather than substitute a default. `resolveFeeTier` already returns `null` for
   exactly this case; the cost line must not turn that `null` into 0.25%.
3. The assumption line splits the cost into **pool fee**, **slippage estimate**
   and **gas**, and states that routing and priority fees are not modelled.
4. `config.costs.swapFee` is deleted. A constant that duplicates a parameter is
   a second definition waiting to disagree with the first.

### Impact on `resultHash`

`entryCost`, `exitCost`, `rebalanceCost` and `netUsd` are all inside `Summary`,
which is inside `result`, which is hashed. **This change moves `resultHash` for
every stored receipt**, and it moves `netUsd` on screen. It is therefore an
engine-version change with a receipt migration, not a patch — see
`docs/migration-a5-a6-a24.md`.

### What it does not fix

It does not make the cost a measurement. The pool fee is still the tier the run
chose, which for most committed snapshots is a `dex-default` guess because the
API publishes nothing. The difference is that it will be **the same guess on both
lines**, and the assumption table already says which source it came from.
