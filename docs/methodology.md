# Methodology

The long-form version of `#/methodology`. Every formula below is the formula the engine runs,
in the order the computation runs. Every number in the worked example was produced by the
committed code on the committed snapshot — none of it is illustrative.

The short version is on the page; this document adds the algebra, the reasoning behind each
choice, the limitations, the test map, and the canonicalization spec so an independent
implementer can reproduce a hash without reading the source.

---

## 1. What the product answers

One question, about one subject:

> **How much of this result is the period you picked?**

A range that earned 12% over the last 30 days may have earned it *because of those 30 days*.
The stability screen re-runs the same position from every starting point the snapshot holds, at
five period lengths, and reports the share of starts that ended ahead after costs. The rest of
the card — the verdict, the figures, the receipt — is evidence for that reading rather than a
second, competing claim.

The subject is always the **position** — the range that was drawn. No verdict, score, or log
line in this product is about a token. That is structural rather than a promise: the score
functions in `core/engine/score/components.ts` take `Summary` fields and nothing else, so a
function that cannot see token data cannot score a token.

Everything is historical. There is no forecast anywhere, and no APR is aggregated or
reconstructed.

---

## 2. The pipeline

```
snapshot ──▶ window ──▶ bounds ──▶ model ──▶ IL
                                     │
                                     ├──▶ fee series ──▶ band
                                     ├──▶ costs
                                     └──▶ summary ──▶ health
```

Each arrow is a module. `core/engine/simulate.ts` is the orchestration and contains no
arithmetic of its own.

| Step | Module | What it decides |
|---|---|---|
| Window | `core/engine/window.ts` | The last `lookbackDays` candles, or a throw naming both counts |
| Bounds | `core/engine/range/bounds.ts` | `spot ± spot·widthPct/100` around the **entry** price |
| Model | `core/engine/il/select-model.ts` | `cp` or `clmm`, and whether the answer is conservative |
| IL | `core/engine/il/{constant-product,concentrated}.ts` | Value lost versus holding |
| Fraction | `core/engine/range/fraction-in-range.ts` | How much of each day was inside |
| Fee | `core/engine/fees/{daily-fee,share-of-pool,sensitivity-band}.ts` | Daily revenue, and its band |
| Costs | `core/engine/costs/*.ts` | Entry, exit, rebalance |
| Summary | `core/engine/assemble-summary.ts` | Net, net-vs-HODL, break-even, exits |
| Health | `core/engine/score/*.ts` | Four components and one band |

---

## 3. Formulas

### 3.1 Impermanent loss, constant product

```
k  = priceNow / priceEntry
IL = 2·sqrt(k) / (1 + k) - 1
```

A **negative fraction**: `-0.0572` means the position is worth 5.72% less than simply holding
the two tokens. It is never clamped to zero. A move up and a move down lose exactly the same
amount — the function is symmetric in `k` and `1/k` — and that symmetry is the reason a
one-directional market grinds an LP down.

`k === 1` returns exactly `0` by an explicit early return, so "no loss at entry" is true by
construction rather than by floating-point luck.

### 3.2 Impermanent loss, concentrated liquidity

`x` is the base token, `y` the quote token, and every price is **quote per base**. With
liquidity `L`, a position on `[lower, upper]` holds:

```
p < lower :  x = L·(1/sqrt(lower) - 1/sqrt(upper))   y = 0
p > upper :  x = 0                                   y = L·(sqrt(upper) - sqrt(lower))
otherwise :  x = L·(1/sqrt(p) - 1/sqrt(upper))       y = L·(sqrt(p) - sqrt(lower))
```

`L` is calibrated so the position is worth `sizeUsd` at the entry price:

```
L = sizeUsd / (2·sqrt(entry) - entry/sqrt(upper) - sqrt(lower))
```

and then

```
IL = (x·p + y) / V_hold - 1
```

where `V_hold` is the **entry composition** valued at the current price: the same tokens the
position held at entry, simply held. Comparing against it isolates the effect of the curve,
which is what impermanent loss means.

Getting the convention backwards is the most common bug in this formula and it is invisible at
`priceNow === priceEntry`, because both conventions agree there. It only shows up once the
price moves — which is exactly when the number is being used to decide something.

**The two models are not interchangeable.** At the entry and final prices of the worked
example below, constant product reports `-1.6103%` and the concentrated model reports
`-16.2751%` on a ±10% range. Applying the wrong one is a factor of ten, not a rounding error.

**Convergence.** As the range widens the concentrated formula converges to the constant-product
one, at a rate of `1/sqrt(F)` where `F` is the range factor. Measured on the same prices:

| Range factor | Absolute gap to constant product |
|---|---|
| `1e2` | `1.789e-3` |
| `1e4` | `1.627e-4` |
| `1e6` | `1.612e-5` |
| `1e8` | `1.611e-6` |

Judge-lab check 2 asserts this at `F = 1e8` with a tolerance of `1e-5`. The factor is `1e8` and
not `1e6` precisely because the gap at `1e6` is `1.612e-5`, above the tolerance. The tolerance
was not loosened to make the check pass; the factor was raised.

### 3.3 Fraction of a day inside the range

```
overlap  = max(0, min(high, upper) - max(low, lower))
fraction = min(1, overlap / (high - low))
```

A degenerate candle (`high === low`) is a single price: `1` if it is inside, `0` if it is not.
The boundary counts as inside, the same rule the exit count uses.

This is the **largest approximation in the product.** A daily candle gives four prices and one
volume, never when the price was at each, so time is assumed uniformly distributed across the
day's price span. A day that jumped straight through the range in a minute and sat outside for
the rest still reports the fraction of its span that overlapped. The error is in both
directions, and it is labelled wherever a time-in-range figure appears rather than corrected
by a guess.

An empty series returns `null`, never `0`. `0` would render as "0% of the time in range" — a
confident claim about a window that was never measured.

### 3.4 Fee revenue

```
share  = size / (tvl + size)
fee_t  = volumeUsd_t · feeTier · share · fractionInRange_t
```

The denominator includes the position, because the position is added to the pool. Computing
`size / tvl` instead is tempting and wrong in a way that gets worse as the position grows: at
`size = tvl` it reports `1.0`, claiming the position earns every dollar of fees in a pool it
owns half of.

Volume is taken from the snapshot as recorded. It is **not** projected from TVL, from range
width, or from anything else. A wider range captures more volume per day but also competes with
more liquidity for it, and no model of that trade-off can be calibrated from daily candles.

**A known bias on concentrated pools.** Only the liquidity inside the active tick range earns
fees, so `reserve_in_usd` includes capital that is idle at the current price. Dividing by that
inflated denominator **understates** the share. This function's result is therefore a *lower*
bound on a CLMM pool, and an accurate figure only on a constant-product pool where all TVL is
always active. The project brief called it an upper bound; that was wrong, and
`core/engine/fees/share-of-pool.ts` states the correction next to the code.

### 3.5 The TVL band

TVL history does not exist on Solana. `reserve_in_usd` is one current value, so projecting fees
over 90 days requires assuming today's TVL held for 90 days. The fix is not to hide that — it is
to always show the band. Three assumptions are computed and then **sorted by total fee**:

```
tvl × 0.5   →  share 0.01960784  →  $29.41/day
tvl × 1.0   →  share 0.00990099  →  $14.85/day
tvl × 2.0   →  share 0.00497512  →  $ 7.46/day
```

(measured at `size = $1,000`, `tvl = $100,000`, `volume = $500,000/day`, `feeTier = 0.30%`)

A **larger** TVL means a **smaller** share, so **less** fee: the factor order and the value
order are reversed. `low` is the fee at the *high*-TVL assumption. The implementation computes
all three and sorts them rather than labelling them by factor, because getting this backwards
would silently invert every band on screen.

