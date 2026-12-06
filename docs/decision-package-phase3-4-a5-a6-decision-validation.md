# Decision package — Phase 3.4: A5 / A6 decision validation and unsupported-model safety design

**Status: READ-ONLY VALIDATION. Nothing in this document is approved. No application source, configuration, snapshot, fixture, receipt, baseline or formula was changed by this task.**

This document validates `docs/decision-package-phase3-3-a5-a6-classification.md`. It does not
replace it, and it does not implement anything from it. Its job is narrower and less
comfortable: to decide which of the Phase 3.3 claims survive re-measurement, which overstated
their evidence, and what a safe design would actually require.

**Every claim below carries one of five labels:**

| label | means |
|---|---|
| **measured** | produced by a read-only probe against committed data or mainnet RPC during this task, reproducible with the named script |
| **documented** | stated by a vendor's own documentation, cited |
| **inferred** | a conclusion drawn from measured/documented facts, not itself measured |
| **hypothetical** | a proposal; no measurement exists |
| **unverified** | could not be established in this environment; stated as an open gap |

Where Phase 3.3 made a claim and this audit re-measured it differently, the correction is
stated explicitly rather than silently applied.

---

## 1. Executive conclusion

### 1.1 The four findings that change the Phase 3.3 decision

**Finding 1 — the forced-CLMM figures were correctly labelled in §6.5 but mislabelled throughout
the rest of the document.** *(measured)* Phase 3.3 §6.5 says exactly the right thing: the
−$805.51 / −$754.95 figures are "a measured sensitivity to the model choice… **not** a validated
DLMM result." That sentence is sound. But the surrounding document repeatedly calls the same
numbers "the error", "wrong by", "understates loss", and in F3's heading "understates loss by
roughly an order of magnitude." Those are claims about the size of a defect against a known truth.
No known truth exists: **there is no validated DLMM model in this repository, and therefore no
measured DLMM answer to be wrong against.** §2.2 catalogues twelve passages — eleven economic or
evidential overstatements plus one proposed test whose framing would license the same reading —
and gives corrected wording for each.

The correct three-way split, which Phase 3.3 never states as a single table:

| quantity | status | what it is |
|---|---|---|
| CP output on MU/USDC, SKHY/USDC | **measured** | what the product actually prints today |
| CLMM output with `type` forced to `clmm` | **measured** | what the *existing concentrated formula* would print; not a DLMM result |
| DLMM output | **does not exist** | no bin-level formula, no bin-level data; **hypothetical** at best |

**Finding 2 — the economic blast radius is narrower than Phase 3.3 implies.** *(measured)*
Phase 3.3 says the fallback "understates loss" without stating which fields move. Forcing the
model from `cp` to `clmm` on the two committed pools changes **six of nineteen** inspected output
fields: `ilUsd`, `ilPct`, `netUsd`, `netVsHodlUsd`, `breakEvenDay`, and `health.total`. The other
thirteen — the three fee-band values, `timeInRange`, `entryCost`, `exitCost`, `rebalanceCount`,
`rebalanceCost`, `exitCount`, `entryPrice`, both range bounds, and **`health.band`** — are
**byte-identical** between the two models. Measured identity: `delta net = delta il` exactly
(`−805.505408` for MU/USDC, `−754.953201` for SKHY/USDC), so no cost or fee term moves.

This matters for the decision in two ways. First, a refusal or a research-only state does **not**
discard a mostly-broken screen: the fee model, cost model and time-in-range are still correct, and
only the IL-derived half is unsupported. Second, the score moves (73.74 → 70.52) while the *band*
does not (`safe` → `safe`), which is precisely why the band cannot be used as evidence that the
model choice is immaterial — see §5.2.

**Finding 3 — program ID is not sufficient to determine mechanism, and neither is program ID
plus discriminator.** *(measured + documented)* This is the finding that most changes the Phase
3.3 recommendation. Phase 3.3 Option 2 proposes "resolve the pool's owning program… map *program
id* → mechanism" and calls it "the recommended direction." Measured against the committed data
and mainnet:

- One program serves many mechanisms. `CAMMCzo5…` (Raydium CLMM), `CPMMoo8L…` (Raydium CPMM),
  `HpNfyc2S…` (PancakeSwap V3), `LanMV9sA…` (Raydium LaunchLab) and `REALQqNE…` (byreal) all
  publish the **same** account discriminator `f7ede3f5d7c3de46` = `sha256("account:PoolState")[:8]`.
  Five programs, five mechanisms, one discriminator, and the same layout signature in two cases.
- Within a single program, mechanisms vary. Raydium documents `CAMMCzo5…` as CLMM, and separately
  documents a Stable AMM as a different program with "source not publicly available"; Meteora
  documents DAMM v2 as serving **both** concentrated-range and full-range compounding pools in
  one program; Orca documents a Splash Pool at tick spacing 32896 alongside CLMM in the same
  Whirlpool program; DAMM v1 carries a `curve_type` enum of `ConstantProduct | Stable{amp,…}`.
- Discriminators are Anchor `account:<Name>` hashes and are **not globally unique** — verified by
  recomputation: `account:Pool` → `f19a6d0411b16dbc` (shared by DAMM v1, DAMM v2 and pumpswap),
  `account:LbPair` → `210b3162b565b10d`, `account:Whirlpool` → `3f95d10ce1806309`,
  `account:PoolState` → `f7ede3f5d7c3de46`.

Consequence: a `programId → mechanism` table would be **a second human-authored lookup with the
same structural flaw as `dex → type`**, just at a lower granularity. It reduces the ambiguity; it
does not remove it. §3 gives the deterministic four-state policy that replaces it.

**Finding 4 — receipt metadata outside `resultHash` is tamper-undetectable, but `pool.type` is
cross-checkable.** *(measured)* Phase 3.3 Q6 proposes adding pool type / DEX / program id to the
receipt "outside the hash", describing it as "hash-neutral, receipt-compatible." Measured: the
verifier accepts arbitrary extra fields and does not validate them. A receipt with
`poolType: "cp"` (a lie — the pool is `clmm`) **verifies MATCH**. So a metadata field outside
the hash is *asserted*, not *proven*.

But there is an asymmetry Phase 3.3 missed: `snapshot.pool.type` and `snapshot.pool.dex` are
**inside `snapshotHash`**, which the verifier already loads and already recomputes. So a receipt
field that duplicates `pool.type` **can** be independently cross-checked against data the
verifier already trusts, and a lie is detectable. A `programId` field **cannot** — the snapshot
carries no program id (`snapshot.pool` keys measured: `address, name, dex, type, reserveInUsd,
poolCreatedAt, feeTier`). §6 gives the design that exploits this.

### 1.2 What is recommended, and what is not

**Recommended staged policy (pending review, nothing approved):**

1. **Stage A — the four-state policy, hash-neutral.** Introduce the four classification states
   (§4) and render them: `verified-supported` shows everything as today; `verified-unsupported`
   withholds the IL-derived figures, the band and the receipt while keeping the model-independent
   figures; `unresolved` and `invalid-or-unavailable` refuse. No arithmetic change, no
   `resultHash` change for any committed pool. This is the only stage that is hash-neutral *and*
   removes the unsupported claim, because it distinguishes three render states rather than adding
   a banner to one.
2. **Stage B — receipt cross-check fields** for `poolType` and `dex` only (both snapshot-backed),
   with a verifier rule that rejects a mismatch. Still hash-neutral for `resultHash`.
3. **Stage C — the DLMM question**, decided only after the bin-level evidence gap closes. Not
   schedulable as an implementation task today.

**Explicitly not recommended:** Option 6 *as Phase 3.3 defined it* (render provenance and keep
showing normal results, health band, Stability and Rolling unchanged). §5 shows why: rendering
`reason` beside a `safe` health band, a 99% `robustWidthPct` and a 32.1% win rate does not make
those numbers safe, and the current UI has no way to express "this figure is not supported"
other than by refusing to render it.

**Option 3 (add `meteora` to the `clmm` list) remains rejected**, and this audit strengthens the
rejection with a measurement Phase 3.3 did not have: the `meteora` DEX id in committed data spans
**27 distinct addresses**, of which **26 are owned by `LBUZ…` (DLMM)** and **1 by `Eo7WjKq…`
(DAMM v1)**. Phase 3.3 reported "29 addresses / 26:1"; the population is 27, not 29. The
qualitative finding is unchanged and re-confirmed; the count was wrong.

