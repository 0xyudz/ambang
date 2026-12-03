# 03 — Engine specification

Read `02-architecture.md` first. Every module named here lives under `core/engine/`.

All functions are pure. Time is injected. No I/O.

## 1. Inputs

```ts
type Candle = readonly [number, number, number, number, number, number];
//              ts       open     high     low      close    volumeUsd

type PoolMeta = {
  readonly address: string;
  readonly name: string;
  readonly dex: string | null;
  readonly type: "clmm" | "cp" | "unknown";
  readonly reserveInUsd: string;   // raw string from the API
  readonly feeTier: { readonly value: number; readonly source: FeeTierSource };
};

type SimulateInput = {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
  readonly now: string;            // ISO8601, injected
  readonly resultId: string;       // injected
};

type SimParams = {
  readonly size: number;           // USD
  readonly widthPct: number;       // 1..100, half-width around spot
  readonly lookbackDays: number;
  readonly model: "cp" | "clmm";
  readonly includeCosts: boolean;
  readonly gasUsd: number;
  readonly swappedFraction: number; // 0.5 manual two-token, 1.0 zap
};
```

## 2. Daily fraction in range — `range/fraction-in-range.ts`

```
if (high === low)  frac = (low >= lower && low <= upper) ? 1 : 0
else               overlap = max(0, min(high, upper) - max(low, lower))
                   frac = overlap / (high - low)
```

This is an approximation: intraday volume is not uniformly distributed. State it in
`docs/methodology.md` and in the UI next to the time-in-range figure.

## 3. Position value — `il/`

### 3.1 Constant product — `constant-product.ts`

```
IL(k) = 2*sqrt(k) / (1 + k) - 1,   k = priceNow / priceEntry
```

Returns the IL as a negative fraction. Unit tests 1 and 2 pin this.

### 3.2 Concentrated liquidity — `concentrated.ts`

Calibrate `L` so that `V(priceEntry) = size`, then:

```
price < lower :  x = L * (1/sqrt(lower) - 1/sqrt(upper)),  y = 0
price > upper :  x = 0,                                   y = L * (sqrt(upper) - sqrt(lower))
else          :  x = L * (1/sqrt(price) - 1/sqrt(upper))
                 y = L * (sqrt(price) - sqrt(lower))

V(price) = x * price + y
IL       = V(price) / V_hold(price) - 1
```

`V_hold` uses the entry composition valued at the current price.

Using the constant-product formula on a CLMM pool is a systematic error. If
`pool.type === "unknown"`, default to `cp` and label the result **"conservative estimate"**.

### 3.3 Model selection — `select-model.ts`

One exported function that maps `pool.type` plus the requested model to the concrete
implementation, and returns a flag saying whether the result is conservative.

## 4. Fee tier — 3-step chain

Implemented once, in `adapters/coingecko/mappers/fee-tier.ts`.

**G2 measured `pool_fee_percentage` at 0 non-null out of 12 pools across 7 DEXes, and found no
fee field anywhere else on Solana** (`pool_name` is a duplicate of `name` and carries no `%`;
the token resource, `/dexes` and `megafilter` expose no fee key). See `docs/gates.md`.

```
1. attributes.pool_fee_percentage non-null  -> source: "api"           (real field, always null on Solana)
2. DEX default table                        -> source: "dex-default"
   Raydium AMM v4 0.25% | Orca 0.30% | Meteora dynamic, use 0.30%
3. user input                               -> source: "user"
```

There is deliberately **no** "parse the fee from the pool name" step. It was measured to be
impossible on Solana, and a branch that provably cannot fire is dead code.

Because step 1 never fires on Solana, the fee is a **first-class input**, pre-filled from the
DEX default and editable. The user usually knows their pool's tier better than the API does.
Do not present the default as a measurement.

Every displayed fee figure names its source. On Solana that means
`a typical tier for this venue, not your pool's tier` or `from your input` — never
`measured by Coingecko`. `dex-default` and `user` render with a warning colour.
The table lives in `config/config.json`, not in code.

**Correction, recorded rather than quietly edited.** The first draft of this paragraph said
`from the DEX default`, and no such thing exists here. Raydium CLMM publishes four tiers
(0.01%, 0.05%, 0.25%, 1%), each bound to an `AmmConfig` chosen at pool creation; Orca publishes
tiers from 0.01% to 2% and states that each fee tier for a pair is a separate pool; PancakeSwap
v3 on Solana lists seventeen. A `dexDefaults` entry is one tier the venue commonly uses, and
the pool may sit in any other. The shipped wording lives in `core/format/fee-source.ts`
(`FEE_SOURCE_CLAIM`, `FEE_SOURCE_SHORT`); the wire value stays `"dex-default"` because it is
already recorded inside committed snapshots and stamped receipts.

## 5. Fee revenue — `fees/`

```
share_t = size / (tvl + size)
fee_t   = volumeUsd_t * feeTier * share_t * frac_t
```

TVL history does not exist. `reserve_in_usd` is current only. Use the current TVL as a
constant and **always** show a sensitivity band: recompute at TVL x 0.5 and TVL x 2, and
present the result as a range, for example `$412 (rentang $280-$590)`.