The band ratio is bounded by `highFactor / lowFactor = 4` and only approaches it when the
position is small relative to TVL:

| TVL | Band ratio |
|---|---|
| `$100` | 1.14 |
| `$1,000` | 2.00 |
| `$10,000` | 3.50 |
| `$1,000,000` | 3.99 |

A position large relative to the pool has a share close to 1 under every assumption, so the
band collapses. That is honest: when you are most of the pool, a wrong TVL estimate barely
changes your share.

The band varies **TVL only**. It does not vary volume, and it does not vary the fraction of TVL
that is active.

### 3.6 Costs

```
slippagePct = min(coefficient · size / tvl, cap)
swapCost    = size · (swapFee · swappedFraction + slippagePct) + gasUsd
entryCost   = swapCost
exitCost    = swapCost
rebalanceCost = swapCost · 2 · exits
net         = fee - |IL| - entryCost - exitCost - rebalanceCost
```

Entry and exit use the same arithmetic deliberately. Two files would be the same code twice,
and the second copy is the one forgotten when the formula changes.

Slippage is charged on the whole position regardless of `swappedFraction`: the position is moved
into a new shape either way, and the price impact of that move does not shrink because half the
tokens were already in the right ratio.

A rebalance is an exit followed by an entry, so it pays **two** swap costs. `exits` counts
**decisions, not days**: a position that leaves once and stays out for 30 days exits once, and
charging 60 swap costs for one decision would make every wide range look catastrophic.

When `includeCosts` is `false`, every cost term is still computed and reported; only `netUsd`
excludes them. Reporting zero costs instead would make a cost-free net look like a real net, and
the UI would have nothing to disclose.

#### A known defect: `swapFee` is a constant, not the pool's tier

`swapFee` is read from `config.costs.swapFee` — a fixed `0.25%` for every pool — while the
revenue formula above charges `params.feeTier`, the pool's own tier. The two lines therefore
describe the same pool at two different fees. Measured on the committed snapshots at $10,000:

| tier | entryCost | fee.mid | |
|---|---|---|---|
| 0.01% | $30.2669 | $5.19 | cost line is 6× the revenue |
| 0.30% | $30.2669 | $155.57 | **identical cost**, 30× the revenue |

A 0.01% pool is overcharged **25×** on its swap fee, and `rebalanceCost` multiplies that by
`2 × exits`. The constant happens to sit near the most common tier, which is why the error is
small for a typical pool and large at both ends. It is confirmed, quantified and **not yet
fixed**: the correction moves `resultHash`, so it is proposed in
`docs/migration-a5-a6-a24.md` and audited in `docs/audit-a24-swap-cost.md`.

The decomposition the corrected line should show, and what each term can be sourced from:

| cost | source today | measured? |
|---|---|---|
| pool fee | `pool_fee_percentage` (null for 100 of 100 live Solana pools), else `feeTier.dexDefaults[dex]`, else the user's tier | no — it is a *chosen* tier |
| slippage / price impact | `reserve_in_usd` → `estimateSlippage` | estimated, never quoted |
| gas | `config.costs.gasUsd` | no — a configured constant |
| routing fee, priority fee | none | not modelled at all |

### 3.7 Break-even

```
threshold    = |IL| + entryCost + exitCost
breakEvenDay = index of the first day cumulative(feeMid) >= threshold
```

Rebalance costs are **excluded** on purpose. Folding a variable number of rebalances into the
threshold would let a position reach break-even *earlier* by having already lost more money on
rebalances. "When does it pay for itself" and "did the rebalances pay for themselves" are two
questions, and the summary reports both.

`null` when it never happens, which is not the same as day 0 and must never render as a number.

### 3.8 Position health score

```
total = 35·timeInRange + 30·feeCoverage + 20·drawdown + 15·costRatio   (max 100)
```

The weights come from `config/config.json` and `max` is their sum, not a hardcoded 100, so
reweighting changes the scale visibly instead of silently changing what "70" means.

| Component | Points | Scale |
|---|---|---|
| `timeInRange` | 35 | `0%` → 0, `100%` → 35 |
| `feeCoversCost` | 30 | 30 once `fee >= costs`, proportional below |
| `drawdown` | 20 | `0%` → 20, `-50%` or worse → 0 |
| `costRatio` | 15 | `cost/fee` `0%` → 15, `50%` or worse → 0 |

Bands: `>= 70` **safe**, `>= 40` **borderline**, else **out of range**. A component whose input
is absent sets `isMissing` and forces `band: "incomplete"` — a partial total is not a verdict,
and a missing value must never be scored as a silent zero.

The score uses `fee.mid`, the band's central assumption, because a single score cannot be a
band and `mid` is the only edge that corresponds to a measurement rather than a stress case.

Every score figure carries the label *"Computed by Ambang from simulation output. Not a
Coingecko field."*

### 3.9 The stability profile

The grid is a Cartesian product of two configured lists, and every cell is computed by calling
the same `simulate` the single-position card calls:

```
widthsPct   = [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 99]      selector
windowDays  = [7, 14, 30, 60, 120]                          axis
```

For a cell at width `w` and period `d`, the engine walks **every** starting candle `i` such
that a `d`-day window fits inside the snapshot, runs the position from `i`, and counts:

```
windows  = number of starting points the engine simulated
failures = number of starting points the engine refused
survival = |{ i : netUsd(i) > 0 }| / windows        (null when windows < minWindowsPerCell)
```

Three rules that are arithmetic rather than presentation:

- **A zero is not a survival.** The test is `netUsd > 0`, not `>= 0`. A position that exactly
  broke even still paid its entry and exit cost, so counting it as a win would flatter every
  width.
- **Refused windows are never folded into `windows`.** `failures` is a separate field, so a
  share cannot be raised by dropping the starts the engine declined to simulate.
- **`null` is not `0`.** A cell with fewer than `minWindowsPerCell` (10) simulated starts has no
  share at all, and the profile draws it as a hollow dashed ring on the plot floor with an em
  dash and a reason. A gap in the line is a gap: it is never drawn through.

Row aggregates are the **worst** and best share in the row, and the published width is:

```
robustWidthPct = min { w : min over d of survival(w, d) >= survivalTarget }   or null
```

The **worst** period governs, not the mean, because a width that only works at short horizons
is a width whose result is an artefact of the horizon. `robustWidthPct` is only published once
`assembleGrid` has confirmed that **every configured width has a row** — a width that never got
measured must not be reported as the narrowest that held.

#### Why the width is a selector and the period is the axis

This is a **measurement**, not a design preference, and it is the reason the screen was
rebuilt. Measured across all five fee-tier pools on the committed snapshots, the width axis is
**monotone in every row** — it rises without a single reversal:

| Pool | ±1% | ±2% | ±3% | ±5% | ±7% | ±10% | ±15% | ±20% | ±30% | ±50% | ±99% |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MU / USDC (worst period per row) | 0% | 20% | 43% | 62% | 72% | 82% | 87% | 87% | 89% | 89% | 89% |
| Raydium SOL/USDC | 12% | 22% | 36% | 51% | 60% | 68% | 82% | 84% | 96% | 100% | 100% |
| Orca SOL/USDC | 23% | 47% | 58% | 70% | 76% | 84% | 87% | 91% | 100% | 100% | 100% |
| SKHY / USDC | 0% | 12% | 29% | 54% | 69% | 72% | 80% | 91% | 96% | 96% | 97% |
| SPCX / USDC | 0% | 2% | 11% | 22% | 26% | 33% | 37% | 38% | 41% | 43% | 49% |