### 1.3 What this audit could not establish

The single most important open question is unchanged from Phase 3.3 and remains **unverified**:
whether the true IL on these two DLMM pools is closer to the CP figure, the CLMM figure, or
neither. Without that, no statement of the form "the product is wrong by $X" is supportable, and
this document does not make one.

---

## 2. Corrected economic claims

### 2.1 The three-way split, stated once

Phase 3.3 compared two numbers and described the gap between them as an error. The correct
framing has three positions, and only two of them are measurable:

| # | quantity | how produced | label | is it a DLMM answer? |
|---|---|---|---|---|
| 1 | **CP output** | `simulate` with committed `pool.type = "unknown"` → `selectModel` → `cp` | **measured** | no — it is a constant-product answer to a bin-based pool |
| 2 | **Forced-CLMM output** | `simulate` with `pool.type` overridden to `"clmm"` in memory | **measured** | **no** — it is the repo's continuous-`L` formula applied to a bin-based pool |
| 3 | **DLMM output** | would require a bin-crossing IL model and bin-level data | **hypothetical / does not exist** | yes, by definition |

The gap between (1) and (2) is therefore **the sensitivity of the output to a choice between two
models, neither of which is validated for this pool type.** It is a measurement of *model
sensitivity*, not a measurement of *error*. Both numbers can be wrong; they can be wrong in
opposite directions; the truth can lie outside the interval they bound. Nothing measured here
establishes that the truth is closer to (2) than to (1).

**Measured magnitudes, restated in the correct frame** *(measured; `D:\Hackathon Project\a5-probe.mjs`,
re-run during this task, size $10,000)*:

| pool | width | CP IL | forced-CLMM IL | IL sensitivity | CP net | forced-CLMM net | net sensitivity | sign flip |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| MU/USDC | ±10% | −$57.24 | −$862.75 | $805.51 | **+$707.51** | **−$97.99** | **$805.51** | **yes** |
| MU/USDC | ±20% | −$57.24 | −$588.07 | $530.83 | +$1,236.39 | +$705.56 | $530.83 | no |
| SKHY/USDC | ±10% | −$51.74 | −$806.69 | $754.95 | **+$114.22** | **−$640.73** | **$754.95** | **yes** |
| SKHY/USDC | ±20% | −$51.74 | −$531.82 | $480.08 | +$680.33 | +$200.25 | $480.08 | no |

The IL sensitivity ratios are **15.07×** (MU/USDC) and **15.59×** (SKHY/USDC) — the forced-CLMM
model reports roughly fifteen times the IL of the CP model on the same window.

### 2.2 Every Phase 3.3 sentence that overstates the evidence, with corrected wording

Each row quotes Phase 3.3 verbatim, names what is wrong with it, and gives replacement text. The
replacement is what this audit would accept as supportable.

| # | Phase 3.3 location | Phase 3.3 wording (verbatim) | defect | corrected wording |
|---|---|---|---|---|
| C1 | §1 F3 heading (line 83) | "on the affected pools it understates loss by roughly an order of magnitude, and it reverses the sign of the result" | "understates loss" asserts a known true loss that is larger. No DLMM loss was measured. "An order of magnitude" is a ratio of 15.07×/15.59× between two models, not against truth. | "on the affected pools, switching from the CP model to the existing concentrated model changes the reported IL by roughly fifteen-fold and reverses the sign of the net result; **neither figure is a validated DLMM result**" |
| C2 | §1 F3 body (line 95–97) | "Two independent pools, both with a sign reversal at the committed default width. This is not a rounding difference; the product reports a profitable range where the correct curve reports a loss." | "the correct curve" names the forced-CLMM run as correct. It is not validated for DLMM. | "Two independent pools, both with a sign reversal at the committed default width. This is not a rounding difference: the product reports a profitable range where the repository's *other* curve reports a loss. Which of the two is closer to a real DLMM outcome is **unverified** (§9, gap 1)." |
| C3 | §1 F3 body (line 99–100) | "the health band does not move across a $805 sign flip" | fine as a measurement, but "$805 sign flip" reads as an $805 error. It is an $805 model sensitivity. | "the health band does not move across a $805 model-sensitivity sign flip" |
| C4 | §1 F3 body (line 111–114) | "net profit moves from +$707.51 to −$97.99. A reader cannot detect the model error from the verdict" | "the model error" presupposes the second column is the error-free one. | "net profit moves from +$707.51 to −$97.99 depending on which of the two models is selected. A reader cannot detect **the model choice** from the verdict" |
| C5 | §1 F4 heading (line 116) | "Stability and Rolling inherit the error" | "the error" presupposes a known error magnitude. | "Stability and Rolling inherit the **model sensitivity**" |
| C6 | §1 F4 body (line 148–150) | "The rolling screen's headline claim — 'this range held up on 75% of entry dates' — becomes '32%' on the same data. … This is a bigger distortion than the single-window result page" | "distortion" implies a correct value was distorted. Both are outputs of a chosen model. | "The rolling screen's headline figure moves from 75.4% to 32.1% on the same data, depending on the model selected. The swing is larger than the single-window result page's, because it compounds across 134 entries." |
| C7 | §6.4 table row (line 477) | "Re-record the 2 snapshots with a resolved type → −$805.51 / −$754.95 at ±10%" | presents the forced-CLMM delta as the consequence of resolving the type. Resolving the type to DLMM would produce a *third* number that does not exist yet. | "re-recording with a resolved type produces a **different** result whose magnitude is **unknown** until a DLMM model exists; the forced-CLMM run is a sensitivity bound on the model choice, not a prediction of the re-recorded value" |
| C8 | §6.4 table row (line 480) | "Program-id classification → −$805.51 / −$754.95 at ±10% once DLMM is modelled" | labels the CLMM figures as what a DLMM model would yield. Contradicts §6.5 in the same document. | "program-id classification changes *which model runs*; the resulting figure is **unknown** — the CLMM figures are a sensitivity proxy, explicitly not a DLMM prediction" |
| C9 | §7 Option 1 (line 521) | "removes the −$805.51 / −$754.95 error by removing the number" | calls the sensitivity an error. | "removes the unsupported IL-derived figures by removing them; the −$805.51 / −$754.95 sensitivity is what the reader no longer has to interpret" |
| C10 | §7 Option 5 (line 588) | "the number still exists and is still −$805.51 wrong" | "still wrong" — unmeasured. | "the number still exists and is still **unsupported**; its distance from a real DLMM outcome is unknown and may be larger or smaller than $805.51" |
| C11 | §9 test 4 (line 673–674) | "Band-insensitivity test. Assert and pin that the health band is identical across the CP/CLMM switch on MU/USDC" | As a *test* this is sound (it pins a measured fact). But pinning it without also pinning that the band is not evidence of correctness would let a future reader cite the test as support. | keep the test, and add: the test must assert **only** insensitivity, and its name/comment must state that insensitivity is a defect of the score, not a property that licenses the output |
| C12 | §11 gap 4 (line 754–757) | "This is the single most important open question, because it determines whether the current output is wrong by $805 or by some other amount." | "wrong by $805" again. | "…because it determines whether the current output is **closer to** the CP figure, the forced-CLMM figure, or neither — and therefore whether the sensitivity measured here overstates or understates the problem" |

**Sentences that are already correct and should be preserved verbatim.** Phase 3.3 §6.5 (lines
491–508) is the model for how the rest should read, as is §11 gap 1 (lines 737–740). The
correction work in §2 is largely a matter of making the other twelve passages agree with §6.5.

### 2.3 What is *not* corrected, because it is sound

These Phase 3.3 claims were re-measured and hold exactly:

- The sign reversal at ±10% on both pools. *(measured)*
- The health band is identical across the model switch at every width tested, while the score
  moves 73.74 → 70.52 (MU/USDC ±10%). *(measured, `p33-hash-probe.mjs` §2)*
- `robustWidthPct` moves 20% → 99% (MU/USDC) and 30% → 99% (SKHY/USDC). *(measured,
  `p33-stability-rolling-probe.mjs`)*
- Rolling win rate moves 75.4% → 32.1% (MU/USDC, n=134) and 59.0% → 30.8% (SKHY/USDC, n=117);
  worst outcome moves −$360.17 → −$2,400.67 and −$359.34 → −$1,806.83. *(measured)*
- Every remedy that changes the classification, the model, the `reason` field, the
  `isConservative` name, adds `result.poolType`, or bumps `engineVersion` moves `resultHash`.
  *(measured, `p33-hash-probe.mjs` §3–4)*
