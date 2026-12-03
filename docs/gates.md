# Phase 0 gates — verdicts and evidence

Run on 2026-12-02 against `https://pro-api.coingecko.com/api/v3` with an Analyst key.
Every figure below came from a live response. Nothing here is estimated.

**63 calls** for the consolidated run (G1–G5 plus the two fee-surface checks), 8 more for the
`name` vs `pool_name` check. Total across all diagnostic rounds: ~110 of a 500,000 monthly budget.

| Gate | Verdict | One-line evidence |
|---|---|---|
| G1 — OHLCV volume is USD | **PASS** | ratio `candle[1] / volume_usd.h24` = **1.0340** on Orca SOL/USDC |
| G2 — `pool_fee_percentage` populated | **FAIL** | **0 of 12** pools non-null, across **7** DEXes; no fee field exists anywhere on Solana |
| G3 — OHLCV depth ≥ 730 days | **FAIL** | best depth **625** candles (Meteora TRUMP/USDC); only 2 old pools hold >$100k TVL |
| G4 — tokenized-stock pools usable | **PASS** | **20** pools with TVL >$50k and ≥90 candles (101 pools total) |
| G5 — `trades/range` usable | **PASS** | **300/300** trades with `volume_in_usd`, 0 anomalous, `next_cursor` present |

Only G1 could change the product category, and it passed. G2 and G3 degrade accuracy and
scope; neither breaks the core question.

---

## G1 — Is OHLCV volume denominated in USD? **PASS**

```
GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc        -> 200, 727ms
GET /onchain/networks/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE/ohlcv/day?limit=7&currency=usd  -> 200, 476ms
```

Reference pool: **SOL / USDC** on Orca, `Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE`,
TVL $19.1M, `base_token_price_usd` = **72.1932**. Base price far from $1, so token-denominated
volume would land two orders of magnitude away — the gate can discriminate.

| Reading | Value | Ratio to `volume_usd.h24` (75,436,292.04) |
|---|---|---|
| `candle[0]` 2026-12-02 (partial) | 27,081,038.35 | 0.3590 |
| `candle[1]` 2026-12-01 (complete) | 77,999,552.99 | **1.0340** |
| token-denominated alternative `1 / price` | — | 0.0139 |

Ratio 1.0340 sits well inside the 0.3–3.0 window. The token-denominated alternative would be
0.0139 — **74× off**. The volume column is USD.

The partial-candle trap is real and measured: using `candle[0]` gives 0.3590, which is inside
the window by luck on this pool and would fail on a busier day. The `[1]` design choice in
`01-gates.md` is validated, not theoretical.

An earlier run the same day on the same pool gave 1.0252 against a `h24` of 76,080,785.81.
The ratio is stable across runs; `h24` is a rolling window, so it drifts.

**Consequence:** the fee engine, break-even, and net-vs-HODL are all computable. Product
category unchanged.

---

## G2 — Is `pool_fee_percentage` populated? **FAIL**

Sampled 2 pools per DEX across 7 DEXes, from the top 60 pools by 24h volume:

```
GET /onchain/networks/solana/pools?page=1..3&sort=h24_volume_usd_desc
GET /onchain/networks/solana/pools/{address}     (12 calls, one per sampled pool)
```

| DEX | non-null |
|---|---|
| orca | 0/2 |
| pumpswap | 0/2 |
| raydium-clmm | 0/2 |
| pancakeswap-v3-solana | 0/2 |
| meteora | 0/2 |
| humidifi | 0/1 |
| manifest | 0/1 |
| **total** | **0/12** |

This is a total failure, not a partial one. I then checked every other place a fee could hide:

| Probe | Result |
|---|---|
| Full attribute surface of the pool resource | 18 keys. Only fee-shaped key is `pool_fee_percentage`, value `null` |
| `pool_name` vs `name` | **identical in 12/12 pools**; neither contains `%` |
| Token resource (`/tokens/{mint}`) | 13 keys, **no** fee/tier key |
| `/onchain/networks/solana/dexes` | resource carries only `name`. **No** fee key |
| `/onchain/pools/megafilter` | 14 attribute keys, **no** fee key |