Every one of those 55 numbers is non-decreasing left to right. Eleven columns of a single
gradient can only say "wider", and the model cannot support "wider" as advice: the fee term has
no width sensitivity beyond `fractionInRange`, so a wider range is never charged for the
capital it locks up. A reader looking left to right sees one shape and learns nothing they
could be wrong about.

The **period** axis is the opposite. The same width produces a profile that dips:

| Pool | Width | 7 d | 14 d | 30 d | 60 d | 120 d | Worst |
|---|---|---|---|---|---|---|---|
| Raydium SOL/USDC | ±15% | 94% | 88% | 83% | **82%** | 96% | 60 d |
| Orca SOL/USDC | ±10% | 95% | 90% | 87% | **84%** | 97% | 60 d |
| SKHY / USDC | ±15% | 86% | 90% | 91% | **80%** | 100% | 60 d |
| MU / USDC | ±10% | **82%** | 87% | 89% | 89% | 98% | 7 d |
| SPCX / USDC | ±99% | **49%** | 60% | 65% | 85% | 100% | 7 d |

On four of the five pools the worst period is **not** the shortest or the longest — it is 60
days on three of them. That is structure with a direction that is not "more is better", and it
is the thing a reader can be wrong about, because they will live through **one** period. So the
grid is still computed in full and the selector's numbers still come from it; only the
presentation changed.

Two presentation rules follow from the same reasoning:

- **The vertical axis is fixed at 0–100%, never fitted to the data.** A fitted axis would make
  the 96%→98% stretch on MU fill the chart and look as dramatic as a profile that fell 80
  points, and the reader's first impression would depend on the scale rather than on the
  measurement. Fixed bounds also make two screenshots comparable.
- **When no width clears the target, the verdict prints the best the grid reached and the
  width it was reached at.** "No width held up" alone makes a grid that reached 49%
  indistinguishable from one that reached 3%, and the reader cannot judge urgency from it. On
  SPCX the sentence is: *"The highest worst-period share was 49% at ±99%."*

The grid is exhaustive: there is no sampling budget and no `maxWindowsPerCell`. An earlier
build sampled and the published width moved with the budget (±30 → ±20 → ±15 on Raydium,
±20 → ±15 on SKHY at budgets 20/40/60), which is a property of the budget rather than of the
pool. The whole grid costs 28,842 simulations in ~1,396 ms — about 0.048 ms per `simulate` call
— so there was no reason to approximate.

Bands are five equal slices of `[0, 1]` with the top edge at `survivalTarget`:

```
edges = [0, 0.2, 0.4, 0.6, 0.8]        for survivalTarget = 0.8
```

The edge arithmetic passes through `toPrecision(12)` because `0.8 * 3 / 4` evaluates to
`0.6000000000000001` in binary floating point, and a cell at exactly 60% would otherwise fall
into the band below the one the legend draws it in.

### 3.10 Rolling entry distribution

One simulation per possible entry date, over a fixed 30-day horizon.

Percentiles are linearly interpolated: `h = (n - 1)·p`, then `sorted[floor(h)]` blended toward
`sorted[ceil(h)]` by the fractional part. That is NumPy's default `percentile(method="linear")`,
R's `quantile(type = 7)` and Excel's `PERCENTILE.INC`, which agree on every value.

Failures are **returned, never dropped**. Bad windows cluster in the periods where a range is
most likely to break, so silently dropping them biases the distribution upward and makes the
range look safer than it is. The return type carries the failure count so it cannot be
forgotten. Caller mistakes (an entry date with no full window) throw before any simulation runs,
because a count of "40 failures" would look like a market result instead of a programming error.

### 3.11 Exit dependency

Every other figure in this document is computed from one pool's price series. That series
cannot contain the one risk a reader most needs before entering: whether they can leave. A
pool holding most of a token's stable exit looks, from its own candles, exactly like one
holding almost none.

The measurement is arithmetic on recorded reserves:

```
sharePct = thisPoolReserveUsd / Σ reserveUsd over stable routes   × 100
```

A **stable route** is a pool that pairs this token against a mint listed in
`config.exitDependency.stableMints`, which is keyed by base58 mint and not by symbol. Symbol
matching is refused: two tokens can share a ticker, and a symbol match would silently
attribute another asset's depth to this one. The counterparty mint is derived from which side
of the pair this token is on, so a `USDC / TOKEN` pool and a `TOKEN / USDC` pool are the same
route.

Two further rules:

- **This pool's reserve is only counted when it is itself a stable route.** A position in
  `TOKEN / SOL` is not on the token's stable exit path, so dividing its reserve by the stable
  total would compare a pool against a set it does not belong to. That case is
  `this-pool-not-stable` — a measured fact — which is a different sentence from
  `this-pool-not-scanned`, an absence of evidence. Reporting the second as the first would
  turn a page-limit artefact into a finding about the pool.
- **The share is always an upper bound.** `/networks/{network}/tokens/{address}/pools` pages
  20 rows with no last-page signal, so the scan stops at a page limit and may have missed
  routes. Every scan committed here is `truncated: true`, the flag travels with the data, and
  every sentence on screen says "At most". A missing route can only make the denominator
  smaller, so the true share is lower — never higher.

Concentration is reported beside the share as a Herfindahl index over the stable routes'
shares, and as `1 / HHI` effective venues. The two answer different questions: the share is
"how much runs through your pool", the index is "how many real alternatives exist". A pool
holding 30% of a two-venue market is not the same position as one holding 30% of a five-venue
market, and only the index says so.

Measured on the committed scans:

| Token | Pool | Share | HHI | Effective venues | Stable routes | Excluded |
|---|---|---|---|---|---|---|
| SKHY | `DPAU7w…` | 87.216% | 0.7665 | 1.3046 | 8 | 72 |
| MU | `13MEx6…` | 71.307% | 0.5501 | 1.8180 | 12 | 68 |
| SPCX | `FjuBy7…` | 57.921% | 0.4087 | 2.4467 | 9 | 71 |
| SOL | `Czfq3x…` (Orca) | 35.855% | 0.2110 | 4.7456 | 11 | 69 |
| SOL | `3ucNos…` (Raydium) | 11.366% | 0.2110 | 4.7456 | 11 | 69 |

The ordering is the opposite of the stability profile's, which is the point: the pool that
survives every period most easily is not the one that is easiest to leave.

---

### 3.12 Wrapper basis

A tokenized stock is not one token. Micron's tokenized form exists as **eleven separate
wrappers across ten issuers** — BTech Holdings (bStocks), Ondo Finance, Reality, Backpack
Securities, EQX SPC, Coinbase, xStocks, Robinhood Assets (Jersey), Anchored Capital and
Stove Finance — and each is priced by its own market. The tracked pool holds exactly one of
them. So "the price this range was drawn around" has a denominator the pool's own candles
cannot supply: a range drawn around one issuer's unit of account is not a range drawn around
the asset.

The measurement is one ratio of two published prices:

```
spreadPct = (thisWrapper.priceUsd / cheapestCounted.priceUsd − 1) × 100
```

A wrapper **counts** when the API published a price **and** a 24-hour volume at or above
`config.wrapperBasis.minLiquidityUsd` (`$100,000`). Both conditions are required:

- A wrapper with a price and **zero volume** is not a market, it is the last value someone
  left behind. Four wrappers across the three scans published a price with `vol=$0` — for
  example Micron's aStock at `$710.10`.
- A wrapper with **no price** is not a zero price. Treating a `null` as `0` would make that
  wrapper the cheapest by an enormous margin and make the spread meaningless, so `null`
  propagates as "not counted".

The floor is not decoration, and it moves the published number. Across the three scans, four
rows published a price with `$0` volume, six more sat between `$24` and `$63,633`, and two
published no price. Without the floor the same scans would report 0.87%, 0.74% and 2.15%;
with it they report 0.15%, 0.74% and 1.04%. The abandoned rows sit *below* the market, so
letting them anchor the low price would overstate every spread.