- `snapshot.pool.type` is inside `snapshotHash`; changing it alone moves the snapshot hash.
  *(measured: `edb4524b…` → `4be7b60c…`)*

---

## 3. Classification evidence and limitations

### 3.1 Four identities that must not be conflated

Phase 3.3 used "classification" to mean one thing. The evidence shows it is four independent
identities, and the product currently derives the fourth from the first.

| identity | what it answers | source available today | example |
|---|---|---|---|
| **venue identity** | which product family does a human call this? | Coingecko `relationships.dex.data.id` | `meteora` |
| **program identity** | which on-chain program owns the pool account? | `getAccountInfo` → `accountInfo.owner` | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` |
| **mechanism identity** | how does this pool price a swap? | **nothing currently recorded**; needs decoded state or vendor docs | bin-based / tick-based / constant-product / stable-swap / bonding-curve |
| **model support** | does this repo have a validated formula for that mechanism? | the repo itself: `cp` and `clmm` only | `clmm` is **not** validated for bin-based |

The A5 defect is a collapse of all four into one: `venue → type → model`. Every identity in that
chain is a *different* level of abstraction, and the two hops between them are both unsound.

### 3.2 Measured: venue → program is not one-to-one

*(measured, `D:\Hackathon Project\p34-venue-program-map.mjs`, paced and retried, one or two
representatives per DEX id from committed data)*

| committed `dex` id | sampled | owner program | space | discriminator |
|---|---:|---|---:|---|
| `meteora` | 2 | `LBUZKhRx…` | 904 | `210b3162b565b10d` |
| `meteora-damm-v2` | 1 | `cpamdpZCG…` | 1112 | `f19a6d0411b16dbc` |
| `meteora-dbc` | 1 | `dbcij3LW…` | 424 | `d5e005d16245775c` |
| `raydium-clmm` | 2 | `CAMMCzo5…` | 1544 | `f7ede3f5d7c3de46` |
| `raydium` | 2 | `CPMMoo8L…` | 637 | `f7ede3f5d7c3de46` |
| `raydium-launchlab` | 2 | `LanMV9sA…` | 429 | `f7ede3f5d7c3de46` |
| `stonkfun` | 2 | `LanMV9sA…` | 429 | `f7ede3f5d7c3de46` |
| `orca` | 2 | `whirLbMi…` | 653 | `3f95d10ce1806309` |
| `pancakeswap-v3-solana` | 2 | `HpNfyc2S…` | 1544 | `f7ede3f5d7c3de46` |
| `byreal` | 2 | `REALQqNE…` | 1544 | `f7ede3f5d7c3de46` |
| `pumpswap` | 2 | `pAMMBay6…` | 301 | `f19a6d0411b16dbc` |
| `pump-fun` | 2 | `6EF8rrec…` | 166 / 206 | `17b7f83760d8ac60` |
| `manifest` | 2 | `MNFSTqtC…` | 4096 | `f0af618f939f7143` |
| `zerofi` | 2 | `ZERor4x…` | 38176 | `0500000000000000` |
| `humidifi` | 1 | `9H6tua7j…` | 1728 | `d3a5ed83c690d169` |

Two distinct `dex` ids (`raydium-launchlab`, `stonkfun`) resolve to the **same** program
`LanMV9sA…`. So venue identity does not determine program identity either — the mapping is
many-to-many in both directions.

### 3.3 Measured: the `meteora` DEX id spans two mechanisms

*(measured, `D:\Hackathon Project\p34-meteora-population.mjs`, paced, every address retried)*

Of **27** distinct addresses attributed to `dex: "meteora"` across `data/`:

| owner program | mechanism (per Meteora docs) | count |
|---|---|---:|
| `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | DLMM (`lb_clmm`) | **26** |
| `Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB` | DAMM v1 (`amm`, dynamic AMM) | **1** |

The single DAMM v1 pool is `HcjZvfeSNJbNkfLD4eEcRBr96AD3w1GpmMppaeRZf7ur` (mSOL/SOL), which
appears in the committed exit-dependency scan
`data/exit/So11111111111111111111111111111111111111112.json` under `dex: "meteora"`. *(measured)*

**Correction to Phase 3.3:** the population is 27, not 29; the split is 26:1 as reported. The
qualitative conclusion — that the `meteora` id cannot be mapped to a single type — is unchanged
and now rests on a complete enumeration of committed data rather than a sample.

**Methodological note, and a warning for anyone re-running this.** The first, unpaced sweep
returned `NOT FOUND` for `4sC7TFsm`, `si9vpHXM` and `uK2i6HFT` — three accounts that provably
exist (`4sC7TFsm` is a committed pool measured successfully in Phase 3.3). A paced re-check with
retries found all three. *(measured, `p34-negative-control.mjs`)* **Any negative result from a
Solana public RPC in this project must be re-verified with pacing before it is reported.** A
false `NOT FOUND` in a classification system would become a false `invalid-or-unavailable`
refusal, which is a user-visible wrong answer.

### 3.4 Measured and documented: program identity does not determine mechanism

This is the finding that most constrains the design.

**(a) One discriminator, five programs, five mechanisms.** *(measured)* `f7ede3f5d7c3de46` is
`sha256("account:PoolState")[:8]` (recomputed and matched). It appears on:

| program | space | documented mechanism |
|---|---:|---|
| `CAMMCzo5…` Raydium CLMM | 1544 | concentrated liquidity (tick-based) — **documented** (Raydium program table) |
| `CPMMoo8L…` Raydium CPMM | 637 | constant product — **documented** (Raydium program table) |
| `HpNfyc2S…` PancakeSwap V3 | 1544 | concentrated liquidity — **documented** by account layout identity; PancakeSwap Solana has no public source repo (**unverified** from source) |
| `LanMV9sA…` Raydium LaunchLab | 429 | bonding-curve launch — **documented** (Raydium program table; "source not publicly available") |
| `REALQqNE…` byreal | 1544 | **unverified** — no vendor documentation reached in this environment |

So `(program, discriminator)` is not a mechanism key: `CPMMoo8L…` with `PoolState` is
constant-product while `CAMMCzo5…` with the same `PoolState` is concentrated.

**(b) One discriminator, three programs, three mechanisms.** *(measured)* `f19a6d0411b16dbc` is
`sha256("account:Pool")[:8]`; it appears on DAMM v1 (`Eo7WjKq…`, space 1387), DAMM v2
(`cpamdpZ…`, space 1112) and pumpswap (`pAMMBay6…`, space 301).

**(c) One program, several mechanisms — documented by the vendors:**

| program | mechanisms documented in the same program | source |
|---|---|---|
| `cpamdpZCG…` DAMM v2 | concentrated-range **and** full-range compounding, in one program | Meteora, *DAMM v2 Concentrated Liquidity* / *Compounding Liquidity* |
| `whirLbMi…` Orca Whirlpools | CLMM **and** Splash Pool (full-range passive, tick spacing 32896, 1% fee) | Orca, *llms.txt* fee-tier table and "Splash Pool vs Concentrated Liquidity Pool" |
| `Eo7WjKq…` DAMM v1 | constant-product **and** StableSwap, selected by the `curve_type` field (`CurveType::ConstantProduct \| Stable{amp,…}`) | Meteora, *DAMM v1 Program Accounts*, Enums table |
| `CAMMCzo5…` Raydium CLMM | CLMM pools; Raydium separately documents Stable AMM, LaunchLab, AMM Routing as distinct programs | Raydium, *Program addresses* |

**(d) Mechanism can differ while the program is identical and the layout is identical.** *(measured)*
`Czfq3xZZ…` (Orca SOL/USDC) and a Splash Pool share `space = 653` and discriminator
`3f95d10ce1806309`; the difference is a `tickSpacing` value of 32896 inside the account.
Classifying by program id alone would label a Splash Pool as a CLMM pool and apply a
concentrated-range IL formula to a full-range position.

### 3.5 What this means for Option 2 as written

Phase 3.3 Option 2 says: *"Resolve the pool's owning program with `getAccountInfo` and map
*program id* → mechanism."* On the evidence in §3.4, that mapping would be:

- **correct** for the six committed pools — all six resolve unambiguously *(measured)*;
- **structurally incomplete** in general — it is a human-authored table keyed on a field that
  does not determine the answer, exactly the flaw F2 identified in `dex → type`, one level down;