Never present a single fee number without the band. `sensitivity-band.ts` produces the three
values; the UI renders them together.

`share_t` is an upper bound on CLMM pools, because not all TVL is active inside your range.
State this in the methodology page.

## 6. Cost model — `costs/`

The track states: *with fees and slippage assumptions shown next to every result.* This is a
requirement, not an enhancement.

```
C_entry = size * (swapFee * swappedFraction + slippagePct) + gasUsd
C_exit  = same formula
C_rebal = C_entry + C_exit

slippagePct = f(size / reserveInUsd)      // depth model, see 7
gasUsd      = injected through params

net = feeRevenue - abs(IL) - C_entry - C_exit - rebalanceCount * C_rebal
breakEvenDays = first day where cumulative(fee) >= abs(IL) + C_entry + C_exit
```

`rebalanceCount` is the number of days price exited the range during the simulation.

This produces the strongest demo insight: adding costs shifts the optimal width outward.
The UI shows both curves.

## 7. Slippage estimate — `costs/slippage-estimate.ts`

A depth-based estimate from `size / reserveInUsd`. Keep it simple and explainable: a
constant-product impact approximation with a configurable coefficient from
`config/config.json`. It is an **estimate**, and it is labelled as such.

Optional validation: `adapters/jupiter/quote.ts` fetches a read-only quote and
`application/run-simulation.ts` can record the error between the estimate and Jupiter's
`priceImpactPct`. Only build this after the core is done.

## 8. Range curve — `curve/`

For `width in [1..100]`, compute `net`. Return the series plus the argmax.

`find-optimum.ts` returns `{ widthPct, net }` and also detects a plateau: if several widths
are within 1% of the best, report the plateau range instead of a single number. A single
number implies precision the model does not have.

The UI renders two curves: `includeCosts: false` and `includeCosts: true`. The horizontal
shift of the optimum is the headline insight.

## 9. Rolling entry — `rolling/`

For every valid entry date in the window, run the simulation over a fixed horizon (default
30 days, from config).

```
entry-dates.ts   enumerate dates with enough forward candles
outcomes.ts      map each date to a net result
percentiles.ts   win rate, median, p5, p95, worst
```

A single backtest is overfitting. State that explicitly in the UI next to the distribution.

## 10. Position Health Score — `score/`

The subject is the POSITION, never the token.

```
timeInRange    35 pts   scale 0%..100%   -> 0..35
feeCoversCost  30 pts   30 if fee >= costs, else proportional
drawdown       20 pts   scale 0%..-50%   -> 20..0
costRatio      15 pts   scale cost/fee 0%..50% -> 15..0
```

Bands: `>= 70` **In range** | `40..69` **At the threshold** | `< 40` **Far from the threshold**;
a missing component forces **Not enough data** instead of a numeric band. The shipped words
live in `core/verdict/health-band.ts` (`HEALTH_BAND_WORD`, `HEALTH_BAND_VERDICT`) — the band
word sits beside the number, the verdict phrase answers the question about the range.

Mandatory label next to the score, in English, in the code and in the README:
*"Computed by Ambang from simulation output. Not a Coingecko field."*

## 11. Clamps — `validation/clamps.ts`

One exported function per parameter. Each throws a typed error on violation.

```
widthPct   1..100
size       10..10_000_000
lookback   7..availableDays
feeTier    0..0.10
slippage   0..0.50
gasUsd     0..100
```

`availableDays` is the candle count the snapshot actually contains, and G3 measured Solana
depth at 183 candles for a deep pool and 625 at the very best. The upper bound is therefore
`min(configMax, availableDays)` and is almost always the second term. Never offer a window the
data cannot fill.

Each clamp is unit-tested (test 10). The methodology page displays the count:
*"N parameters, N clamps, N tests."*

## 12. Test suite — mandatory before any UI work

| # | Test | Expected | File |
|---|---|---|---|
| 1 | IL CP, k = 2 | -5.72% +- 0.01 | `tests/unit/il/constant-product.test.ts` |
| 2 | IL CP, k = 4 | -20.00% +- 0.01 | `tests/unit/il/constant-product.test.ts` |
| 3 | IL CLMM very wide range | converges to CP, diff < 0.5% | `tests/unit/il/concentrated.test.ts` |
| 4 | IL CLMM at range boundary | 100% one asset | `tests/unit/il/concentrated.test.ts` |
| 5 | Fee = 0 when all days outside | exactly 0 | `tests/unit/fees/daily-fee.test.ts` |
| 6 | frac = 1 when fully inside | exactly 1 | `tests/unit/range/fraction-in-range.test.ts` |
| 7 | Costs flip net sign on a low-volume pool | sign changes | `tests/unit/costs/rebalance-cost.test.ts` |
| 8 | Canonicalization stable | two runs, identical hash | `tests/unit/hash/canonicalize.test.ts` |
| 9 | `simulate()` is pure | same inputs, identical `resultHash` | `tests/unit/engine/simulate.test.ts` |
| 10 | Every clamp rejects out-of-range | throws with a clear message | `tests/unit/validation/clamps.test.ts` |

Fixtures under `tests/fixtures/` are **recorded real API responses**, never hand-written
numbers. A fixture that was invented is a fabricated result.