Resolution is three hops, and each is **read from the API** rather than derived from a string:

```
pool     → mint      via the pool resource's relationships
mint     → coin id   via /onchain/networks/solana/tokens/{mint}/info's coingecko_coin_id
coin id  → RWA id    via /search on the coin's base name and symbol, then CONFIRMED by
                     checking that the RWA's tokens[] list contains that coin id
```

The third hop is the one that can go wrong, so it is confirmed rather than assumed. A search
for `SK Hynix` returns an ADR, a Korean listing and four leveraged ETFs; only one of them
lists the pool's coin id among its tokens. If none does, or if two do, the recorder stops
instead of picking one. The search query is the base name with its parenthetical stripped —
`Micron Technology (Backpack Securities)` returns **0** RWA rows while `Micron Technology`
returns the right one, measured on all three assets.

Measured on the committed scans (`data/basis/`, recorded 2026-12-05):

| Asset | Wrappers | Counted | This pool's wrapper vs cheapest | Full range across counted | Cheapest counted | Dearest counted |
|---|---|---|---|---|---|---|
| Micron Technology | 11 | 7 | **0.1482%** | 0.4404% | `$715.21` (Ondo) | `$718.36` (Robinhood) |
| SpaceX | 14 | 9 | **0.7448%** | 0.9388% | `$128.89` (Dinari) | `$130.10` (Robinhood) |
| SK Hynix | 10 | 7 | **1.0419%** | 1.1798% | `$130.53` (Coinbase) | `$132.07` (wrapped xStock) |

Three disclosures are load-bearing, and each closes a reading a reader would otherwise make:

- **The figure is a lower bound.** Two bounds compose in the same direction: the wrapper
  catalogue pages, so the cheapest wrapper may not have been read; and the price set is
  filtered by volume, so the cheapest *liquid* wrapper may not be the cheapest wrapper.
  Excluding a cheaper wrapper can only raise the low price and therefore shrink the measured
  spread. Every sentence says **"At least"**.
- **It is dispersion between wrappers, not a premium over the share price.** Coingecko
  states that RWA values reflect *"the aggregated onchain tokenized market, not the
  underlying asset's spot market"*. There is no share price in this data to compare against,
  so calling the gap a premium over the stock would be a claim the source explicitly
  disclaims.
- **It is not executable as an arbitrage.** The wrappers sit on different chains under
  different issuers, with different redemption terms and transfer restrictions. The gap may
  reflect any of those; the data contains none of them.

A spread of exactly `0` is a **measurement**, not an absence: it says this pool's wrapper is
the cheapest of those that traded enough to be priced, and the panel says so in its own
sentence rather than printing "0.00% above". A spread that could not be stated prints a
reason instead, and there are four, resolved in the order the facts become knowable:

| Reason | What it means |
|---|---|
| `not-a-tokenized-asset` | The pool's token resolved to no RWA — most pairs, including every SOL pair |
| `no-sibling-wrapper` | The asset is issued as a single wrapper here, so there is nothing to compare |
| `this-pool-not-counted` | This pool's own wrapper failed the floor, so a spread from its siblings would not describe the position the reader is in |
| `too-few-quotes` | This wrapper counted, but no sibling did |

`this-pool-not-counted` deliberately outranks `too-few-quotes`: when the reader's own wrapper
is the one that failed the floor, that is the finding, and "too few quotes" would hide the
row that explains why.

The scan is keyed by **RWA id**, not by pool, because it describes the asset's wrapper market:
two positions in two wrappers of the same asset read the same file. Which wrapper is under
test is a read-time parameter supplied by `data/basis/index.json`. That catalogue exists for
the same reason the exit catalogue does — a pool address does not name its asset, and deriving
one from `snapshot.pool.name` would be matching on a display string.

### 3.13 The recorded trade tape

The fee audit compares the model's daily fee against a fee measured from the day's actual
trades. That measurement rests on a file in `data/tapes/{pool}/{date}.json`, and the file has
to be built correctly before any figure derived from it means anything. Four corrections
matter, and each is enforced in code rather than in prose.

#### Which price belongs to the base token

`trades/range` returns **two** USD prices per row, and they are prices of two different
tokens. Measured live on Orca SOL/USDC for 2026-12-03:

```
kind  from  to    price_from_in_usd  price_to_in_usd
buy   USDC  SOL   1.00041            68.7426
sell  SOL   USDC  68.7426            1.00138
```

The recorder originally read `price_from_in_usd` on every row. On a two-token pool roughly
half the rows trade *toward* the base token, so that field held the **quote** token's price.
The result is measurable and was measured: **50.54% of the recorded volume sat below the day's
candle low, and 0% of it could fall inside any band drawn around SOL's price.** The audit was
comparing a histogram of two assets against one range.

`core/engine/tape/price-orientation.ts` decides the side from the **token addresses**, not from
`kind`. `kind` agreed with the addresses on 6,000 of 6,000 measured rows, but it is a label
about the trade while the addresses are the identity of the assets, and only one of those can
silently reverse a price. Base-normalising the same 6,000 rows put **100%** of the volume
inside the candle span.

The tape carries an `orientation` tally — how many priced trades came from each side — so a
one-sided recording is visible in the file rather than inferred. Orca records `base=67,832
quote=52,135`; PancakeSwap `base=1,204 quote=1,193`.

#### What the fix changed, measured

Re-recording both tapes at schema version 2 changed the derived figures, and the changes are
the evidence that the old ones were wrong rather than merely different:

| | Orca ±30% in-band volume | Orca buckets | Pancake ±1% in-band volume |
|---|---|---|---|
| v1 (quote-priced half) | $39,055,198 | 9,914 | $922,278 |
| v2 (base-normalised) | $78,092,340 | 1,217 | $994,220 |

Orca's in-band volume exactly doubles (ratio **1.9995**) because the half of the tape that had
been invisible near `$1.00` returns to the band. The bucket count collapses because two price
scales become one. PancakeSwap's effect is subtler because both its tokens trade near `$1.00`:
the mis-priced buys sat **+0.17%** above their true base price on average, just enough to push
979 of 1,193 rows over the band's `1.004744` upper edge.

Both deltas were confirmed by rebuilding each histogram from a fresh fetch under both rules and
reproducing each committed file exactly — so the cause is the pricing rule, not fetch-to-fetch
variation.

#### A floor cannot prove a direction

The measured fee is a floor whenever the tape is a prefix, and that asymmetry decides what the
panel may claim. With `ratio = measured / estimated`:

- `ratio > 1` proves the model undercharged, because the truth is at least this much larger.
- `ratio < 1` proves **nothing**: the unrecorded remainder may carry the measured fee past the
  model's figure.

On Orca ±30% the floor is `$10.99` from 69.36% of the day. Normalised, it is `$15.84` against
the model's `$15.39` — the model is **2.8% low**, the opposite of what the raw ratio `0.7137`
suggests. The panel therefore prints both amounts and says the direction is not established,
naming the coverage so the non-answer is checkable. See `docs/findings-phase3.md`.

#### Why the day filter is mandatory, not defensive

`from === to` is **rejected** by the API (`HTTP 400 "Invalid range: from must be earlier than
to."`), so a one-day tape asks for `from = date, to = date + 1`. But `to` is inclusive **to the
exact timestamp**: querying Orca for `2026-12-03..2026-12-04` returned 21 rows stamped
`2026-12-04T00:00:00Z` on page one alone — `$22,507.64` of the next day's volume, inside a file
labelled 2026-12-03.