- **silently wrong** for the Orca Splash Pool and the DAMM v2 compounding pool, where the
  program is right and the mechanism is not *(documented)*.

**The minimum evidence required before assigning a supported model is therefore not a program id.**
It is, at minimum, `(program, discriminator, decoded mechanism selector)` — for example
`curve_type` for DAMM v1, `tickSpacing != 32896` for Orca, the concentrated-vs-compounding flag
for DAMM v2 — **plus** a statement that the repository has a validated formula for that
mechanism. Two of those three inputs are not recorded anywhere in the current pipeline.

### 3.6 Evidence strength per committed pool

| pool | recorded `dex` | recorded `type` | owner program | mechanism (documented) | evidence label |
|---|---|---|---|---|---|
| `13MEx6gj…YF5` MU/USDC | `meteora` | **`unknown`** | `LBUZ…` | DLMM (bin-based) | program **measured**; mechanism **documented**; *no validated model* |
| `DPAU7wDy…hgi` SKHY/USDC | `meteora` | **`unknown`** | `LBUZ…` | DLMM (bin-based) | same |
| `3ucNos4N…Uxv` SOL/USDC | `raydium-clmm` | `clmm` | `CAMM…` | CLMM | **measured** + **documented**; model exists |
| `4sC7TFsm…nQy` USDT/USDC | `pancakeswap-v3-solana` | `clmm` | `HpNf…` | CLMM (inferred from layout identity) | program **measured**; mechanism **inferred** from `PoolState`/space 1544 identity; model exists |
| `Czfq3xZZ…4zE` SOL/USDC | `orca` | `clmm` | `whir…` | Whirlpool | **measured** + **documented**; model exists. *Caveat: could be a Splash Pool — `tickSpacing` not recorded, so this is **unverified*** |
| `FjuBy7jj…Jza` SPCX/USDC | `raydium-clmm` | `clmm` | `CAMM…` | CLMM | **measured** + **documented**; model exists |

The Orca caveat is a new finding of this audit: **the committed Orca snapshot is classified
`clmm` but nothing in the snapshot proves it is not a Splash Pool.** Its `space` (653) and
discriminator (`3f95d10ce1806309`) are identical for both mechanisms. It is probably a CLMM pool
(the pair is SOL/USDC, not a launch pair), but "probably" is the same evidentiary standard that
produced A5. This is **unverified** and is recorded as gap 8.

---

## 4. Proposed classification state machine

### 4.1 Four states

Phase 3.3 asked for four states. This is the deterministic policy, written so that each state has
one definition, one owner, and one behaviour per surface.

```
                       ┌──────────────────────────────────────────────┐
                       │ does the pool account exist and decode?      │
                       └───────────────┬──────────────────────────────┘
                                       │
              no ──────────────────────┴────────────────────── yes
               │                                                 │
               ▼                                                 ▼
   ┌───────────────────────┐              ┌──────────────────────────────────┐
   │ invalid-or-unavailable│              │ is (program, layout, selector)   │
   │                       │              │ resolved to a single mechanism?  │
   └───────────────────────┘              └───────────┬──────────────────────┘
                                                      │
                                       no ────────────┴──────────── yes
                                        │                             │
                                        ▼                             ▼
                            ┌───────────────────┐      ┌──────────────────────────┐
                            │     unresolved    │      │ does the repo have a     │
                            │                   │      │ validated model for it?  │
                            └───────────────────┘      └──────────┬───────────────┘
                                                                   │
                                                    no ────────────┴────────── yes
                                                     │                          │
                                                     ▼                          ▼
                                       ┌──────────────────────────┐  ┌────────────────────┐
                                       │  verified-unsupported    │  │ verified-supported │
                                       └──────────────────────────┘  └────────────────────┘
```

| state | definition | how it is decided | committed pools in this state |
|---|---|---|---|
| **`verified-supported`** | program, layout and mechanism selector resolve to exactly one mechanism, **and** the repo has a validated formula for it | deterministic table lookup on all three, then a capability check | 4 pools: `3ucNos4N`, `4sC7TFsm`, `Czfq3xZZ`*, `FjuBy7jj` |
| **`verified-unsupported`** | mechanism resolved to exactly one answer, but the repo has no validated model | same lookup, capability check fails | 2 pools: `13MEx6gj`, `DPAU7wDy` (DLMM) |
| **`unresolved`** | account exists but the mechanism cannot be resolved to one answer from recorded evidence | lookup returns more than one candidate, or the selector is absent | 0 committed pools today; the DAMM v1 pool in exit data would be here without `curve_type` |
| **`invalid-or-unavailable`** | account absent, RPC unreachable after retries, or the bytes do not decode | `getAccountInfo` returns null **after** retries, or decode throws | 0 committed pools |

\* The Orca pool is `verified-supported` **only if** its `tickSpacing` is confirmed not to be
32896. Under this policy that check is mandatory, and it is currently **unverified** (§3.6, gap 8).
A second caveat applies to the two committed `clmm` pools whose mechanism rests on layout identity
rather than vendor documentation — `4sC7TFsm` (PancakeSwap, **inferred**) and `Czfq3xZZ` (Orca,
**inferred** as to mechanism selector). Under a strict reading both are `unresolved` until the
selector is recorded; the table above places them in `verified-supported` on the current evidence
and flags the weakness rather than hiding it.

**Why `verified-unsupported` is a separate state from `unresolved`.** They demand different
product behaviour. `verified-unsupported` means "we know exactly what this is and we cannot model
it" — a stable, honest, permanent answer that can be shown to a user as a fact. `unresolved`
means "we do not know" — which is a data problem that may be fixable and should be surfaced
differently (as a data gap, not as a capability limit). Collapsing them would tell the user
"unsupported" when the truth is "unknown", which is the same class of error as A5.

**Why `invalid-or-unavailable` must not be reachable from a rate limit.** §3.3 measured that an
unpaced RPC sweep produces false negatives. A refusal state entered because the RPC throttled us
is a wrong answer presented with confidence. The state must be entered only after retries with
backoff, and the reason string must distinguish "absent" from "unreachable".

### 4.2 Behaviour per state, per surface

The critical design decision: **the state gates the arithmetic-derived claims, not the whole
screen.** Because §2.1 measured that only IL-derived fields move with the model, a
`verified-unsupported` pool still has correct fee, cost, time-in-range and bounds figures.

| surface | `verified-supported` | `verified-unsupported` | `unresolved` | `invalid-or-unavailable` |
|---|---|---|---|---|
| **Result** — IL, net, vs-HODL, cost threshold | render normally | **do not render a number.** Render `—` with the reason "no validated model for this pool's mechanism (bin-based)". Render the fee/cost/time figures that do not depend on the model, each with a provenance line | refuse the run with the reason; no figures | refuse the run with the reason; no figures |
| **Result** — health band | render | **do not render.** A band computed from an unsupported IL is not a weaker claim, it is an unsupported one (§5.2) | refuse | refuse |
| **Result** — receipt | generate | **do not generate** (a receipt asserts a reproducible computed result) | none | none |
| **Stability** | render grid | **do not render the grid.** Survival depends on net, which depends on IL | refuse with data-gap reason | refuse with availability reason |
| **Rolling** | render distribution | **do not render the distribution** | refuse | refuse |
| **Methodology** | unchanged | must name the state and why | same | same |
| **Receipt verification** | verifies | no receipt exists to verify | — | — |

**Two consequences worth stating plainly, because they are costs:**

1. This is **strictly stronger than Option 1** as Phase 3.3 described it. Option 1 refused the
   *whole* screen for `unknown`. This policy refuses only the unsupported half for
   `verified-unsupported`, which keeps the fee model, cost model and time-in-range visible and
   correct — a materially better demo outcome for the two flagship pools.
2. It is **strictly weaker than Option 6**, which would keep every number on screen. §5 argues
   that Option 6 as specified is not safe.

### 4.3 Why this policy is hash-neutral for every committed pool

*(measured)* The state is derived from data the engine already reads plus evidence outside
`resultHash`. Two implementations are possible:

- **Pure UI derivation** — the UI reads `snapshot.pool.type` (already present, already inside
  `snapshotHash`) plus a static capability table (`cp` → supported, `clmm` → supported, `unknown`
  → not supported) and chooses a render state. **No `resultHash` movement, no `snapshotHash`
  movement, no fixture change.** *(inferred: no engine change is required, and the engine's output
  is untouched)*
