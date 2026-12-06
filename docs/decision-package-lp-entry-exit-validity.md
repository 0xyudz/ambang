# Decision package — do LP entry and exit actually pay the pool's trading fee?

**Status:** decision package only. **Read-only.** Nothing in this document has been
implemented. No source file, formula, fixture, receipt, config value or hash was changed
while producing it. `config.version` is still `1.0.0`,
`tests/fixtures/receipt-sample.json` is untouched, `HEAD` is still `78600d8`, and
`npm run verify -- tests/fixtures/receipt-sample.json` still reports **MATCH**
(`sha256:c7ade67e…bbd5b2`). The only file written is this one.

**Date:** 2026-12-05

**Purpose.** The reviewed package
(`docs/decision-package-a24-cost-semantics.md`) cleared A24a and left A24b conditional on
one methodological question. This document asks a question that sits *underneath* A24b and
that neither prior package asked:

> **Does an LP position actually incur the target pool's trading fee when it enters or
> exits liquidity?**

A24b replaces `config.costs.swapFee` with `params.feeTier` on the stated ground that this is
"the fee the position pays to the pool it is joining". If a deposit does not pay a pool fee
at all, that justification is false even though the arithmetic it produces may still be an
improvement on a hardcoded constant. The distinction between *a better number* and *a
correct claim* is the whole of this audit.

**How to read this.** §0 is the answer. §1 traces the code. §2 checks the four venues
against their own source and docs. §3 tests A24's assumption. §4 compares five alternatives.
§5 gives independent recommendations with an approval sheet. §6 lists what I did not verify.
§7 is reproduction.

Every number below was measured against the committed repository during this review, or
quoted from a named protocol source. Where a number could not be produced, the text says so
and says why.

---

## 0. The answer, in one page

### 0.1 The verdict, stated three ways

**Do the modeled `entryCost` and `exitCost` represent a deposit or a withdrawal?**

**No.** They represent a **token conversion** — a swap. The quantity is
`size · (swapFee · swappedFraction + slippagePct) + gas`, and the `swapFee` term exists only
because a swap is assumed. Nothing in that formula is a deposit fee or a withdrawal fee.

**Does a real deposit pay the pool's trading fee?**

**No — not on any of the four tracked venues, with one narrow exception.** On Orca Whirlpool,
Raydium CLMM and PancakeSwap V3 Solana, adding liquidity transfers both tokens from the owner
to the vault and changes only liquidity and tick state. The pool's trading fee is charged in
the **swap** instruction and nowhere else. Meteora DLMM is the exception: it charges a
**composition fee** on a deposit into a *non-empty active bin*, and that fee does use the
pool's total fee rate. Withdrawing liquidity is free on all four.

**So is A24b's premise true?**

**No, and this is the finding that matters.** A24b's arithmetic — using the pool's own tier
instead of a fixed `0.25%` — is still *better* than what ships today. But its stated
justification is wrong: the position does not pay the pool fee on entry. It pays it only if
a swap is separately executed, and that swap need not touch the pool being LP'd.

The honest description of the line is therefore:

> "If you must convert tokens to reach your deposit shape, at this pool's rate, on this
> fraction of the position, each way."

That is a **hypothetical execution-cost assumption**. It is not a measurement, and it is not
a deposit fee.

### 0.2 The three quantities, and which one the code computes

| # | Quantity | Where it comes from | Is it in the code? |
|---|---|---|---|
| 1 | Pool fee **tier** — the rate the pool charges traders | `pool_fee_percentage` (null 100/100 live), else `feeTier.dexDefaults[dex]`, else the user's input | **Yes**, via `params.feeTier` after A24b |
| 2 | Pool fee **paid by this position on entry** | Zero for a two-token deposit; the composition fee only on Meteora active-bin deposits | **No** — not modelled at all |
| 3 | **User's swap cost** to reach the deposit shape | Aggregator quote: route-dependent, does not use the LP'd pool | **No** — not modelled at all |

The code computes a fourth thing that is none of these: *quantity 1 applied as if it were
quantity 3, on an assumed fraction, twice.* That is a defensible **modelling convention** and
an indefensible **factual claim**.

### 0.3 The one table that matters

Measured on the committed fixture (`3ucNos4N`, `2026-12-02`, $1,000, 0.25% tier):

| term | value | share of the entry cost |
|---|---|---|
| pool-fee term `size · swapFee · 0.5` | `$1.250000` | **91.95%** |
| slippage term `size · slippagePct` | `$0.089501` | 6.58% |
| gas | `$0.020000` | 1.47% |
| **entry cost** | **`$1.359501`** | 100% |

The fixture reproduces to the last digit. The line is **92% pool fee** — so the question "is
that fee real?" is not a rounding detail. It is almost the whole number.

### 0.4 What this changes about A24a and A24b

- **A24a (disclosure, hash-neutral) is now more necessary, not less.** It was going to split
  one number into three. It must also say **what the pool-fee part is**: a configured
  conversion-rate assumption, not a deposit fee.
- **A24b (arithmetic, hash-moving) is downgraded from "correctness fix" to "better guess".**
  Its premise is false; its arithmetic is still an improvement on a constant. It should not
  ship on the current justification.
- **A third item appears that neither package contained**: the hardcoded
  `MANUAL_DEPOSIT_SWAPPED_FRACTION = 0.5` is economically wrong for the operation it names,
  and its documented zap path (`1.0`) is both unreachable and itself wrong for an entry.
  Detail in §3.3 and §5.6.

---

## 1. What the code actually computes

### 1.1 The call chain, line by line