The request therefore cannot exclude the boundary, and `core/engine/tape/tape-window.ts`
filters on the timestamp as well. `dayAfter` is a named function with a round-trip validity
check because `Date.parse` silently normalises `2026-02-30` to March 2nd.

#### Anomalous trades are excluded and counted

`include_anomalous` defaults to `false` server-side. Omitting it does not mean "the day had no
anomalous trades" — it means the server removed them before answering, so a count of zero is a
fact about the **request**. Measured on PancakeSwap 2026-12-03, the pool whose tape is complete:
the default request returned **2,397 rows with zero flagged**, while `include_anomalous=true`
returned **2,403 rows, 6 of them flagged**. On Orca the same flag surfaces 2 rows the default
request omits. The flagged rows carry negligible volume ($2.00 across the six on Pancake), so
the day's total is unchanged — but the row count is not, and a recorder that never sent the flag
could not have known either figure.

The recorder asks for them and excludes them itself, so `exclusions` is evidence:
`{anomalous, unresolved, offDay, unusable}`, each counted separately.

#### Coverage, and why it is not clamped

`coverage = tapeVolume / candleVolume`, and the ratio can exceed 1:

```
Orca     tape $152,855,368   candle $220,380,839   ratio 0.6936   complete=false
Pancake  tape $1,006,864.28  candle $1,006,495.14  ratio 1.000367 complete=true
```

The two have **different causes**, and clamping would hide which. Orca's shortfall is a
**prefix**: 400 pages of 300 trades stops at 10:49 UTC. Pancake's excess is **measurement
residue**: the tape sums per-trade `volume_in_usd`, the candle sums whatever the OHLCV
aggregator recorded, and the two pipelines disagree by `$369.13` across a day — with zero
off-day rows, so it is not a boundary error.

`core/engine/tape/tape-coverage.ts` returns a discriminated union carrying the ratio, the
clamped value, the excess and a **named cause**. The `no-candle-volume` case has no ratio at
all, and the type makes that unrepresentable rather than a forgotten null check.

#### Why a v1 tape is refused

Version 1 of the file was built with the orientation bug and its `anomalous: 0` was a fact about
the request. Nothing inside a v1 file distinguishes it from a correct one, so
`app/src/state/tape-shape.ts` refuses `schemaVersion: 1` outright. A tape that cannot prove it
prices one asset in both directions is not evidence that a band is comparable to a range.

#### The reserve guard

`parseReserve` used to fold every failure — missing, empty, unparseable, negative, infinite —
into `0`. A zero then flows into `shareOfPool`, which correctly returns `1` for an empty pool,
so a pool whose reserve could not be **read** was priced as a pool **measured at zero** and the
fee came out at its maximum. `core/engine/reserve.ts` keeps the three reasons distinct
(`missing`, `unparseable`, `negative`) and `simulate` calls `requireReserve`, which names the
pool and the field. A measured `"0"` is still a valid measurement; an unreadable field is not.

#### What the tape cannot tell you

The API publishes no fee, cost, slippage or routing field on a trade row — the full field list
is `block_number, block_timestamp, from_token_address, from_token_amount, is_anomalous, kind,
price_from_in_currency_token, price_from_in_usd, price_to_in_currency_token, price_to_in_usd,
to_token_address, to_token_amount, tx_from_address, tx_hash, volume_in_usd`. So a tape can
measure **volume that traded inside a band**, which is what the fee audit needs. It cannot
measure what that volume paid.

---

## 4. The assumption table

| Assumption | Why it exists | What breaks if it is wrong |
|---|---|---|
| Pool TVL held steady across the whole window | The API returns one current reserve; there is no TVL history on Solana | The fee can be too high or too low, so it is reported as a band |
| Daily volume is spread evenly across each candle's price range | OHLC records four prices and one volume, never the order inside the day | Time in range is an estimate |
| Your share is `size / (tvl + size)` against total TVL | Exact for a constant-product pool, where all TVL is always active | On a concentrated pool the share is **understated**, so the fee is conservative |
| Slippage is estimated from pool depth | A real quote needs routing and live pool state, which the API exposes for neither | A large position pays more than the model says |
| The fee tier is a typical tier for the venue, or one you typed | `pool_fee_percentage` came back null on every Solana pool sampled | The fee could be several basis points off |
| The range is centred on the entry price, not today's price | A range that does not contain its own entry cannot answer the question | Every bound on the site would read as wrong |
| The window is limited to the history the pool actually has | The deepest Solana pool found holds 625 daily candles | Nothing here describes a multi-year regime |

### Why the range is centred on the entry price

The brief's step order said `spot = last close` and then `computeBounds(spot, widthPct)`, while
impermanent loss was measured from `candles[0].close`. Those two choices contradict each other,
and on real data the contradiction is not academic: against the three committed snapshots the
entry price falls outside a spot-centred range for every half-width up to 10% on two of the
three pools. Raydium SOL/USDC entered at `82.88` and ended at `72.54`.

The bounds are therefore built from the entry price, which is also what the brief's own worked
example shows: a `±10%` range of `$65.14–$79.62` around an entry of `$72.38`.

`spot` is still reported, alongside `entryPrice` and the distance between them, because a range
centred on entry is easy to mistake for one centred on today.

### Why the fee wording is not "the DEX default"

Checked against the venues' own documentation on 2026-12-03:

- Raydium CLMM publishes **four** tiers (0.01%, 0.05%, 0.25%, 1%), each bound to an `AmmConfig`
  chosen at pool creation. <https://docs.raydium.io/products/clmm/fees>
- Orca publishes tiers from 0.01% to 2%, and states that each fee tier for a token pair operates
  as a separate pool. <https://docs.orca.so/liquidity/concepts/ticks-and-fees>
- PancakeSwap v3 on Solana lists **seventeen** tiers from 0.01% to 4%.
  <https://docs.pancakeswap.finance/welcome-to-pancakeswap/how-to-guides/get-started-sol/solana-faq>

No venue here publishes one tier for all its pools, so a `dexDefaults` entry is *a typical tier
for this venue, not your pool's tier*. The wire value stays `"dex-default"` because it is a
format already present in committed snapshots and stamped receipts; only the sentence changed.
The shipped wording lives in `core/format/fee-source.ts`.

---

## 5. The worked example

Raydium CLMM SOL/USDC, snapshot `2026-12-02`, 216 daily candles, reserve `$5,586,527.3295`.
Parameters: `size $1,000`, `widthPct 10`, `lookbackDays 90`, `model clmm`, `includeCosts true`,
`gasUsd 0.02`, `swappedFraction 0.5`, `feeTier 0.003`.

```
entryPrice       104.12072280825339      close of the first candle in the 90-day window
spot              72.54385429203911      close of the last candle
spotVsEntryPct   -30.327169908689168
bounds            93.70865052742805 .. 114.53279508907873
days              90
share             0.00017897004185024452
```

Every figure below is what `simulate()` returned:

```
fee.low           312.1091927708503
fee.mid           624.1625273464088
fee.high         1248.1016818825779
ilPct            -0.16275120731970838
ilUsd            -162.75120731970839
entryCost           1.3595010389298052
exitCost            1.3595010389298052
rebalanceCount      3
rebalanceCost       8.157006233578832
netUsd            450.5353117152619
netPct              0.4505353117152619
netVsHodlUsd      594.7651170919773
timeInRange         0.4981378925353193
breakEvenDay       13
```

Health: total `75.4020290863995` of `100`, band `safe`.

```
timeInRange    17.434826238736175 / 35    "time in range 49.81%"
feeCoversCost  30                 / 30    "fee 624.16 covers costs 10.88"
drawdown       13.489951707211665 / 20    "impermanent loss -16.28%"
costRatio      14.477251140451646 / 15    "cost/fee 1.74%"
```