`pool_name` was the last real candidate: the pool resource exposes both `name` and `pool_name`,
and only `name` had been inspected. It turned out to be a duplicate. Step 2 of the old 4-step
fallback ("parse the fee from the pool name") can never fire on Solana.

**Consequence for the engine — see `03-engine.md` §4.** The fee chain collapses to three
steps, and `api` will effectively never fire:

1. `pool_fee_percentage` non-null → `source: "api"` (kept: the field is real, it is just null)
2. DEX default table → `source: "dex-default"`
3. user input → `source: "user"`

The "parse from name" step is **deleted**, not merely reordered. Keeping a branch that
provably cannot fire is dead code, and dead code that touches money is worse than no code.

Every fee figure in the UI must name its source. On Solana it will read
`a typical tier for this venue, not your pool's tier` or `from your input` — never
`measured by Coingecko`.

The phrase "DEX default" was in the first draft of this line and it was wrong. No venue here
publishes one tier for all its pools: Raydium CLMM has four (0.01%, 0.05%, 0.25%, 1%), Orca
nine (0.01% to 2%), PancakeSwap v3 on Solana seventeen (0.01% to 4%). A `dexDefaults` entry is
one tier a venue commonly uses, and the actual pool may sit in any of the others. Calling it a
default told the user their number was the pool's number. `core/format/fee-source.ts` holds
the shipped wording; the wire value stays `"dex-default"` because it is already inside
committed snapshots.

The fee input is therefore promoted from "fallback" to **first-class, pre-filled, editable**.
That is a better product: the user knows their pool's fee tier better than the API does.

---

## G3 — How deep is OHLCV history? **FAIL**

PASS criterion from `01-gates.md`: **≥730 daily candles for ≥3 pools with TVL > $100k.**

### The floor is per-pool, not global

First hypothesis was a platform-wide ~7-month cap. Disproved:

| Pool | `pool_created_at` | daily candles | oldest candle |
|---|---|---|---|
| PancakeSwap USDT/USDC `4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy` | 2025-07-03 | **512** | 2025-07-04 |
| Meteora TRUMP/USDC | 2025-01-18 | **625** | 2025-01-18 |
| Raydium AMM v4 SOL/USDC `58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2` | 2026-05-01 | 216 | 2026-04-30 |
| Orca SOL/USDC `Czfq3xZZ…` | 2026-05-01 | 216 | 2026-05-01 |

Depth tracks `pool_created_at` exactly. Solana pools are simply young: of 240 pools scanned,
only **3** were created before 2025-06-01, and only **2** of those hold more than $100k TVL.

Probing `before_timestamp` at 2021-10-01, 2022-06-01, 2023-06-01, 2024-06-01, 2025-01-01 and
2026-01-01 on both SOL/USDC pools returned `rows=0` every time — there is no data before the
pool existed, and no hidden deeper history to page into.

### The scan, made fair

`sort` accepts only `h24_volume_usd_desc` and `h24_tx_count_desc` (any other value returns
`400 Invalid sort option`). A volume sort buries old, quiet pools, so the scan used
`h24_tx_count_desc` across 12 pages = **240 pools**:

```
pools created before 2025-06-01: 3
  2024-05-12  tvl=$1,686      meteora        USDC / SOL
  2025-01-18  tvl=$3,573,668  meteora        TRUMP / USDC
  2025-01-21  tvl=$587,917    raydium-clmm   TRUMP / USDC
of those, TVL > $100k: 2
```

Measured depth of both: **625** and **360** candles. Neither reaches 730.

```
pools with >=730 daily candles: 0 of 3 required
```

### What survives

The product works on a **~6-month window**, not a multi-year one. Concretely:

- 183 candles is the typical ceiling for a deep SOL/USDC pool.
- 625 is the best observed anywhere on Solana.
- The default `lookbackDays: 90` fits comfortably inside every usable pool.
- A 30-day rolling horizon over 183 days yields ~150 entry dates — enough for a distribution.