```
app/src/pages/configurator/param-fields.ts:49
  const MANUAL_DEPOSIT_SWAPPED_FRACTION = 0.5;
      ↓  buildParams() at :222 sets  swappedFraction: MANUAL_DEPOSIT_SWAPPED_FRACTION
      ↓  (also reached from position-defaults.ts:42 and result-params.ts:133)
core/engine/clamp-params.ts:49
  swappedFraction: clampSlippage(params.swappedFraction, clamps.slippage.min, clamps.slippage.max)
      ↓  config.json:25  "slippage": { "min": 0, "max": 0.5 }
core/engine/simulate.ts:172-196   costBreakdown()
  :173  slippagePct = estimateSlippage({ sizeUsd: params.size, reserveInUsd: tvlUsd, ... })
  :180  swapCost    = computeSwapCost({ sizeUsd: params.size,
  :182                                   swapFee: input.config.costs.swapFee,   ← A24b's target
  :183                                   slippagePct,
  :184                                   gasUsd: params.gasUsd,
  :185                                   swappedFraction: params.swappedFraction })
  :188  rebalanceCount = countExits(candles, bounds)
  :191  entryCost     = swapCost
  :192  exitCost      = swapCost
  :194  rebalanceCost = computeRebalanceCost(swapCost, rebalanceCount)
core/engine/costs/swap-cost.ts:46
  return sizeUsd * (swapFee * swappedFraction + slippagePct) + gasUsd;
core/engine/costs/rebalance-cost.ts:46
  return swapCost * 2 * rebalanceCount;
core/engine/assemble-summary.ts:44
  totalCosts = entryCost + exitCost + rebalanceCost
  :48  netUsd = includeCosts ? grossNet - totalCosts : grossNet
```

Two properties of this chain are worth naming before the economics.

**`entryCost` and `exitCost` are the same variable, not two computations.** `simulate.ts:191`
and `:192` assign the identical local `swapCost`. There is no separate entry path and exit
path to disagree. Whatever is wrong with the assumption is wrong with both legs in exactly
the same way, by construction.

**`swapFee` is the only pool-fee input, and it is a config constant.** It is read from
`input.config.costs.swapFee` — never from the snapshot, never from `params.feeTier`. This is
the defect A24b addresses.

### 1.2 What each field is, in one line each

| field | what it is | what it is *not* |
|---|---|---|
| `entryCost` | one assumed token conversion to reach the deposit shape, plus estimated price impact, plus gas | a deposit fee, a withdrawal fee, or a measured quote |
| `exitCost` | the identical expression, reused verbatim | a second, independently modelled exit |
| `rebalanceCount` | count of range-exit transitions (`countExits`), decisions not days | a count of days spent out of range |
| `rebalanceCost` | `swapCost · 2 · rebalanceCount` — two conversion legs per decision | two transactions' worth of measured cost |

### 1.3 The formula chain, expanded

```
slippagePct   = min(coefficient · size / tvl, cap)          coefficient 0.5, cap 0.05
swapCost      = size · (swapFee · swappedFraction + slippagePct) + gasUsd
entryCost     = swapCost
exitCost      = swapCost
rebalanceCost = swapCost · 2 · exits
netUsd        = (fee.mid − |IL|) − (entryCost + exitCost + rebalanceCost)
breakEvenDay  = first day cumulative fee ≥ |IL| + entryCost + exitCost
```

`gasUsd` is charged inside `swapCost`, so it is charged **twice** across entry and exit, and
**twice per rebalance**. That is correct — two legs, two transactions — and it is the one
term in the expression whose multiplicity is genuinely justified.

### 1.4 What the product says the number is

This matters because A24a is a disclosure decision, and disclosure has to start from what is
already on screen.

| surface | text | file |
|---|---|---|
| Cost toggle | "Entry and exit cost, slippage, and rebalancing. Turn it off to see the fee before costs are…" | `app/src/pages/configurator/CostToggle.tsx:31` |
| Net figure | `including entry/exit cost $X` — **one combined total** | `core/format/assumptions.ts:187-190` |
| Threshold figure | `\|IL\| $A + entry/exit $B = $C` — **one combined total** | `core/format/summary-lines.ts:76-79` |
| Exits figure | `N decisions, not days outside the range · each one charged two swap costs` | `core/format/summary-lines.ts:158` |
| Methodology formula | `swapCost = size · (swapFee · swappedFraction + slippagePct) + gasUsd`, `entryCost` and `exitCost` printed as separate lines | `app/src/pages/methodology/formula-fee.ts:49-52` |

Not one of these says *pool fee*. Every one says *cost*, *entry/exit cost*, or *swap cost*.
The words "swap cost" are accurate about the arithmetic and misleading about the economics:
a reader is entitled to hear "what my swap costs", which is quantity 3 in §0.2, not
quantity 1.

### 1.5 What is not modelled at all

Confirmed absent from the codebase, not merely small:

- **Routing fee.** A real conversion through an aggregator may hop several pools and pay
  several fees. Not modelled.
- **Priority fee / tip.** `gasUsd` is a configured `$0.02` constant (`config.json:16`), not a
  measured network cost, and contains no priority fee. Not modelled.
- **Deposit or withdrawal fee.** For three of the four venues this is correctly zero. For
  Meteora it is not zero, and it is not modelled (§2.3).
- **Self-rebate.** An LP who swaps in their own pool earns back their pro-rata share of the
  fee they paid. Not modelled (§3.5).
- **Token-2022 transfer fees.** Orca's `increase_liquidity` explicitly accounts for a
  transfer fee on the deposited mint (`token_a_transfer_fee`), and Raydium's
  `decrease_liquidity` does the same on the way out. Both are real and both are unmodelled.
  Neither is a *pool* fee, so neither belongs in A24b — but a cost line that claims to be
  complete should not be silent about them.

---

## 2. Protocol mechanics, venue by venue

Each claim below is attributed to the source I actually read. I did not generalize from one
venue to another; where I could not read source I say so.

### 2.1 Orca Whirlpool