`netVsHodlUsd` is `$594.77`, larger than `netUsd`: holding the entry composition through a 30%
price fall lost `$144.23`, while the position earned enough fee to more than offset its own
`$162.75` of impermanent loss. That is the comparison the figure exists to make, and it is not
a claim that the range was a good choice.

**The fee is large.** `$624` on a `$1,000` position over 90 days is 62.4% of the deposit. It is
arithmetically correct given the inputs — a `$1,000` position in a `$5.59M` pool trading
`$25M/day` at 0.30% — and it is the single number a reader is most likely to mistake for a
modelling error. It is not hidden, and the assumption lines name the volume and the TVL band on
every screen the figure appears on.

---

## 6. The stability profile, and what it actually shows

The screen this replaced drew net result against width with the window held fixed. On all six
committed pools that curve rose monotonically, with costs and without, and the optimum was
always the widest width measured:

| Curve | Points | Skipped | Monotonicity violations | Optimum |
|---|---|---|---|---|
| without costs | 99 | 1 | 0 | `99%`, net `$1,195.32`, plateau `82–99` |
| with costs | 99 | 1 | 0 | `99%`, net `$1,192.60`, plateau `82–99` |

At `1%` the same position nets `-$61.61` without costs and `-$77.92` with them.

The reason is structural, not a tuning problem. The fee is
`volumeUsd · feeTier · share · fractionInRange`, and `share = size / (tvl + size)` has **no
width term**. Of the four factors only `fractionInRange` responds to width, and it can only rise
as the range widens. So width has exactly one effect in this model, and it always helps.

In a real CLMM the missing effect is capital efficiency: the same `$1,000` in a ±1% range
provides roughly 200× the liquidity of a full-range position, which is what makes tight ranges
earn more per dollar and creates the trade-off. That cannot be recovered from Coingecko data.
`reserve_in_usd` is a single total that already includes every LP's concentrated position, so
multiplying `share` by a width-efficiency factor would count the same capital twice — at ±1% it
reports `$236,000` of fees on a `$1,000` position over 90 days. The input that would be needed
is the tick-level liquidity distribution, which the API does not expose.

**So the screen no longer asks net-against-width.** A quantity that rises monotonically can only
say "wider", and that is a fact about range coverage rather than a reading of a position. The
grid asks a bounded question instead — *did the position end ahead, and how often* — and the
period became the axis, because that is the axis whose shape is not monotone.

Measured on the committed snapshots, size `$1,000`, exhaustive:

| Pool | `robustWidthPct` | Worst share at that width | Its profile, 7→120 days | Grid time |
|---|---|---|---|---|
| Orca SOL/USDC | ±10% | 84% | 95, 90, 87, 84, 97 | 287 ms |
| Raydium SOL/USDC | ±15% | 82% | 94, 88, 83, 82, 96 | 321 ms |
| MU / USDC | ±10% | 82% | 82, 87, 89, 89, 98 | 223 ms |
| SKHY / USDC | ±15% | 80% | 86, 90, 91, 80, 100 | 145 ms |
| SPCX / USDC | **none** | — | 49, 60, 65, 85, 100 at ±99% | 199 ms |

PancakeSwap USDT/USDC is absent rather than zero: the snapshot records no fee tier for that
venue and the config declares no default for it, so there is no fee to simulate. A venue with no
fee is skipped with a reason, never guessed.

Raydium SOL/USDC, the pool the README screenshots use, as the full grid (share of starting points
that ended ahead after costs):

| Period \ Width | ±1% | ±3% | ±7% | ±10% | ±15% | ±30% | ±99% |
|---|---|---|---|---|---|---|---|
| 7d | 27% | 62% | 83% | 89% | 94% | 99% | 100% |
| 14d | 22% | 50% | 72% | 80% | 88% | 100% | 100% |
| 30d | 13% | 37% | 60% | 68% | 83% | 100% | 100% |
| 60d | 12% | 36% | 66% | 72% | 82% | 96% | 100% |
| 120d | 18% | 47% | 79% | 90% | 96% | 100% | 100% |

Read the table two ways and the redesign follows:

- **Down a column, the numbers are monotone.** ±1% → ±99% never reverses. That is the width axis,
  and it is why it became a selector: eleven columns of one gradient is a picture whose only
  reading is "wider".
- **Across a row, they are not.** At ±15% the profile runs 94 → 88 → 83 → 82 → 96, dipping at 60
  days. At ±1% it runs 27 → 22 → 13 → 12 → 18, dipping at 60 days and recovering at 120. The
  period genuinely changes the answer, and a reader will live through exactly one period.

Three readings follow, and none was available from the curve:

1. **The worst period is usually not the shortest or the longest.** It is 60 days on Raydium,
   Orca and SKHY. A single-window screen reports whichever of those numbers its window happened
   to produce.
2. **±99% is 100% everywhere**, which is the monotone answer in another form. The informative
   column is the *narrowest* one that survives every period: ±15%, at 82% in its worst row. The
   headline names that width, not the widest.
3. **A dip is not a rounding artefact.** 82% at 60 days against 94% at 7 and 96% at 120 is a
   14-point swing on the same width and the same snapshot, and it is the number the card leads
   with once the reader selects ±15%.

**The width the reader arrived with gets its own sentence.** On Raydium at ±10% the card says the
profile ranges from 68% at 30 days to 90% at 120 — so a reader who chose ±10% can see that their
width held in four periods and fell short in one, rather than being told only what the grid's
best column does.

One of the five fee-tier pools has **no** width that survives every period. SPCX/USDC fails at
every width on at least one period, and its best worst-period share is `49% at ±99%` — a figure
that argues against entering rather than for a wider range. That is the finding the curve could
never express: a monotone line never says none, and a sentence that only says "none" cannot
distinguish 49% from 3%.

---

## 7. The rolling distribution

Same pool and parameters, 30-day horizon:

```
entry dates      187
failures         0
winRate          0.7165775401069518
median          101.29007609626952
p5              -71.88317197407558
p95             298.6859150574223
worst          -137.54450360212076
best            459.2703788261937
```

The number that matters most is `p5` — "if this goes badly, here is where I land" — not the
best case. A single backtest is overfitting, and the distribution is the honest counter to APR:
APR is one number from one path, this is the spread across every path that was available.

The distribution is **not** a strategy backtest. It is the spread of outcomes for one and the
same range on every possible entry date, and the UI says so next to the histogram.

---

## 7a. The trading-hours profile

The fee model spreads each day's volume evenly across it, because a daily candle gives four
prices and one volume and says nothing about when the volume happened. The trading-hours
profile measures the assumption underneath that one: **when** the volume landed, by UTC hour.

```
share of a UTC hour = volume in that hour / total volume
mean per candle    = volume in that hour / candles in that hour
```

Hours are ranked by **volume per candle**, not by total. The hourly series is not perfectly
contiguous — measured on MU/USDC, 27 of 999 gaps were two hours and 9 were three — so some
UTC hours hold 38 candles and others 44, and ranking by total would favour the hours that
happen to appear more often. The share is still taken from the totals, so the percentages
sum to 1.

`TOP_HOURS` is 4, and that number is measured rather than chosen: on the pools measured on
2026-12-04 the top four hours hold between 29.36% and 77.44% of volume, while `hoursToHalf`
ranges from 1 to 9. A larger set would blur the difference; a smaller one would make a
24-hour market look concentrated by construction.

### What the measurement says

| Pool | Top-four-hour share | Peak hour | Hours to half | Busiest / quietest |
|---|---|---|---|---|
| Orca SOL/USDC | 29.79% | 14Z | 9 | 3.70x |
| Raydium SOL/USDC | 29.36% | 15Z | 9 | 3.89x |
| PancakeSwap USDT/USDC | **77.44%** | 20Z | 1 | 110.78x |
| MU/USDC | 38.78% | 14Z | 7 | 10.55x |
| SPCX/USDC | 33.89% | 14Z | 7 | 6.61x |
| SKHY/USDC | 36.09% | 14Z | 7 | 6.56x |