**Consequence:** `lookbackDays` max becomes `min(configMax, availableDays)`, and the UI must
show available days before the user picks a window. Any copy claiming "multi-regime" or
"5-year" analysis is deleted. The honest claim is stronger anyway: *"Ambang tells you whether
this range survives the last six months of this pool's actual behaviour."*

---

## G4 — Do tokenized-stock pools exist with usable depth? **PASS**

An earlier round reported FAIL. **That was a bug in my diagnostic script**, not an API
finding: it passed only the first 50 of 844 Solana mints to `tokens/multi` and concluded
"2 pools". Batching all 844 in groups of 50 changes the answer completely.

```
GET /rwas/issuers/list                                    -> 200, 28 issuers
GET /rwas/issuers/xstocks-ecosystem                       -> 200, 908 tokens, 844 with a Solana mint
GET /onchain/networks/solana/tokens/multi/{50 addresses}?include=top_pools   x17 -> 200
```

| Metric | Value |
|---|---|
| distinct pools found | **101** |
| pools with TVL > $50k | **24** |
| pools with TVL > $50k **and** ≥90 candles | **20** |

Largest: CRCLx/USDC $2,485,350 (183 candles), NVDAx/USDC $2,431,307 (183), QQQx/USDC
$2,297,357 (183), TSLAx/USDC $2,256,426 (183), SPYx/USDC $1,963,669 (183).

Criterion required 3. Twenty qualify.

**Consequence:** the RWA lane is viable. It stays a supporting feature — a preset pool list
that makes the demo concrete — not a second product. The one-question contract is unchanged.

---

## G5 — Does `trades/range` return usable trades? **PASS**

```
GET /onchain/networks/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE/trades/range?from=2026-11-02&to=2026-12-02&per_page=300  -> 200, 821ms
```

| Metric | Value |
|---|---|
| trades on page 1 | **300** (the `per_page` cap) |
| with non-null `volume_in_usd` | **300** |
| `is_anomalous: true` | 0 |
| `meta.next_cursor` | present |

Sample trade, verbatim:

```json
{
  "block_timestamp": "2026-12-02T00:00:00Z",
  "kind": "buy",
  "price_to_in_usd": "72.542218714515926724985303802",
  "volume_in_usd": "434.0493628152223903369852750985040236051384992279104",
  "is_anomalous": false
}
```

`volume_in_usd` is a **string**, and carries far more precision than a float can hold. Keep it
as a string in the snapshot and parse once, deliberately, at the boundary.

**Consequence:** the measured-fee comparison is buildable. Trades are an optional validation
lane, not required for the core question.

---

## Decision matrix, updated

| Failing gate | What is lost | Product status |
|---|---|---|
| G1 | fee, break-even, net vs HODL | **PASSED** — nothing lost |
| G2 | fee accuracy from the API | acceptable: fee is a pre-filled input, source always named |
| G3 | multi-year regime analysis | acceptable: ~6-month window, stated plainly |
| G4 | tokenized-stock lane | **PASSED** — lane survives |
| G5 | measured-vs-estimated fee comparison | **PASSED** — comparison buildable |

Two of five gates failed. Both failures reduce claims, not capability. The core question —
*is my LP range right?* — is fully answerable with the data that exists.

## Endpoint behaviour worth remembering

Discovered while running these gates, all verified live:

- `ohlcv` `sort` is not the issue, but `pools` `sort` accepts **only** `h24_volume_usd_desc`
  and `h24_tx_count_desc`. Anything else is a 400.
- `ohlcv` accepts `start_timestamp` but **ignores** it: `start_timestamp=2026-06-01&limit=5`
  returned 2026-11-28..2026-12-02. Pagination must use `before_timestamp = oldest - 1`.
- `ohlcv/day` returns at most ~6 months per call and does **not** fill to `limit`; a full page
  is never 1000 rows. Page until a page returns 0 rows.
- `ohlcv/hour` reaches 1000 rows ≈ 42 days; `ohlcv/minute` reaches 1000 rows ≈ 1 day.
- `reserve_in_usd`, `volume_in_usd`, and `base_token_price_usd` are all **strings**.
- `locked_liquidity_percentage` is `undefined` on Solana pools despite appearing in the schema.