**Program:** `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`
**Source read:** `programs/whirlpool/src/instructions/v2/increase_liquidity.rs`,
`programs/whirlpool/src/manager/swap_manager.rs`

**Adding liquidity — no pool fee.** The v2 handler computes `delta_a` and `delta_b` from the
liquidity delta and the current tick, then calls `transfer_from_owner_to_vault_v2` for each
token. There is no swap, no tick crossing, and no fee deduction. The emitted event is:

```rust
emit!(LiquidityIncreased {
    liquidity: liquidity_amount,
    token_a_amount: transfer_fee_included_delta_a.amount,
    token_b_amount: transfer_fee_included_delta_b.amount,
    token_a_transfer_fee: transfer_fee_included_delta_a.transfer_fee,
    token_b_transfer_fee: transfer_fee_included_delta_b.transfer_fee,
});
```

`token_a_transfer_fee` is the **SPL Token-2022 transfer fee** on the mint, not a pool fee.
For a plain SPL token it is `0`. The pool takes nothing.

**Removing liquidity — no pool fee.** The symmetric path returns `delta_a`/`delta_b` from the
vault. Fees the position *earned* are settled as `fee_growth_inside`, which is an accrual
being paid out, not a charge being taken.

**Swapping — the pool fee lives here and only here.** In `swap_manager.rs`, `swap()` builds a
`FeeRateManager`, computes `total_fee_rate` per tick group, and `compute_swap` splits the
input into `amount_in` and `fee_amount`. `calculate_fees` then splits `fee_amount` by
`protocol_fee_rate`, with the remainder accruing to LPs via `fee_growth_global`.

**Fee split (verified this session, docs.orca.so):** 87% liquidity providers, 12% Protocol
Treasury, 1% Climate Fund. For the 0.30% tier: taker pays 0.30%, LP receives **0.261%**.

**Adaptive fees.** The selected tier is a *base*; the effective fee rises with volatility. The
`total_fee_rate` in the code is not the tier.

**Rebalancing.** There is no rebalance instruction. It is `decrease_liquidity` then
`increase_liquidity`, or a `collect_fees` in between. Any conversion between those two calls
is a separate `swap` instruction the user chooses to send.

**Consequence for the model:** the only way an Orca LP pays the 0.30% tier is by *swapping in
that whirlpool*, and then they receive 0.261% of it back through `fee_growth_global` to the
extent of their own liquidity share.

### 2.2 Raydium CLMM

**Source read:** `programs/amm/src/instructions/increase_liquidity.rs`,
`programs/amm/src/instructions/decrease_liquidity.rs`

**Adding liquidity — no pool fee.** `increase_liquidity` calls `add_liquidity`, which
transfers `amount_0` and `amount_1` from the owner's token accounts into the pool vaults. The
only fee-shaped quantities in the returned `LiquidityChangeResult` are
`fee_growth_inside_0_x64_latest` / `fee_growth_inside_1_x64_latest`, which are passed to
`personal_position.increase_liquidity(...)`. Those **settle accrued earnings**; they are not
charges. The event carries `amount_0`, `amount_1`, `amount_0_transfer_fee`,
`amount_1_transfer_fee` — again Token-2022 transfer fees, not pool fees.

**Removing liquidity — no pool fee.** `decrease_liquidity` calls
`decrease_liquidity_and_update_position` → `burn_liquidity` → `modify_position` with a
negative liquidity delta. The state change is `pool_state.liquidity`, the personal position,
and the tick arrays. It then transfers `decrease_amount + latest_fees_owed` out. The
`LiquidityCalculateEvent` reports `trade_fee_owed_0/1` — accrued earnings, paid out.

**Swapping — separate instruction.** `swap` / `swap_v2` is where `fee_amount` is taken and
split into protocol and fund portions.

**Consequence for the model:** a Raydium CLMM deposit or withdrawal is free of pool fee.

### 2.3 Meteora DLMM — the one venue with a real deposit-side fee

**Source read:** `docs.meteora.ag/core-products/dlmm/formulas`

This is the venue where the blanket claim "deposits are free" would be **wrong**, and it is
why the four venues must not be treated as one.

**Composition fee.** When adding liquidity to the **active bin of a bin that already has
liquidity**, and when the deposit changes the bin composition in a way that resembles a swap,
the program charges:

```
composition fee = floor( Δamount × total_fee_rate × (1e9 + total_fee_rate) / (1e9)² )
```

The docs state the boundary explicitly:

> No composition fee is charged when depositing into an empty bin or a non-active bin.

So the fee applies only to the active bin, and only when it is non-empty. A deposit spread
across many bins pays it on the active-bin portion only.