- **Engine-level state** — adding a field to `result` would move `resultHash` for every pool
  *(measured in Phase 3.3 §A6-5: adding `result.poolType` moves the hash)*.

The policy is therefore implementable in the hash-neutral form, and **must be implemented that
way** if Stage A is to keep the fixture and every receipt valid.

---

## 5. UI safety design

### 5.1 Testing Option 6 against actual product safety

Phase 3.3 Option 6 is: "Render the pool type, the venue, the resolved model and *why*; render
`engineVersion`; add a classification entry to the methodology limitations list; fix the false
docstring." It is described as "the only option in this list with no compatibility cost" and
recommended as step 1.

The compatibility claim is **correct**. *(measured)* Nothing in Option 6 touches a hash.

The safety claim is **not established**, and testing it against the actual UI shows why.

### 5.2 What the user would see under Option 6, measured from the real screens

For MU/USDC at the committed default width, with Option 6 applied, the result page would show:

| element | value | source of value | is it supported? |
|---|---|---|---|
| verdict band | **`safe`** | `health.band` | **no** — computed from an unsupported IL |
| IL figure | −$57.24 | `summary.ilUsd`, CP model | **no** — constant-product curve on a bin-based pool |
| Net | **+$707.51** | `summary.netUsd` | **no** — IL-derived |
| vs HODL | +$1,672.81 | `summary.netVsHodlUsd` | **no** — IL-derived |
| Cost threshold | 5 days of 90 | `summary.breakEvenDay` | **no** — IL-derived (forced-CLMM gives 56 days) |
| Fee | $1,067 band | `summary.fee` | **yes** — model-independent *(measured)* |
| Time in range | 49.9% | `summary.timeInRange` | **yes** — model-independent *(measured)* |
| IL assumption line | `CP model · entry $952.40 · may understate IL` **+ new** `curve inferred from venue name; venue serves more than one mechanism` | `core/format/assumptions.ts` | the *caveat* is supported; the *figures beside it* are not |

**The problem is not the missing caveat. The problem is that four of the seven card figures are
unsupported while the verdict above them reads `safe`.** The card renders seven figures
*(measured: `resultFigures` in `app/src/pages/result/result-figures.ts:78`)*: fee, IL, net,
vs-HODL, time in range, cost threshold and exits. Measured against the model switch, **IL, net,
vs-HODL and cost threshold all move; fee, time in range and exits do not** (§2.1). The band and
the score are then computed *from* the IL, so the verdict is unsupported too. Only three of the
seven figures — and none of the verdict — survive as supportable.

Phase 3.3 itself measured that the health band is insensitive to the model (§6.1), so a `safe`
band is *guaranteed* not to reflect the model problem. Rendering the reason next to a `safe` badge
does not make the badge honest.

Phase 3.3 anticipated this and proposed that "the measured facts (band unchanged across an $805
sign flip) should appear in the methodology limitations list." *(Phase 3.3 §8, line 638–641)*
Putting a caveat on the methodology page while the result page shows `safe` is the weakest
possible version of disclosure: the reader who needs it most is the one who never leaves the
result page.

### 5.3 The three render states the UI must distinguish

The UI cannot express three distinct claims today. It has exactly two: **a result** and **a
`Blocked` message**. *(measured: `Blocked` exists in `ResultScreen.tsx:129`,
`StabilityPage.tsx:129`, `RollingEntryPage.tsx:82`; there is no partial-result state anywhere)*

| state | what the screen must say | what it must not show | renderable today? |
|---|---|---|---|
| **supported simulation** | the figures, the band, the receipt, provenance naming `clmm` and the pool type | — | **yes** — this is today's path |
| **unsupported-model research output** | the model-independent figures (fee, cost, time-in-range, bounds), each labelled; the IL-derived figures as `—` with a reason; **no band**; **no receipt** | IL, net, vs-HODL, cost threshold, band, Stability grid, Rolling distribution | **no** — requires a new partial state; `Blocked` is all-or-nothing |
| **refused simulation** | the reason and where to go next | any figure | **yes** — `Blocked` |

**Can the current UI render these without changing the simulation arithmetic?** *(inferred, from
measured code structure)* **Yes for the arithmetic, no for the layout.**

- The arithmetic does not need to change: `simulate` already produces every field; the render
  layer chooses which to display. Hiding `ilUsd` does not require `simulate` to stop computing it.
- The layout does need to change: `ResultCard` renders seven figures through `resultFigures`
  *(measured: `app/src/pages/result/result-figures.ts:78`)*, and `ResultFigures` has no concept of
  "this figure is withheld". A withheld figure must be a **third value kind** beside `text` and
  `band` — `{ kind: "withheld", reason }` — which is a type change in the render layer, not the
  engine. That is why Stage A is "hash-neutral" but **not** "copy-only": it is a real UI change,
  and Phase 3.3's description of Option 6 as "copy and one new render path" understates it.

**A disclaimer alone does not make an unsupported result safe.** This document does not claim it
does. The specific reason: Phase 3.3 measured that the verdict band and the score are *insensitive*
to the model switch, so the one element a reader is most likely to act on (`safe`) carries **zero**
information about the defect. A caveat that says "may understate IL" while the verdict says `safe`
is a caveat the reader is invited to ignore.

### 5.4 Minimum UI behaviour required

Stated as requirements, not implementation:

1. **The render state is derived, not asserted.** It must come from the classification state
   machine (§4), not from a per-pool flag a human typed. A hand-typed "unsupported" badge is a
   second source of truth that can drift from the first.
2. **An unsupported IL is withheld, not annotated.** A number the product cannot support must
   render as `—` with a reason, which is the product's existing rule for missing data
   *(documented in `core/types/pool-meta.ts:31-38`)*. Showing the number with a caveat makes the
   number the primary content and the caveat the footnote.
3. **No health band on an unsupported model.** The band is a verdict; a verdict on an unsupported
   calculation is a claim the product cannot make. This is the single highest-value change in the
   whole design, because the band is what a reader acts on.
4. **No receipt on an unsupported model.** A receipt asserts "the engine reproduces this result
   from this snapshot" — a claim about reproducibility, which is true, but readers take it as a
   claim about correctness. `scripts/verify.mjs` prints `MATCH` and nothing about whether the
   model was appropriate *(measured: the verifier has no model concept at all)*.
5. **Provenance is rendered on every supported result too**, naming pool type and engine version,
   so the disclosure is not a special case that appears only on suspect pools. A warning that
   appears only sometimes trains the reader to treat its absence as approval.
6. **`engineVersion` is rendered wherever a receipt is rendered.** *(measured: `engineVersion`
   appears in `app/src` only as an input at `useRunSimulation.ts:117` and `check-hash.ts:90,129`;
   it is never displayed.)*

### 5.5 What Option 6 alone would leave in place

| defect | does Option 6 fix it? |
|---|---|
| IL, net, vs-HODL, cost threshold unsupported on 2 committed pools | **no** — renders them, with a caveat |
| `safe` band on an unsupported model | **no** — renders it, with a caveat |
| Stability recommends 99% on a model-sensitive grid | **no** — no Stability change proposed |
| Rolling reports 32.1% win rate under a forced model | **no** — no Rolling change proposed |
| Receipt verifies as `MATCH` with no model provenance | **partially** — adds receipt fields, but they are unverified (§6) |
| Reader cannot tell a fallback from a classification | **yes** — this is the real win |

Option 6 is a genuine improvement to *transparency* and a **non-improvement** to *safety*. That
distinction is what §8's decision matrix turns on.

---

## 6. Receipt and verifier audit

### 6.1 What the verifier actually does

*(measured: read of `scripts/verify.mjs`, plus live experiments)*

| question | answer | evidence |
|---|---|---|
| Are required fields checked? | **yes, by name** — `resultId`, `engineVersion`, `snapshotHash`, `pool`, `date`, `params`, `resultHash`, `createdAt` | `describeReceiptProblems()`, `verify.mjs:267` |
| Are extra fields rejected? | **no.** There is no `Object.keys` check, no `additionalProperties`, no strict-mode flag anywhere in the file | repo-wide search for `Object.keys\|unknown field\|extra\|strict\|additionalProperties` in `verify.mjs` returns **nothing** |
| Is `pool` validated against the snapshot? | **no.** It is used as a *path segment* to find the file; the file's own `pool.address` is never compared to it | `readSnapshotFile()` `:174-175` |
| Is `date` validated against the snapshot? | **no.** Same — used as a path segment only | `:175` |
| What *is* validated? | `snapshotHash` recomputed from the file actually loaded, and `resultHash` recomputed from `snapshot.pool` + `receipt.params` + `engineVersion` | `recompute()` `:213-233` |