Every tokenized equity peaks at 14Z, the US open. But **the most concentrated pool measured
is a stablecoin pair**: PancakeSwap USDT/USDC at 77.44%, more than any equity. Concentration
is a property of the pool, not of the asset class, and the panel states that refutation
before a reader can form the opposite inference from the number.

### What this lane refuses to measure

The brief's R1 asked for three things. One is measurable; two are not.

- **Open-gap distribution — refused.** `open` equals the previous candle's `close`
  **exactly** in 4,578 of 4,578 contiguous hourly pairs across MU, SPCX, SKHY, TSLA and
  META (max gap 0.00 bp). The OHLCV carries no session structure, so there is no gap to
  distribute. A span-based estimate would be measuring intraday range and labelling it a gap.
- **Premium against the underlying — refused, but not for lack of data.** This was first
  recorded here as a 404. That was wrong, and re-probing on 2026-12-05 corrected it:
  `/rwas/{id}/market_chart?interval=daily` returns **200** with 366 gapless daily points
  under the key `tokenized_prices`. It is refused because that series **is** the aggregated
  onchain tokenized market, which Coingecko documents explicitly — using it as "the share
  price" would relabel dispersion between wrappers as a premium over a stock. The 404s that
  do exist are the issuer- and token-shaped paths (`/rwas/{issuerId}/market-chart`,
  `/rwas/tokens/{id}`), which are simply not endpoints.
- **Trading-hours profile — shipped.** The section above.

Both refusals are stated here rather than filled with an estimate, because an estimate with
the wrong label is worse than an absence with the right one.

What replaced the premium is a figure the data *does* support: the **dispersion between
wrappers** of the same asset, in §3.12. It answers the question the premium was reaching for
— "is the price this pool quotes the asset's price?" — without needing a share price that
this data does not contain.

---

## 7b. The venue handoff, and the half of it that does not exist

The last panel on the card is the way out: a link to the pool's own page on the venue that
hosts it. It is a link, not a route — it builds no transaction, signs nothing, and holds no
key.

### Every URL in the table was loaded in a real browser

A deep link is a promise that a URL reaches a specific page, and a wrong guess is a broken
promise a reader discovers only after leaving. So each entry was checked twice on
2026-12-04: once that a real pool renders its own name and TVL, and once that a malformed
address does not.

| Venue | URL shape | Real pool rendered | Fake address rendered |
|---|---|---|---|
| Orca | `www.orca.so/pools/{address}` | `SOL / USDC`, $17.4 M TVL | empty page, 400 `Non-base58 character` |
| Raydium CLMM | `raydium.io/clmm/create-position/?pool_id={address}` | `SOL / USDC`, $5.3 M liquidity | `Application error` |
| Meteora | `app.meteora.ag/dlmm/{address}` | `MU - USDC`, $2.80 M TVL | blank fields, 400s |

`pancakeswap-v3-solana` is tracked by the product and is **absent from the table**: its link
was never verified, so the panel returns `unverified-venue` rather than a guess. The same is
true of a pool whose `dex` is `null` — that means "the API did not say", which is not a
licence to pick a default.

The address is validated against the base58 alphabet before it becomes a path segment. It
came out of a committed file, and a file is not a trust boundary.

### The range cannot be pre-filled

The brief's E1 asks for "pool and range pre-filled". The pool half is real. The range half
does not exist.

Eight plausible parameter names were tried against Raydium on 2026-12-04 — `minPrice`,
`maxPrice`, `lower`, `upper`, `min`, `max`, `priceLower`, `priceUpper` — and **none changed
the range inputs**. The page opened at its own default of 60.54–73.99 every time, with the
price drifting between runs because it is live. Orca's `?lower=&upper=` was worse than
inert: it left the range inputs **empty**. Meteora ignored `?lower=&upper=` entirely.

So the link carries the address only, and the panel says so in its own disclosure — before
the click, because a reader who has clicked has already left. The two bounds are printed
beside the link, formatted with the card's own formatter, so the handoff is a copy of the
range the card computed rather than a re-derivation of it.

A URL that silently drops half of what it claims to pre-fill is exactly the class of quiet
failure this product exists to refuse. The refusal is on the panel, not only here.

---

## 8. Canonicalization: reproducing a hash without the source

Two hashes exist and both are computed the same way.

```
snapshotHash = sha256(canonicalize(snapshot without canonicalHash))
resultHash   = sha256(canonicalize({ engineVersion, snapshotHash, params, result }))
```

`resultId` and `createdAt` are **outside** `resultHash`. Two runs over the same snapshot with the
same params must produce the same hash on different days; the hash proves the computation, not
the clock. `pool` and `date` are locators, not hashed evidence: they say which committed snapshot
to read, and `snapshotHash` already commits to that snapshot's full contents.

`JSON.stringify` is not usable for this. It preserves insertion order, so two objects with the
same pairs hash differently; it silently drops `undefined` fields, so a missing value and an
absent key hash the same; it turns `NaN` and `Infinity` into `null`; and it renders numbers in
whatever notation the engine prefers.

### The rules

```
null      -> null
boolean   -> true / false
number    -> plain decimal, no exponent, no trailing zeros
string    -> JSON escaping, otherwise verbatim
array     -> order preserved
object    -> keys sorted by UTF-16 code unit, at every level
undefined -> throws, naming the field or index
anything  -> throws, naming the type
```

No whitespace appears anywhere in the output.

**Numbers.** `-0` normalizes to `0`: it is the same number, and a computation can legitimately
land on negative zero. `NaN`, `Infinity` and `-Infinity` throw, because none has a JSON
representation and `JSON.stringify` would silently turn all three into `null` — making a failed
computation hash identically to a genuinely null field.

Exponent notation is expanded, because it is a formatting decision the engine would otherwise
be making:

| Input | Canonical text |
|---|---|
| `0` | `0` |
| `-0` | `0` |
| `1.5` | `1.5` |
| `1e-7` | `0.0000001` |
| `1e21` | `1000000000000000000000` |
| `0.1 + 0.2` | `0.30000000000000004` |
| `-2.5e-8` | `-0.000000025` |

The digits come from `String(value)`, the shortest text that round-trips to the same double. The
canonical form rewrites *notation*, never the value.

**`undefined` throws everywhere**, including inside an array. `JSON.stringify([undefined])`
yields `"[null]"`, fabricating a value that was never there. An array slot that is missing is a
caller bug, and the hash should say so rather than paper over it.

**Only plain objects serialize.** A `Date`, `Map`, `Set`, `Uint8Array` or class instance throws
instead of becoming `{}`. A `Date` reaching the canonicalizer is always a mistake: by the time a
value is hashed, the date format has already been decided and the value is an ISO string.

### A small worked case

```js
canonicalize({ b: 1, a: [1.5, -0, 1e-7], c: null, d: 'x"y' })
// '{"a":[1.5,0,0.0000001],"b":1,"c":null,"d":"x\\"y"}'
```

### The real pair

On `data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json`, the canonical
payload is 23,196 characters and hashes to:

```
sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
```

which equals the `canonicalHash` recorded in the file.

The receipt `tests/fixtures/receipt-sample.json` carries:

```
snapshotHash  sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
resultHash    sha256:9c3774d4673be5d2692c854ee8b588f930d633b9c8b30060b55a2c605d837848
```

An independent implementer can reproduce both from the snapshot file, the params in the receipt,
and the rules above — without reading a line of this repository's source.

---