**It uses the pool's total fee rate.** `total_fee_rate = min(base fee rate + variable fee rate,
MAX_FEE_RATE)`. This is the one place in the whole audit where the target pool's own rate
genuinely applies to a deposit — which makes Meteora the only venue that partially supports
A24b's premise, and it supports it in a shape the current formula cannot express.

**It rounds down, favouring the depositor.** `floor(...)`. An audit finding (L-7) recorded in
the prior package notes this makes the deposit path marginally cheaper than the equivalent
swap. The fee is then split by `protocol_share` exactly like a trading fee: **90% LP / 10%
protocol** for a standard pool, 80/20 for a launch pool.

**Withdrawal — no pool fee.** `remove_liquidity*` returns token amounts pro rata:

```
amount_out_X = floor( liquidity share removed × bin amount_X / bin liquidity supply )
```

No fee term.

**Consequence for the model:** Meteora is the only committed venue where `entryCost` has a
real deposit-cost component. It is charged on the **imbalanced delta of the active bin**, not
on `size · swappedFraction`. The current formula cannot represent it, and A24b does not fix
that.

### 2.4 PancakeSwap V3 Solana

**Program:** `HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq` (confirmed live on Solscan and Orb;
upgradeable, security.txt present).

**Source: not directly read.** I could not locate a public source repository for the Solana
deployment, so the following rests on the on-chain IDL and on independent indexers, not on
code. I am flagging this rather than asserting it as source-verified.

**Evidence that it is a Raydium CLMM fork:** the published IDL has metadata `name: "amm_v3"`,
27 instructions including `increase_liquidity`, `increase_liquidity_v2`,
`decrease_liquidity`, `decrease_liquidity_v2`, `create_pool`, `collect_protocol_fee`,
`collect_fund_fee`; 11 events including `increase_liquidity_event` (6 fields) and
`decrease_liquidity_event` (9 fields); 10 account types; 26 types. That instruction and event
inventory matches Raydium CLMM's shape, including the `_v2` variants and the
protocol/fund fee split. Multiple independent data providers index it under protocol name
`amm_v3`, the same value Raydium CLMM uses.

**Mechanics, on that basis:** same as §2.2 — deposits and withdrawals transfer tokens and
change liquidity/tick state; the trading fee is charged in the swap instruction. If the
source diverges from Raydium, this section is where the error would be.

**Fee split:** the 84% / 8% burn / 8% treasury figure recorded in the prior package was **not
re-verified this session** and should not be quoted as established.

**Consequence for the model:** as Raydium CLMM. Note also that this venue's fee tier is
**absent from `config.feeTier.dexDefaults`** and both committed snapshots record
`feeTier: null`, so the configurator already blocks it (§5.3).

### 2.5 The summary matrix

| operation | Orca Whirlpool | Raydium CLMM | Meteora DLMM | PancakeSwap V3 |
|---|---|---|---|---|
| **Add liquidity** (two-token, in ratio) | no pool fee | no pool fee | **composition fee** on non-empty active bin, at total fee rate, `floor` | no pool fee |
| **Add liquidity** (single token / zap) | no pool fee *in this instruction*; the zap is a separate swap | same | same, plus composition fee | same |
| **Remove liquidity** | no pool fee | no pool fee | no pool fee | no pool fee |
| **Swap** | pool fee, 87/12/1 split | pool fee, protocol+fund split | total fee rate, 90/10 split | pool fee, protocol/fund split |
| **Rebalance** | no such instruction: withdraw + swap + deposit | withdraw + swap + deposit | withdraw + swap + deposit, composition fee on the re-entry active bin | withdraw + swap + deposit |
| Token-2022 transfer fee on deposit/withdraw | yes, mint-level | yes, mint-level | not applicable to pool fee | yes, mint-level |

The row that decides A24b is the first one. On three venues a plain deposit costs the pool
**nothing**. On the fourth it costs a fee that is charged on a delta the model cannot express.

### 2.6 Why I am not generalizing

The temptation is to write "CLMMs do not charge on deposit" and be done. Meteora refutes it
within the same four venues. The differences are structural, not cosmetic:

- **Orca and Raydium/Pancake** are tick-based. A deposit at the current tick adds at a known
  ratio; nothing needs converting, so nothing is charged.
- **Meteora** is bin-based with a constant-sum curve inside each bin. A deposit into the
  active bin can shift that bin's composition, which is economically a small swap against the
  bin, so the protocol charges the swap rate on the delta.

That is a real mechanical difference, and it is the reason the recommendation in §5 does not
say "delete the pool-fee term everywhere".

---

## 3. Testing the A24 assumption

### 3.1 Does the modeled entry necessarily swap through the target pool?

**No. It does not necessarily swap at all.**

The engine assumes `swappedFraction = 0.5`. The question "is this swap through the target
pool?" has three answers depending on what the user actually did, and the engine cannot tell
them apart because it never asks:

| what the user did | real conversion | through the target pool? |
|---|---|---|
| already held both tokens, deposited in ratio | **none** | not applicable — no swap |
| held one token, UI or aggregator swapped half first | ~0.5 of the position | **no** — measured `routeUsesThePool = false` on both committed SOL/USDC pools |
| held one token, swapped manually inside the target pool | ~0.5 of the position | yes, and then earns back 87% of it |

Only the third case is consistent with A24b's justification, and it is the one case the
product cannot detect.

### 3.2 Does the modeled exit necessarily swap through the target pool?

**No, and it need not swap at all.** Withdrawal is free on all four venues (§2.5). A swap
happens only if the user then chooses to convert what they withdrew.

The measurement from the prior package holds and I reproduced it independently against
`core/engine/il/concentrated.ts` (`positionValueAt`, `amountsAt`), at `widthPct = 10`,
`size = $1,000`:

| pool | entry | spot | in range at exit? | base share | quote share |
|---|---|---|---|---|---|
| `13MEx6gj` | 952.3954 | 768.5270 | **NO — one-sided** | 100.00% | 0.00% |
| `3ucNos4N` | 102.9477 | 68.7426 | **NO — one-sided** | 100.00% | 0.00% |
| `Czfq3xZZ` | 102.9477 | 68.7426 | **NO — one-sided** | 100.00% | 0.00% |
| `DPAU7wDy` | 175.9529 | 143.4989 | **NO — one-sided** | 100.00% | 0.00% |
| `FjuBy7jj` | 149.6143 | 138.7616 | yes | 84.57% | 15.43% |

Four of five end **100% in one token**. Withdrawing them costs nothing. Converting them to
the other token costs a swap — but that is a *choice*, made after the withdrawal, and it is
the user's, not the position's.

### 3.3 Should entry and exit be symmetric?

This is where I have to correct the prior package, and the correction is in the product's
favour.

**Arithmetically, the symmetric assumption and the asymmetric reality produce the identical
total.** The pool-fee term is `size · fee · swappedFraction` per leg, so two legs give
`size · fee · (sf_entry + sf_exit)`. For a two-token entry (0) and a one-sided exit to the
quote token (1.0):

```
symmetric 0.5 + 0.5  →  size · fee · 1.0
asymmetric 0 + 1.0   →  size · fee · 1.0
```

Verified exactly on the fixture parameters: both come to `$2.719002077860`, difference
`0.000e+0`.

The prior package's §2.4b stated that "the exit pool-fee is understated by 2×". **That is
true of the exit leg and false of the total.** The entry leg is overstated by the same 2×,
and the two cancel exactly. The symmetry is a **presentation defect, not an arithmetic one**.

That is a materially less alarming finding than the prior package implies, and it changes the
recommendation: symmetry needs no formula change and no version bump. It needs the label the
UI already uses — `netAssumption` and `costThresholdAssumption` both print a **combined**
`entry/exit` total, so the split never reaches the screen.

**But there is a second asymmetry the cancellation does not cover.** `slippagePct` and
`gasUsd` are charged **per leg regardless of `swappedFraction`**:

- gas: correctly charged twice — two transactions.
- slippage: charged as `size · slippagePct` on both legs, where `slippagePct` was computed
  from the **full** `size`. For a two-token entry there is no swap and therefore no price
  impact, so the entry slippage is spurious. And for a 0.5 conversion the impact should be
  computed from `0.5 · size`, not `size`.

The docstring in `swap-cost.ts:27-32` defends this: *"the position is moved into a new shape
either way, and the price impact of that move does not shrink because half the tokens were
already in the right ratio."* For a two-token deposit in ratio, the position is **not** moved
into a new shape. The defence does not hold at `swappedFraction = 0`, and it overstates at
`0.5` by roughly the fraction. This is a genuine defect, separate from A24, and it is
second-order today (6.6% of the fixture's entry cost) but first-order at the slippage cap
(`2 × $1,000 × 5% = $100`).

### 3.4 Can the actual route differ from the target pool?

**Yes, and measurably it does.** From the prior package's live Jupiter probes:

- `routeUsesThePool = false` for both committed SOL/USDC pools at $100, $1,000 and $10,000.
- Whole-route cost measured: Raydium CLMM 0.08977%, Meteora DLMM 0.14371%, Whirlpool 0.05834%
  — against a 0.30% pool tier.
- Venue-restricted quotes return `HTTP 400 NO_ROUTES_FOUND` for `dexes=Orca` and
  `dexes=PancakeSwap V3 (Solana)`.

So the real conversion, when one happens, is cheaper than the target tier and routed through
pools that are not the one being LP'd. A24b would therefore move the entry cost **up** toward
a rate the user probably will not pay, which is defensible only as a stated assumption.

### 3.5 Self-rebate: model, disclose, or exclude?

**Disclose. Do not model.** Three reasons, in increasing order of importance:

1. **It is small on the committed pools.** An LP earns back `share × lpSplit × fee`. At
   `$1,000` on the shallowest committed pool (`DPAU7wDy`, $2.27M) the share is 0.0440%; at
   `$100,000` it is 4.40%. Multiplied by Orca's 87% or Meteora's 90%, it stays far below the
   fee itself.
2. **It requires the swap to go through the target pool**, which §3.4 measures it does not.
   An LP swapping in *another* pool earns nothing back. So the rebate is contingent on a
   routing outcome the product cannot observe.
3. **Modelling it would double-count against the revenue line.** The revenue model already
   credits the position with `params.feeTier` on the pool's volume. Crediting it again for
   its own entry swap would count the same fee twice from two directions.

Exclusion is right, but **silence is not**: a reader comparing `entryCost` against a real
swap should be told the number is a gross conversion cost.

### 3.6 Verdict on `swapFee ← params.feeTier`

Per operation, not in aggregate:

| operation | is the target tier the right rate? | why |
|---|---|---|
| two-token deposit (Orca/Raydium/Pancake) | **No — the right rate is zero** | no swap, no fee |
| two-token deposit (Meteora, active bin) | **Partially** | composition fee does use the total fee rate, but on the imbalanced delta, not on `size · sf` |
| zap through the target pool | **Yes**, as a hypothetical | the tier is the rate the pool would charge |
| zap through another route | **No** | the route's rate applies, and it is lower |
| withdrawal, all four | **No — zero** | withdrawal is free |
| exit conversion to the other token | **Yes**, as a hypothetical | if it routes through the target pool |
| rebalance | **Yes per leg, but on an assumed fraction** | see §5.5 |

**Conclusion.** `swapFee ← params.feeTier` is **better than the constant it replaces** and
**wrong as a description of a deposit**. It converts a number that was wrong for the wrong
reason into a number that is right for a hypothetical reason. Whether that is an improvement
depends entirely on whether the hypothetical is disclosed — which is A24a's job, and why
A24a should ship before A24b.

---

## 4. The five alternatives

### A. Treat the target pool fee tier as an explicit hypothetical execution-cost assumption

Keep `swapFee ← params.feeTier`; rename and disclose it as an assumption.

- **Correctness:** honest, if labelled. It states a rate and a fraction and calls both
  assumptions. It does not claim a deposit fee.
- **Limitations:** still assumes a conversion at every leg; still assumes the conversion uses
  the target pool; still cannot express Meteora's composition fee. The rate is right, the
  event is hypothetical.
- **Reproducibility:** full. Deterministic from snapshot + params, already inside
  `resultHash`.
- **UX:** one extra sentence on the cost line. No new input.

### B. Model entry and exit conversion costs independently

Split `entryCost` and `exitCost` into separately-parameterised legs, e.g.
`swappedFractionEntry` and `swappedFractionExit`.

- **Correctness:** the best available match to the measured reality — entry 0 for a two-token
  deposit, exit 1.0 for a one-sided position. §3.3 shows the *total* would not change on the
  committed set, which is precisely the point: this option buys **correct attribution**, not
  a different answer.
- **Limitations:** adds a parameter to `SimParams`, which is hashed; needs a version bump;
  and needs the user to know their own deposit method, which the product currently does not
  ask.
- **Reproducibility:** full, but the parameter set changes, so every existing receipt becomes
  unverifiable unless `engineVersion` is bumped and the old version retained.
- **UX:** honest and demanding — two questions the current form does not ask.

### C. Use actual route quotes when available

- **Correctness:** highest in principle — it measures quantity 3 directly.
- **Limitations:** **currently unreachable for the tracked venues.** `dexes=Orca` and
  `dexes=PancakeSwap V3 (Solana)` return `HTTP 400 NO_ROUTES_FOUND`; the aggregator route does
  not use the LP'd pool (`routeUsesThePool = false`). A quote measures the *user's swap*, not
  the *position's entry cost*, and substituting one for the other is the error the prior
  package was written to prevent.
- **Reproducibility:** **fails the product's core promise.** A quote is time-varying and
  off-chain; it cannot be recomputed from a receipt, so `npm run verify` would have nothing to
  check against. This alone disqualifies it from the hashed path.
- **UX:** a live number that changes on reload, next to a hash that promises determinism.

### D. Allow user-defined cost assumptions

- **Correctness:** whatever the user believes. Honest by construction if labelled `user`.
- **Limitations:** shifts the burden; a user who does not know their zap fraction will leave
  the default, so the default still decides the answer.
- **Reproducibility:** full — the value is in `params` and therefore in the hash.
- **UX:** **this is largely already implemented.** The configurator's fee-tier field pre-fills
  from `typicalTier(dex)` and `feeTierUsed` (`core/format/assumption-lines.ts:89-97`)
  classifies the result as `api` / `dex-default` / `user` by comparing values. Extending the
  same pattern to `swappedFraction` is the cheapest version of this option.

### E. Keep unavailable execution costs out of the core simulation

Remove the pool-fee term from `entryCost`/`exitCost`; report conversion cost as a separate,
clearly-hypothetical figure outside `netUsd`.

- **Correctness:** the most defensible claim. `netUsd` would then contain only what the
  position provably pays: IL and the protocol's own gas. Nothing hypothetical.
- **Limitations:** changes the headline number materially — the pool-fee term is 92% of the
  entry cost in §0.3, and `rebalanceCost` is 75% of total costs at 3 exits. Every published
  figure moves. It also makes the product look better than reality by excluding a cost the
  user will genuinely pay if they zap.
- **Reproducibility:** full, with a version bump.
- **UX:** a cleaner claim, a much bigger number change, and a harder story to tell a judge.

### 4.1 How they compare on the four criteria

| | A | B | C | D | E |
|---|---|---|---|---|---|
| Correctness of the claim | good if labelled | best attribution | best measurement | user-dependent | strongest claim |
| Can it ship hash-neutral? | **yes** | no | no | partly | no |
| Reproducible from a receipt | yes | yes | **no** | yes | yes |
| Needs a new user input | no | yes (2) | no | yes (1) | no |
| Moves the headline number | no | no (total) | no | depends | **yes, large** |

---

## 5. Recommendations

Each item is independent. None is implemented.

### 5.1 A24a — presentation-only cost breakdown

**Ship. Hash-neutral. No version bump.**

Recommended content of the split, extending the reviewed three-way split with the *nature* of
each term:

| line | source | wording that must appear |
|---|---|---|
| pool fee | `params.feeTier` (or `—` when unknown) | **"assumed conversion at the pool's rate"**, not "deposit fee" |
| slippage estimate | `reserveInUsd` → `estimateSlippage` | already says *estimate*; keep it |
| gas | `config.costs.gasUsd` | say it is a configured constant |

Implement by re-deriving at render time, exactly as `feeTierUsed` and `slippageUsed` already
do (`core/format/assumption-lines.ts:89-118`). Do not add fields to `SimulateOutput` — that
would move the hash and defeat the point.

The word that must not survive A24a is "deposit". There is no deposit fee on three of four
venues, and on the fourth it is a different quantity.

### 5.2 A24b — the arithmetic change

**Do not ship on the current justification. Re-scope it.**

A24b is a real improvement — the pool's own tier beats a fixed `0.25%`, and the methodology's
§3.6 table shows the constant is 6× the revenue line on a 0.01% pool. But the reviewed
justification ("the fee the position pays to the pool it is joining") is **false** (§0.1,
§2.5). If it ships, it must ship with a different rationale:

> "The conversion cost is modelled at the target pool's rate, because that is the pool the
> position is exposed to and the only rate the snapshot can justify. It is a hypothetical
> execution cost, not a fee the position pays on deposit."

Conditions before it can be coded:

1. **A24a must land first**, so the relabelled cost line is already on screen when the number
   moves. Otherwise the arithmetic change ships under the old misleading label.
2. **P1 must be answered** (§5.3), because `feeTier` is `null` on 3 of 9 committed snapshots
   and A24b would propagate a null into the cost line.
3. **It requires a version bump.** It changes `SimulateOutput` and therefore `resultHash`
   (`application/build-receipt.ts:61-66` digests `params` and `result`). The prior package
   established the three-scenario hash proof; nothing here changes that.

**Priority note.** §3.6 shows that if `swappedFraction` were corrected to `0` for a two-token
deposit, A24b would have **no effect on the entry or exit legs at all** (`0 × any rate = 0`)
and would only reach the rebalance term. That is an argument for settling §5.6 before
spending a version bump on A24b.

### 5.3 P1 — unknown fee tier

**Unchanged from the prior package, and still a hard gate.**

`pool_fee_percentage` is null for 100 of 100 live Solana pools; `feeTier.dexDefaults` covers
5 DEXes and omits `pancakeswap-v3-solana`; both of its committed snapshots record
`feeTier: null`. The configurator already blocks that venue end-to-end —
`prefillFeeTier` → `typicalTier(...)` → `null` → `feeAsPercent(null)` → `""` → `readSpec`
error `"Fee tier is required."` → `buildParams` returns `null`.

The gate belongs in `application/` and `scripts/lib/verify-report.mjs`, **not** in
`simulate()`, because `SimParams.feeTier` is a bare `number` and `clamps.feeTier.min = 0`
makes `feeTier === 0` indistinguishable from "unset". Nothing in this audit changes that
conclusion.

### 5.4 Entry versus exit cost symmetry

**No formula change. No version bump. Disclosure only.**

§3.3 establishes that the symmetric `0.5`/`0.5` and the asymmetric `0`/`1.0` produce the
identical total on the committed set. The prior package's "understated 2×" framing describes
the exit leg alone and does not survive summing the legs.

What is left is a genuine but presentational issue, and it is already partly handled: both
`netAssumption` and `costThresholdAssumption` print a **combined** `entry/exit` total, so the
split is not on screen. The one place it leaks is the methodology formula page
(`formula-fee.ts:52`), which prints `entryCost` and `exitCost` as separate terms, implying two
independently computed charges.

**Recommendation:** in the methodology page, state that `entryCost` and `exitCost` are the
same expression applied to the same assumed fraction, and that a real exit is usually *more*
one-sided than a real entry. That is a docs change, hash-neutral.

If the team later wants correct per-leg attribution, that is option B (§4) and needs a
version bump — but it will not change the answer on any committed pool.

### 5.5 Rebalance costs

**The count is right. The per-leg fraction is an assumption, and it is the dominant term.**

`rebalanceCount` counts transitions, not days — that is correct and well argued in
`rebalance-cost.ts:13-24`. Two legs per decision is correct: an exit and a re-entry are two
transactions. Gas is therefore charged correctly.

What is assumed is the fraction converted at each leg:

- A rebalance starts from an out-of-range position, typically **100% one token**.
- Withdrawing it is free (§2.5).
- Re-entering at the same width requires a 50/50 mix, so roughly **0.5 of the position** must
  be converted — not 1.0.
- The model charges `swapCost` on **both** legs at `swappedFraction = 0.5`, i.e.
  `0.5 + 0.5 = 1.0` per decision, against a realistic ~0.5.

So the rebalance pool-fee is plausibly **overstated by ~2×**, not understated. Combined with
§3.3 this inverts the prior package's direction of error on the largest term: `rebalanceCost`
is **75% of total costs** at the fixture's 3 exits, so a 2× overstatement there dominates a
negligible net effect elsewhere.

**Recommendation:** do not change the arithmetic in this pass. **Add the assumption to the
disclosure**: the exits line already says "each one charged two swap costs"; it should also
say the conversion fraction is assumed. Any change to the fraction is option B and needs a
version bump.

I want to be explicit that this estimate carries more uncertainty than the others: it depends
on what width the user re-enters at, and a narrower re-entry needs a larger conversion. I
have not measured it per pool, and the ~2× figure should be treated as a direction, not a
calibrated value.

### 5.6 The `swappedFraction` defect — a separate finding needing a decision

Three distinct problems, which should not be bundled into A24.

**(a) The documented semantics are economically wrong.** `swap-cost.ts:18-25` says:

> A manual two-token entry supplies both tokens in the pool's existing ratio, so only the
> unbalanced part is swapped — `0.5` of the position. A single-asset zap swaps the entire
> deposit into the right mix, so it pays the swap fee on `1.0`.

Both branches are wrong. A two-token entry in ratio converts **nothing** (`0`). A zap into a
50/50 position converts **about half** (`0.5`), because you hold one token and need half of it
turned into the other. `1.0` would require converting the entire position into a token it
already is — which is not what a balanced entry does.

The test file encodes the same error: `tests/unit/engine/costs/swap-cost.test.ts:30-36`
asserts "a single-asset zap costs more than a manual entry" with `manual = 0.5` and
`zap = 1.0`.

**(b) The constant is named for one thing and valued for another.**
`MANUAL_DEPOSIT_SWAPPED_FRACTION = 0.5` (`param-fields.ts:49`) is documented as "a manual
two-token deposit, so half the position is swapped". The value `0.5` is the *zap* value under
the corrected semantics of (a), and the *manual* value is `0`. So the app charges a zap-shaped
conversion under a manual-shaped name.

**(c) The documented zap path is unreachable, and for an entry it should be.**
`clampParams` passes `swappedFraction` through `clampSlippage(…, clamps.slippage.min,
clamps.slippage.max)` (`clamp-params.ts:49`) against `clamps.slippage = { min: 0, max: 0.5 }`
(`config.json:25`), and `clampNumber` **throws** rather than clamping
(`core/validation/clamps.ts:47-55`). Measured this session:

```
swappedFraction 0    -> OK 0
swappedFraction 0.5  -> OK 0.5
swappedFraction 0.75 -> THROW ClampError slippage must be within [0, 0.5], got 0.75
swappedFraction 1    -> THROW ClampError slippage must be within [0, 0.5], got 1
```

So the `1.0` path is dead code. For an **entry** that is accidentally correct — `1.0` is the
wrong value anyway per (a). For an **exit to a single token from a one-sided position** it is
not correct: `1.0` is exactly the right fraction there, and the clamp forbids it.

`swappedFraction` is not user-editable — `FieldName` is
`"size" | "widthPct" | "lookbackDays" | "feeTier"` (`param-fields.ts:51`) — so nothing in the
app can reach the throwing range today. The defect is **latent**, and it will become live the
moment anyone offers a deposit-method choice.

**Recommendation:** decide, do not silently fix. The options are (i) leave as is and correct
only the docstring, (ii) give `swappedFraction` its own clamp in `config.json` with
`max: 1` and correct the semantics, or (iii) defer until option B. Any of these changes the
`clamps` section, and (ii) can move results for any caller that passes a value above 0.5. This
is a decision for the owner, not a cleanup.

### 5.7 Approval sheet

Ten independent lines. Nothing proceeds without an explicit answer on each.

| # | Item | Hash | Version bump | Recommendation |
|---|---|---|---|---|
| 1 | A24a cost breakdown, pool fee / slippage / gas | no | no | **Ship** |
| 2 | A24a wording: "assumed conversion", never "deposit fee" | no | no | **Ship** |
| 3 | A24b arithmetic `swapFee ← params.feeTier` | **yes** | **yes** | **Hold** — premise false; re-scope per §5.2 |
| 4 | A24b must not be coded before A24a lands | — | — | **Accept** |
| 5 | P1 gate in `application/` + `verify-report.mjs`, not `simulate()` | no | no | **Accept** (unchanged) |
| 6 | Entry/exit symmetry: no formula change, docs only | no | no | **Ship** |
| 7 | Rebalance: disclose the assumed fraction, do not change it | no | no | **Ship** |
| 8 | Self-rebate: disclose, do not model | no | no | **Accept** |
| 9 | `swappedFraction` semantics: pick (i), (ii) or (iii) from §5.6 | depends | depends | **Decide** |
| 10 | Slippage charged on full `size` at every leg, incl. `sf = 0` | yes if changed | yes | **Defer** — separate defect, second-order today |

Item 10 is recorded here because I found it while answering §3.3 and it should not be
rediscovered as new. It is not part of A24 and should not be bundled.

---

## 6. What I did not verify

Stated plainly, because the recommendations lean on these.

1. **PancakeSwap V3 Solana source was not read.** I could not find a public repository for the
   Solana deployment. §2.4 rests on the on-chain IDL (`amm_v3`, 27 instructions, matching
   event shapes) and on independent indexers. If Pancake diverges from Raydium CLMM in the
   liquidity instructions, §2.4 is where this document is wrong.
2. **The PancakeSwap fee split (84/8/8) was not re-verified this session.** It appears in the
   prior package. Do not quote it as established on this document's authority.
3. **No on-chain transaction was executed or decoded.** Every protocol claim comes from source
   code or official documentation. I did not observe a real deposit, withdrawal or swap, and I
   did not measure the fee actually charged on any real transaction.
4. **Meteora's composition fee was not measured numerically.** §2.3 quotes the published
   formula and its boundary conditions; I did not compute what it would charge on any
   committed pool, because the snapshot has no bin-level data.
5. **The ~2× rebalance overstatement in §5.5 is a direction, not a calibrated value.** It
   depends on re-entry width, which the model does not record per rebalance.
6. **Raydium CLMM's `fee_growth_inside` settlement path** was read as "settle accrued earnings,
   not charge a fee". That reading is based on `personal_position.increase_liquidity(...)`
   receiving the fee-growth values and on the absence of any fee deduction in the transfer
   amount. I did not trace `modify_position` line by line to rule out a hidden charge.

---

## 7. Reproduction

Every measured number above can be re-derived without writing a file.

**Fixture identity** — reproduces `entryCost = $1.359501`:

```powershell
node -e "const r=parseFloat('5586527.3295');const slip=Math.min(0.5*1000/r,0.05);
console.log(1000*(0.0025*0.5+slip)+0.02)"   # 1.3595010389298052
```

**Symmetry identity** — symmetric and asymmetric totals are equal:

```powershell
node -e "const s=1000,f=0.0025,sl=0.00008950103892980516,g=0.02;
const c=x=>s*(f*x+sl)+g;console.log(2*c(0.5), c(0)+c(1))"   # 2.719002077860, 2.719002077860
```

**Clamp defect** — `swappedFraction` above 0.5 throws:

```powershell
node --import ./scripts/lib/ts-resolve.mjs -e "
import('./core/engine/clamp-params.ts').then(async m=>{
  const c=JSON.parse((await import('node:fs')).readFileSync('config/config.json','utf8'));
  const b={size:1000,widthPct:10,lookbackDays:90,model:'clmm',includeCosts:true,gasUsd:0.02,feeTier:0.003};
  for(const sf of [0,0.5,0.75,1]){ try{ m.clampParams({...b,swappedFraction:sf},c); console.log(sf,'OK'); }
  catch(e){ console.log(sf,'THROW',e.message); } } })"
```

**Exit composition** — 4 of 5 committed pools are 100% one token at exit: call
`positionValueAt` and `amountsAt` from `core/engine/il/concentrated.ts` at
`lower = entry·0.9`, `upper = entry·1.1`, `size = 1000`, using the entry/spot pairs in §3.2.

**State unchanged:** `HEAD` is `78600d8`; `config.version` is `1.0.0`;
`tests/fixtures/receipt-sample.json` is untouched; `npm run verify` reports **MATCH**
(`sha256:c7ade67e…bbd5b2`); no probe file was created or left behind.

---

## 8. The recommendation, in three sentences

A24b's premise is false: on Orca, Raydium CLMM and PancakeSwap V3 Solana a deposit or
withdrawal pays the pool **no** trading fee, and Meteora's composition fee is charged on a
delta the current formula cannot express — so `swapFee ← params.feeTier` is a better guess
than the constant, not a correction. Ship A24a first and make it say *assumed conversion at
the pool's rate*, never *deposit fee*; then decide A24b on that new rationale, with P1
answered and a version bump. Settle the `swappedFraction` semantics (§5.6) before spending
that bump, because a corrected fraction would make A24b's arithmetic invisible on the entry
and exit legs.