### 6.2 Measured: metadata outside the hash is tamper-undetectable

Three experiments against `tests/fixtures/receipt-sample.json`:

| experiment | receipt change | verifier result |
|---|---|---|
| baseline | none | **MATCH** |
| add `poolType: "cp"`, `dex: "meteora"`, `programId: "LBUZ…"` | three fields added, **`poolType` is a lie** (pool is `clmm`) | **MATCH** — extras ignored entirely |
| repoint `pool` to a different committed pool with the same date (`Czfq3xZZ…`, Orca) | locator changed | **MISMATCH** — caught, because the snapshot hash changes |

**Conclusions (measured):**
1. An extra receipt field is **asserted, not proven**. It can be altered to any value with no
   detection. This directly answers the brief's question "can the metadata be altered without
   detection?" — **yes**.
2. The `pool` locator *is* indirectly protected, but only because repointing it changes which
   snapshot is read and therefore the recomputed hash. That is a side effect, not a validation.
3. There is **no** mechanism by which a verifier independently validates classification metadata.

### 6.3 The asymmetry that makes a safe design possible

`snapshot.pool.type` and `snapshot.pool.dex` are **inside `snapshotHash`**. *(measured:
`snapshotHashPayload` hashes the whole snapshot minus `canonicalHash`; changing `type` alone
moves the hash `edb4524b…` → `4be7b60c…`)*

Therefore:

| proposed receipt field | is it snapshot-backed? | can a verifier cross-check it? | verdict |
|---|---|---|---|
| `poolType` (mirrors `snapshot.pool.type`) | **yes** | **yes** — compare to the snapshot the verifier already loaded | **safe to add** |
| `dex` (mirrors `snapshot.pool.dex`) | **yes** | **yes** | **safe to add** |
| `programId` | **no** — `snapshot.pool` has no such field *(measured keys: `address, name, dex, type, reserveInUsd, poolCreatedAt, feeTier`)* | **no** | **unverified assertion** |
| `mechanism` / `modelSupport` | **no** | **no** | **unverified assertion** |

**Proposed safe receipt design (not implemented):**

1. Add **only** fields that duplicate data already committed inside `snapshotHash` — `poolType`
   and `dex`. They cost nothing and are checkable.
2. Add a verifier rule: *if `receipt.poolType` is present and differs from `snapshot.pool.type`,
   report a finding naming the mismatch.* This converts an assertion into a check.
3. **Do not** add `programId` or `mechanism` to the receipt until the snapshot records them. A
   field the verifier cannot check is worse than no field, because it looks like provenance and
   is not. If `programId` is ever wanted, it must go **into the snapshot** (moving
   `snapshotHash`, requiring a re-record — Phase 3.3 measured that cost correctly).
4. `resultHash` is unchanged by all of the above. *(measured: adding top-level receipt fields
   does not enter the hash payload `{engineVersion, snapshotHash, params, result}`)*

### 6.4 Is metadata outside the hash sufficient for judge-grade provenance?

**No** *(inferred from 6.2)*. A judge who wants to audit the classification needs the metadata to
be either (a) inside a hash they can recompute, or (b) cross-checkable against data inside such a
hash. Option (b) is available for `poolType`/`dex` and not for `programId`.

The strongest available provenance is therefore the existing one: `result.model.reason` is inside
`resultHash`, and it is the **only** classification evidence a verifier can currently recompute.
*(measured, Phase 3.3 A6-1; re-confirmed: `receipt JSON contains "meteora"? false`, `contains
"unknown"? false`)*

**This is the argument against A6a (delete `reason`).** Deleting it removes the only
classification provenance inside the hash and replaces it with nothing. Phase 3.3 reached the
same conclusion; this audit agrees and adds the receipt-side reason: `reason` is the only field a
verifier can check that says *why* a model was chosen.

---

## 7. Test and guard plan

### 7.1 Critique of the five Phase 3.3 tests

Phase 3.3 §9 proposed five tests. Two are sound, two need rework, one is actively brittle.

| # | Phase 3.3 test | verdict | reason |
|---|---|---|---|
| 1 | "For every file in `data/snapshots/**`, assert `inferPoolType(dex, config)` is not `unknown`, or assert it against an allowlist with a reason" | **keep, with the allowlist mandatory** | The brief explicitly warns against assuming every committed pool is always classified. The allowlist must be the primary mechanism, not the fallback. §7.2 |
| 2 | "`meteora`-id regression test — assert the id spans DLMM and DAMM v1 programs" | **keep, restate** | The *intent* is right, but a unit test cannot assert an on-chain fact without either network access or a recorded fixture. Must be split into a fixture-backed test (deterministic) and a documented live check (not in CI). §7.3 |
| 3 | "Provenance-render test — assert the result page states the pool type and the fallback reason for an `unknown` pool" | **keep** | Deterministic; the two committed pools are real fixtures. |
| 4 | "Band-insensitivity test — assert the band is identical across the CP/CLMM switch on MU/USDC" | **keep, rename** | Sound as a measurement pin, but the name must not imply insensitivity is acceptable. Rename to `health-band-is-model-insensitive` and assert the *fact*, with a comment that it is a defect being pinned, not a property being endorsed. |
| 5 | "Version-render test — assert `engineVersion` reaches the DOM" | **keep** | Deterministic. |

**The brittle test the brief warns about is #1 as written.** "Assert every committed pool is
classified" would fail the moment a `meteora` pool is added, and the failure would be
indistinguishable from a real regression. The fix is an allowlist with reasons, checked in both
directions: every committed pool must be in the allowlist, and every allowlist entry must
correspond to a committed pool (so the list cannot rot).

### 7.2 Proposed test plan

**Deterministic fixtures** (no network; run in `vitest`):

| # | test | asserts | why it matters |
|---|---|---|---|
| T1 | `committed-pool-classification.test.ts` | every committed snapshot's `pool.address` appears in an allowlist; each entry names its expected state (`verified-supported` / `verified-unsupported`) and a one-line reason; the allowlist contains no entry absent from `data/snapshots/**` | catches an unclassified pool *and* a stale allowlist entry |
| T2 | same file | the two DLMM pools are listed as `verified-unsupported` **with the reason "bin-based mechanism; no validated model"** | makes A5's *correct classification* a pinned fact |
| T3 | `model-support-capability.test.ts` | the capability table maps `cp → supported`, `clmm → supported`, `unknown → unsupported`, and the mapping is total (every `PoolType` has an entry) | a new `PoolType` cannot silently default to supported |
| T4 | `damm-v1-vs-dlmm.test.ts` | a fixture recording the measured layout signatures distinguishes `LBUZ…|904|210b3162b565b10d` from `Eo7WjKq…|1387|f19a6d0411b16dbc`; and asserts that `f19a6d0411b16dbc` alone does **not** distinguish DAMM v1 from DAMM v2 / pumpswap | pins the §3.4(b) finding so a future `programId → mechanism` table cannot be added without confronting it |
| T5 | `unknown-model-refusal.test.ts` | a `verified-unsupported` snapshot produces a render state with **no** band, **no** receipt, and `—` for IL/net/vs-HODL; and a `verified-supported` snapshot is unaffected | the core safety claim |
| T6 | `no-unsupported-receipt.test.ts` | `buildReceipt` is never called for a `verified-unsupported` state — asserted at the use-case boundary (`runSimulation`) | a receipt is the strongest correctness claim the product makes |
| T7 | `provenance-render.test.tsx` | the result page states the pool type, the venue, and the model reason for a committed `unknown` pool | Phase 3.3 test 3 |
| T8 | `engine-version-render.test.tsx` | `engineVersion` reaches the DOM | Phase 3.3 test 5 |
| T9 | `stability-rolling-unsupported.test.ts` | Stability and Rolling render a refusal (not a grid/distribution) for a `verified-unsupported` pool | the two screens with the largest measured swing |
| T10 | `receipt-cross-check.test.ts` | a receipt whose `poolType` disagrees with `snapshot.pool.type` produces a **finding**; an honest one produces none | turns §6.3 into an enforced check |
| T11 | `receipt-extras-ignored.test.ts` | a receipt with unknown extra fields still verifies (pinning the *current* tolerance so a later strict-mode change is deliberate) | documents existing behaviour rather than assuming it |
| T12 | `health-band-is-model-insensitive.test.ts` | band identical across CP/forced-CLMM on MU/USDC at ±5/10/20%, with a comment that this is a defect being pinned | Phase 3.3 test 4, renamed |