## 9. Limitations

Each item names its consequence, not just the gap.

| Limitation | Consequence |
|---|---|
| There is no TVL history | Every fee figure is a band, never a single number |
| Time in range assumes uniform intraday distribution | The figure is an estimate and is labelled as one wherever it appears |
| On a concentrated pool the share is computed against total TVL | The fee is conservative, not an upper bound |
| Slippage is a depth-based estimate | A large position pays more than the model says; the estimate is capped at 5% of the position |
| No fee field exists for Solana pools | The tier is a typical tier for the venue or one you typed, and every fee figure names which |
| Daily history is shallow | The deepest pool found holds 625 candles; the lookback is capped at 730 days |
| There is no capital-efficiency term | Net result rises monotonically with width, so the product measures survival rather than net-against-width, and makes the period the axis because that is the axis that is not monotone |
| There is no price prediction | A range that survived the last 90 days is not a forecast that it survives the next 90 |
| The OHLCV has no session structure | An open-gap distribution for tokenized stocks cannot be measured; `open` equals the previous `close` in 100% of contiguous hourly pairs |
| No endpoint serves the underlying price | A tokenized stock's premium against the real share cannot be measured; the only RWA series is the aggregated tokenized market, so the product reports dispersion between wrappers instead (§3.12) |
| Volume concentration is not an asset-class signal | The most concentrated pool measured is a stablecoin pair at 77.44%, more than any equity; the panel refuses the inference |
| No venue accepts a range in its URL | The handoff link carries the pool address only; the two bounds are printed and have to be typed in |

---

## 10. Gate outcomes

Phase 0 ran on 2026-12-02 against live API responses. Full evidence in
[`gates.md`](gates.md).

| Gate | Verdict | Evidence |
|---|---|---|
| G1 — OHLCV volume is USD | **PASS** | ratio `candle[1] / volume_usd.h24` = 1.0340; the token-denominated alternative is 74× off |
| G2 — `pool_fee_percentage` populated | **FAIL** | 0 of 12 pools non-null, across 7 DEXes |
| G3 — OHLCV depth ≥ 730 days | **FAIL** | best depth 625 candles; only 2 old pools hold >$100k TVL |
| G4 — tokenized-stock pools usable | **PASS** | 20 pools with TVL >$50k and ≥90 candles |
| G5 — `trades/range` usable | **PASS** | 300/300 trades with `volume_in_usd` |

Only G1 could have changed the product category, and it passed. G2 and G3 narrow the product's
scope, and both limits are stated on this page rather than hidden.

---

## 11. Test map

201 test files. The suite is organised to mirror the source tree, so the path of a test names
the module it covers: `core/engine/x/y.ts` → `tests/unit/engine/x/y.test.ts`.

| Area | Files | What is pinned |
|---|---|---|
| `tests/unit/engine/il` | 3 | Closed-form values, symmetry in `k`, the entry-price zero, the range-boundary cases |
| `tests/unit/engine/range` | 3 | Bounds exactness at 99 widths, fraction overlap, exit counting |
| `tests/unit/engine/fees` | 5 | Four-factor product, share denominator, band ordering and its inversion |
| `tests/unit/engine/costs` | 3 | Swap cost, slippage cap visibility, rebalance doubling |
| `tests/unit/engine/stability` | 3 | Every starting point, refused windows counted apart, the completeness guard on `robustWidthPct` |
| `tests/unit/engine/rolling` | 3 | Entry-date eligibility, failure collection, interpolated percentiles |
| `tests/unit/engine/score` | 2 | Component scales, missing-component handling, band boundaries |
| `tests/unit/engine/resolution` | 4 | Interval detection, the shortened window, each of the seven refusal reasons |
| `tests/unit/engine/venues` | 2 | Pair matching, entry-price tolerance, fee decomposition |
| `tests/unit/engine/hours` | 2 | The ranking rule, and the six measured shares pinned against the committed snapshots |
| `tests/unit/engine/exit` | 2 | Route classification by mint, the four unavailability reasons, the HHI |
| `tests/unit/engine/basis` | 2 | The counting rule (a zero-volume or unpriced wrapper never anchors), the four unavailability reasons in order, and the recorded spreads |
| `tests/unit/engine/diagnosis` | 2 | Risk extraction and severity ordering |
| `tests/unit/engine` | 9 | The simulator itself: windowing, clamps, summary assembly, behaviour |
| `tests/unit/hash` | 6 | FIPS vectors, comparison against `node:crypto`, canonicalization rules |
| `tests/unit/format` | 27 | Every rendered string, including the assumption lines, each panel's sentences, the period profile and its copy |
| `tests/unit/verdict` | 3 | Band words, band verdicts, risk severity |
| `tests/unit/venue` | 1 | The three verified venue URLs, and the refusals |
| `tests/unit/fee` | 1 | The venue-typical tier lookup |
| `tests/unit/memo` | 1 | Memo format and parse round-trip |
| `tests/unit/validation` | 1 | One clamp per parameter, and the error message each produces |
| `tests/unit/config` | 13 | Config validation, including every rejection path, the wrapper-basis floor, and the grid's two ascending axes |
| `tests/unit/adapters` | 7 | Mappers, fee chain, rate limiter, paging, memo text, SHA-256 |
| `tests/unit/app/stability` | 5 | The profile's geometry, keyboard map, readout, card and chart markup |
| `tests/unit/app` | 77 | Render tests via `renderToStaticMarkup`, plus routing and state |
| `tests/unit/scripts` | 8 | The gate readers, the fact scanner, and the architecture checks |
| `tests/integration` | 11 | Snapshot build, simulation, receipt verification, HTTP client, the exit scans, token logos |

Test **cases** are not published anywhere in the product. `describe.each` expands one table into
many cases that no regex can count exactly, so the methodology page publishes test **files**,
which a directory walk counts exactly, and says so.

Every session ends with a sabotage pass: each case patches one real source file by exact anchor
replacement, asserts the relevant tests go red, and restores the file. A green suite after a
sabotage means the test was decoration. Those runs are recorded in the session notes rather than
committed as tests, because a sabotage test living in the suite can be satisfied by the very code
it is meant to distrust.

---

## 12. What is deliberately not here

- **No routing.** The product never builds a transaction for a DEX.
- **No signing.** Nothing is signed on a user's behalf, ever.
- **No range pre-fill in the venue link.** Measured across Orca, Raydium and Meteora on
  2026-12-04: no query parameter reaches the venue's range inputs. The link carries the pool
  address and the bounds are printed for the reader to type in.
- **No token verdicts.** Buy / Watch / Avoid is the `trading-screener` recipe's job, not this
  product's.
- **No price prediction.** No forecast, no projection, no target.
- **No APR aggregation.** A snapshot records candles, a reserve and a volume — not an APR. The
  block is omitted entirely rather than estimated from a trailing window.
- **No alerting.** Webhooks are not part of hackathon API access.
- **No open-gap distribution for tokenized stocks.** Not because it is out of scope, but
  because the data does not contain it: `open` equals the previous `close` in every
  contiguous hourly pair measured.
- **No premium against the underlying.** The series that exists is the aggregated tokenized
  market, not the share's spot market, so the product measures dispersion between wrappers
  instead and says "at least" (§3.12).
- **No wrapper recommendation.** The basis panel reports a dispersion and states that it says
  nothing about which wrapper is the right one to hold; the gap may reflect redemption terms,
  transfer restrictions or venue depth that this data does not contain.
- **No executable wrapper arbitrage.** The wrappers sit on different chains under different
  issuers, so a measured gap is not a trade. The copy says so rather than leaving the
  inference to the reader.
- **No `utils.ts`.** Every helper has a named home.

A missing value renders as `—` with a reason. Never `0`.