**Live-RPC validation** (cannot run in CI; must be a documented, manually-run check):

| # | check | why it cannot be a unit test |
|---|---|---|
| L1 | resolve the owner program of each committed pool via `getAccountInfo` and compare to the recorded expectation | requires network; the project has no RPC in the test path, and `core-no-io-globals` forbids I/O in `core/` |
| L2 | confirm the Orca pool's `tickSpacing ≠ 32896` (i.e. it is a CLMM pool, not a Splash Pool) | requires decoding account bytes; **currently unverified** (gap 8) |
| L3 | confirm the `meteora`-id population is 26 DLMM + 1 DAMM v1 | already measured once (`p34-meteora-population.mjs`); must be re-run if data changes |

**Guard proposal (for `scripts/check-guards.mjs`, not implemented):**

| guard | claim it protects |
|---|---|
| `no-unsupported-model-in-receipt` | no code path builds a receipt from a `verified-unsupported` state |
| `no-classification-by-program-id-alone` | no source file maps a program id to a mechanism without a second selector (enforces §3.5) |

Both are ESLint-expressible as import/identifier restrictions, so they fit the existing guard
mechanism. **The second is the one that would have caught the flaw in Phase 3.3 Option 2 before it
was written.**

---

## 8. Option comparison

### 8.1 Decision matrix

Scored against the six criteria the brief names. "Effort" is engineering effort; "evidence
requirement" is what must be established *before* the option can be called correct.

| criterion | **Option 1** — refuse unsupported | **Option 5** — research-only output | **Option 6** — provenance rendering | **Option 2 + 4** — program/account classification + DLMM model |
|---|---|---|---|---|
| **Economic integrity** | **high** — no unsupported IL is shown. Discards correct fee/cost/time figures too | **medium** — number still shown, but framed as unverified; §2.1 shows the fee/cost half is genuinely correct | **low** — every unsupported figure keeps its current prominence; band still says `safe` | **high if achieved** — the only option that could produce a supported figure. **Zero until validated** |
| **User safety** | **high** — nothing misleading is rendered | **medium** — depends entirely on whether "research" framing suppresses action. §5.2 measures that the band does not | **low** — measured: band and score are model-insensitive, so the one actionable element carries no signal | **high if achieved**; **negative if the model is wrong and presented as validated** |
| **Implementation effort** | **low** — a refusal branch and an existing `Blocked` render | **medium** — needs an "unverified run" concept the type system lacks | **low–medium** — Phase 3.3 called it "copy and one render path"; §5.3 measures that a withheld-figure value kind is needed | **very high** — bin-level formula + bin-level data source + re-record + version bump; a research project |
| **Demo impact** | **negative** — the two flagship pools become unusable | **neutral** — pools stay visible, numbers are framed as research | **positive** — transparency improves, nothing is removed | **positive if it lands**; **unbounded if it does not** |
| **Receipt compatibility** | **intact** — no receipt for refused pools; existing receipts unaffected | **intact** — no receipt for research runs | **intact** — hash-neutral *(measured)* | **broken** — new `snapshotHash` (if `programId` recorded), new `resultHash`, `engineVersion` bump; every stored receipt invalid *(measured)* |
| **Evidence requirement** | **none new** — the four-state policy is decidable from data already present | **low** — needs a definition of "research output" | **none new** | **high and currently unmet** — needs (i) a validated bin-crossing IL formula, (ii) a reachable bin-level data source, (iii) a way to prove the model against a real position. Gaps 1, 2, 4 |

### 8.2 Reading the matrix

Three things stand out.

**Option 6 is the cheapest and the least safe.** It is the only option that costs nothing and
changes no number, and it is the only option that leaves an unsupported `safe` verdict on screen.
Its genuine value — making a fallback distinguishable from a classification — is real but is
*also* delivered by every other option. It should not be the destination; it should be a
component.

**Option 1 and Option 5 are the same trade at different points.** Option 1 deletes the
unsupported claim; Option 5 keeps it and labels it. §5.2 is the evidence that labelling is not
enough *for the band specifically*, which means Option 5 must adopt the "no band on an unsupported
model" rule to be safe — at which point it is very close to Option 1 with the fee/cost figures
retained.

**Option 2+4 is the only option that can make the number correct, and it is not schedulable.** It
requires evidence that does not exist in this environment (gaps 1, 2, 4). Presenting it as the
"recommended direction" — as Phase 3.3 does — risks it being read as an implementation plan.

### 8.3 Recommended staged policy (pending review)

**Stage A — "supported / unsupported / refused", hash-neutral.** *(hypothetical; recommended)*

Implement the four-state machine (§4) as a **pure UI derivation** from `snapshot.pool.type` plus a
capability table. For `verified-unsupported`: withhold the IL-derived figures and the band, keep
the model-independent figures, render no receipt, and render provenance (pool type, venue, reason,
`engineVersion`) on every result including supported ones.

- `resultHash`: **unchanged for every committed pool** *(measured: no engine change)*
- `snapshotHash`: unchanged
- fixture: unchanged *(measured: the fixture pool is `clmm` → `verified-supported`)*
- receipts: all existing receipts still verify
- demo: the two flagship pools keep their fee, cost and time-in-range figures; they lose the IL
  half and the verdict. **This is a real cost and should be accepted deliberately, not assumed
  away.**

This is the only stage that is simultaneously hash-neutral, receipt-compatible, and removes the
unsupported claim. It is the recommendation.

**Stage B — receipt cross-check fields, still hash-neutral.** *(hypothetical)*

Add `poolType` and `dex` to the receipt **only** (both snapshot-backed, §6.3) and add the
verifier mismatch rule. Do **not** add `programId` or `mechanism` until they are inside the
snapshot. `resultHash` unchanged.

**Stage C — the DLMM question, gated on evidence.** *(hypothetical)*

Only after gaps 1, 2 and 4 close: a validated bin-crossing formula, a reachable bin-level data
source, and a validation against a real position's P&L. Then, and only then, Option 2+4 becomes
an engineering plan rather than a research wish. Sequence, per Phase 3.3 §9 and re-measured here:
bump `engineVersion` → re-record snapshots (if `programId`/mechanism is added) → regenerate the
fixture → regenerate the baseline → update every `resultHash` literal, in one commit.

**Rejected outright:** Option 3 (add `meteora` to `clmm`). Measured to be wrong for the DAMM v1
pool in committed exit data, and the id spans 26 DLMM + 1 DAMM v1 addresses.

**Not recommended as a destination:** Option 6 alone, for the reasons in §5.

---

## 9. Explicit unresolved evidence gaps

Each gap is stated as: what is missing, why it matters, and what would close it.

**Gap 1 — no validated DLMM IL formula. *(unverified)***
Missing: bin-crossing IL mathematics for `lb_clmm`, checked against a real position. Matters
because it is the difference between "the product is unsupported" and "the product is wrong by
$X", and this audit can only claim the former. Closes by: reading Meteora's published DLMM
formulas, deriving the bin-crossing IL, and validating against a known position's realised P&L.
Until then the forced-CLMM figures remain a **sensitivity proxy, not a DLMM result**.

**Gap 2 — bin-level data availability. *(unverified)***
Missing: whether any reachable API exposes bin step, active bin and per-bin liquidity for these
pools. Every `dlmm-api.meteora.ag` path returned 404 from this environment including a control
path, so this is an environment limit, not evidence of absence. Closes by: reaching that API from
an environment where it responds and inspecting a pool response for bin fields.

**Gap 3 — the `meteora` population is measured on committed data only. *(measured, sample-limited)***
27 addresses enumerated from `data/`. Missing: the full population of Coingecko `meteora` pools.
The finding that the id spans ≥2 programs is proven; the *proportion* (26:1) is sample-limited.
Closes by: paging the Coingecko pools listing for `dex=meteora` and resolving each owner program.

**Gap 4 — which model is closer to the truth for these two pools. *(unverified)***
Missing: an independent IL calculation for a real DLMM position on these exact windows. Matters
because it determines whether the sensitivity measured in §2.1 overstates or understates the
problem. Closes by gaps 1 + 2. **This is the single most important open question.**

**Gap 5 — no receipt-level audit trail for classification. *(measured)***
Missing: any field a verifier can *check* to see which classification was used. `poolType`/`dex`
can be made checkable (§6.3); `programId`/`mechanism` cannot without a snapshot change. Closes by
Stage B.

**Gap 6 — `engineVersion` semantics. *(unverified)***
Missing: whether `1.0.0` means "the engine arithmetic" or "the whole pipeline including
classification". Matters because a classification change that does not alter arithmetic would, on
the narrow reading, not require a version bump — and every bump breaks every receipt *(measured)*.
Closes by a versioning policy statement, which this audit has no authority to set.

**Gap 7 — which `meteora*` ids the API actually emits. *(unverified)***
`meteora-dlmm-pro`, `meteora-damm-v2`, `meteora-dbc` all appear in committed data or config, and
plain `meteora` also appears. Whether the API distinguishes them reliably is not established.
Closes by inspecting a live pools listing.

**Gap 8 — the committed Orca pool may be a Splash Pool. *(unverified; new in this audit)***
`Czfq3xZZ…` is recorded as `type: "clmm"`. Orca documents a Splash Pool at tick spacing 32896 in
the **same** program, with the **same** account layout (`space = 653`, discriminator
`3f95d10ce1806309`). The snapshot records no `tickSpacing`, so it cannot rule this out. It is
probably a CLMM pool (SOL/USDC, not a launch pair), but "probably" is the evidentiary standard
that produced A5. Closes by decoding the pool's `tickSpacing` and recording it.

**Gap 9 — `byreal` mechanism is unknown. *(unverified; new in this audit)***
`REALQqNE…` appears in committed data with the Raydium `PoolState` discriminator and space 1544.
No vendor documentation was reached. Not currently used for classification, but it is a
counter-example to any claim that layout identity implies mechanism.

---

## 10. Questions requiring product-owner approval

**Nothing in this document is approved.** Each question needs an explicit decision; several have
a recommended answer, and the recommendation is not a decision.

**Q1 — Is the product allowed to show a `safe` health band when the IL behind it is unsupported?**
This is the question the whole audit reduces to. §5.2 measures that the band is insensitive to
the model switch, so it carries no signal about the defect. Recommended: **no** — withhold the
band in the `verified-unsupported` state. If the answer is yes, Stage A loses most of its value
and Option 6 becomes the honest ceiling.

**Q2 — Is losing the IL half of the two flagship pools acceptable for the demo?**
Stage A keeps fee, cost, time-in-range and bounds; it removes IL, net, vs-HODL, cost threshold
and the verdict. Recommended: **yes, and it should be described that way in the pitch** — "we
decline to model a mechanism we have not validated" is a stronger claim than a caveated number.

**Q3 — Which state machine granularity?** Four states as proposed (§4), or three (collapse
`unresolved` into `verified-unsupported`)? Recommended: **four**, because "we know it is
unsupported" and "we do not know" are different claims and collapsing them repeats A5's error at
one level up.

**Q4 — Stage A as pure UI derivation, or engine-level state?** Recommended: **UI derivation**,
because it is the only form that leaves `resultHash` and every receipt intact *(measured)*.

**Q5 — May the receipt carry `poolType` and `dex` (snapshot-backed, checkable)?** Recommended:
**yes**, with the verifier mismatch rule. This is the cheapest real provenance improvement
available.

**Q6 — May the receipt carry `programId` / `mechanism` (not snapshot-backed, uncheckable)?**
Recommended: **no, not yet.** §6.2 measures that such a field can be altered to any value with no
detection. It would look like provenance without being provenance.

**Q7 — A6a: delete `reason`, keep it, or render it?** Recommended: **keep and render.**
`reason` is the only classification provenance inside `resultHash` *(measured)*; deleting it
moves the hash and removes the only evidence a verifier can recompute. This reverses Phase 3.3's
original A6a proposal, which Phase 3.3 itself also recommended reversing.

**Q8 — A6b: rename `isConservative` → `mayUnderstateIl`?** Recommended: **defer.** Measured to
move `resultHash` (`f593a614…`) and break every receipt, to fix a name nobody renders.

**Q9 — When may `engineVersion` move?** It is not hash-neutral *(measured: bumping alone moves the
hash to `faa4c1a2…`)*. Recommended: **one coordinated bump** at the end of Stage C, with a written
statement of what the version means (gap 6).

**Q10 — Is Stage C (a validated DLMM model) in scope for this project at all?** It requires
evidence gaps 1, 2 and 4 to close first, none of which is closed. Recommended: **treat it as
out of scope until the evidence exists**, and say so in the methodology rather than in a backlog.

---

## 11. Verification performed (read-only)

| check | result |
|---|---|
| HEAD | `78600d8967594238add50a3a92d3796c5d6064ac` — **unchanged** |
| working tree | **one new file only**: `docs/decision-package-phase3-4-a5-a6-decision-validation.md`. The 33 modified tracked files and 19 pre-existing untracked entries are untouched; untracked is now 20, i.e. those 19 plus this document. Every tracked modification predates this session (latest mtime `2026-12-05 21:37`; this session began `2026-12-06 00:00`). |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH** (`snapshotHash` `cf751e6a…`, `resultHash` `c7ade67e…bbd5b2` both match) |
| economic fixture vs committed baseline | **BYTE-IDENTICAL** — `netUsd` `450.5353117152619`, `ilUsd` `-162.75120731970839`, `health` `75.4020290863995` / `safe` |
| full test suite | **3,089 tests / 211 files — pass** (`node node_modules/vitest/vitest.mjs run`) |
| `tsc --noEmit` | clean |
| `eslint` | clean |
| `check:arch` | **219 files / 521 files / 121 source files (104 tested, 17 exempt) — pass** |
| `check:guards` | **13 guards held, 5 controls clean** |

**No source, configuration, snapshot, fixture, receipt, baseline or formula was modified.**
All probes were read-only scripts executed **outside** the repository
(`D:\Hackathon Project\p34-*.mjs`), consistent with the project rule that fixtures must be real
recorded responses and that audit tooling must not enter the working tree.

### 11.1 Engineering result vs data-quality result

Reported separately, as required.

**Engineering: clean.** No application code changed, so no engineering regression is possible.
The test suite, type check, lint, architecture check and guard check all pass.

**Data quality (G1–G5): unchanged by this audit, and not all passing.**

| gate | status |
|---|---|
| G1 | PASS |
| G2 | **FAIL** |
| G3 | **FAIL** |
| G4 | PASS |
| G5 | PASS |

G2 and G3 remain **FAILED**. This audit neither fixes nor worsens them, and `gate-facts.ts` was
deliberately not touched — updating the published gate facts is a separate documentation task,
deferred by the product owner. The live measurements continue to diverge from the published
values (live: G2 `0 of 10`, G3 best depth `220`; published: 0/12, 625, 183); that divergence is
**out of scope here and remains open**.

---

## 12. Summary of what changed from Phase 3.3

| Phase 3.3 position | Phase 3.4 position | basis |
|---|---|---|
| Forced-CLMM deltas described as "the error" / "wrong by $805" across the document | **sensitivity to the selected model**; no DLMM answer exists | §2.2 (12 passages) |
| Option 2 (`programId → mechanism`) "recommended direction" | **structurally incomplete** — one program serves many mechanisms, and one discriminator spans five programs | §3.4 |
| `meteora` id spans 29 addresses, 26:1 | **27 addresses, 26:1** | §3.3 |
| Receipt metadata "hash-neutral, receipt-compatible" (implying safe) | **hash-neutral but tamper-undetectable**; only snapshot-backed fields are checkable | §6.2–6.3 |
| Option 6 "the only option with no compatibility cost" → recommended first | **correct on cost, unsound on safety**; recommended as a *component*, not a destination | §5 |
| Option 1 refuses the whole screen | **four-state policy** refuses only the unsupported half, keeping correct fee/cost/time figures | §4.2 |
| A6a: delete `reason` | **keep and render** — it is the only provenance inside `resultHash` | §6.4 |
| 5 proposed tests | **12 deterministic + 3 live-RPC + 2 guards**, with a mandatory allowlist | §7 |
| Not identified | **Orca pool may be a Splash Pool** (gap 8); **`byreal` mechanism unknown** (gap 9); **only 6 of 19 output fields move with the model** (§2.1) | §2.1, §9 |

**Nothing in this document is approved. Every recommendation above is pending explicit review.**
