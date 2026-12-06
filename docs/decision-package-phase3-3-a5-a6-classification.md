# Decision package — Phase 3.3: A5 / A6 pool classification and integrity

**Status: PENDING REVIEW. Nothing in this document is approved.**
**Scope: read-only audit.** No implementation, no formula change, no config change, no
fixture or receipt change, no engine-version change, no `resultHash` change, no Stability or
Rolling modification, no commit. A24a is closed and is not reopened here.

**Authored:** this session. **HEAD at audit time:** `78600d8` (unchanged).
**Working tree at audit time:** 33 modified + 18 untracked files, all pre-existing Phase 1 /
A24a work; the only files this audit adds are `docs/` documents.

---

## 1. Executive findings

Six findings, in descending order of consequence. Each is labelled by what kind of thing it is.

### F1 — The two affected pools are Meteora **DLMM**, not an unknown curve. **Correctness defect (in classification, not in the model).**

This is the central result of the audit, and it is **measured**, not inferred.

Every Solana pool account is owned by exactly one on-chain program, and that program *is* the
pool mechanism. I read the owning program of all six committed pools from
`api.mainnet-beta.solana.com` via `getAccountInfo`:

| pool | recorded `dex` | recorded `type` | owning program | program is |
|---|---|---|---|---|
| `13MEx6gj…` MU/USDC | `meteora` | **`unknown`** | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | Meteora **DLMM** (`lb_clmm`) |
| `DPAU7wDy…` SKHY/USDC | `meteora` | **`unknown`** | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | Meteora **DLMM** (`lb_clmm`) |
| `3ucNos4N…` SOL/USDC | `raydium-clmm` | `clmm` | `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` | Raydium CLMM |
| `FjuBy7jj…` SPCX/USDC | `raydium-clmm` | `clmm` | `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` | Raydium CLMM |
| `4sC7TFsm…` USDT/USDC | `pancakeswap-v3-solana` | `clmm` | `HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq` | PancakeSwap v3 (CLMM) |
| `Czfq3xZZ…` SOL/USDC | `orca` | `clmm` | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` | Orca Whirlpool |

Each program ID was confirmed against the venue's own published documentation, not from
memory: Meteora DLMM docs state `lb_clmm` is `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` on
mainnet and devnet; Raydium's program-address reference lists `CAMMCzo5…` as CLMM; Orca's
`llms.txt` lists `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` as the Whirlpools program;
PancakeSwap's Solana program is `HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq` (indexed as
`amm_v3`, the concentrated-liquidity AMM, *not* the constant-product pools PancakeSwap runs on
BNB Chain).

So both affected pools run a **concentrated / bin-based** mechanism. The current fallback
models them with the constant-product curve.

### F2 — The DEX id is **not** a safe classification key. The shipped test's premise is measurably wrong. **Correctness defect (in the test's stated rationale).**

`tests/unit/config/parse-pool-types.test.ts:63` asserts:

> "does not classify the ambiguous meteora id, whose model the id does not state"
> — the comment says `meteora` "could be the DLMM or the legacy AMM."

That premise is half right and half wrong, and the wrong half is the one that matters.

I swept **every** pool address carrying a `meteora*` DEX id anywhere in committed repo data
(29 distinct addresses across `data/snapshots` and `data/exit`) and resolved each to its owning
program:

| DEX id | distinct programs | pools |
|---|---|---|
| `meteora` | **2** | 26 × `LBUZ…` (DLMM), 1 × `Eo7WjKq…` (DAMM v1) |
| `meteora-damm-v2` | 1 | 1 × `cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG` |
| `meteora-dbc` | 1 | 1 × `dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN` |

The single id `meteora` spans **two different mechanisms**: DLMM (`LBUZ…`) and the legacy
Dynamic AMM / DAMM v1 (`Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB`, per Meteora's DAMM v1
docs). The one non-DLMM case is `HcjZvfeSNJbNkfLD4eEcRBr96AD3w1GpmMppaeRZf7ur` (mSOL/SOL).

**The consequence is decisive and cuts both ways:**

- The current `unknown` classification is **wrong for the two committed pools** — they are
  DLMM, and `meteora` is 26/27 DLMM in this sample.
- But adding `meteora` to the `clmm` list would be **wrong for at least one real pool in
  committed data**, because that id also covers DAMM v1.
- Therefore the prior package's framing ("`meteora` could be DLMM or legacy AMM, so leave it
  out") was **right to refuse the config edit**, and the shipped test is **right in outcome
  but wrong in its stated reason** — the id is ambiguous, but the ambiguity is *within
  Meteora's own program set*, and it is resolvable from the chain.

**DEX-id-keyed classification cannot be made correct by editing the lists.** This is the
single most important structural finding in the audit.

### F3 — The fallback is not merely conservative; on the affected pools it understates loss by roughly an order of magnitude, and it reverses the sign of the result. **Correctness defect (economic).**

Reproduced read-only against the committed engine and snapshots (`D:\Hackathon Project\a5-probe.mjs`),
size \$10,000, `model: "clmm"` requested:

| pool | width | CP IL | CP net | CLMM IL | CLMM net | Δ net | sign flip |
|---|---:|---:|---:|---:|---:|---:|---|
| MU/USDC | ±10% | −\$57.24 | **+\$707.51** | −\$862.75 | **−\$97.99** | **−\$805.51** | **yes** |
| MU/USDC | ±20% | −\$57.24 | +\$1,236.39 | −\$588.07 | +\$705.56 | −\$530.83 | no |
| SKHY/USDC | ±10% | −\$51.74 | **+\$114.22** | −\$806.69 | **−\$640.73** | **−\$754.95** | **yes** |
| SKHY/USDC | ±20% | −\$51.74 | +\$680.33 | −\$531.82 | +\$200.25 | −\$480.08 | no |

Two independent pools, both with a sign reversal at the committed default width. This is not
a rounding difference; the product reports a profitable range where the correct curve reports
a loss.

**Critically — and this is the part that rules out the "it is conservative, so it is safe"
defence — the health band does not move across a \$805 sign flip:**

| width | model | net | health total | band |
|---|---:|---:|---:|---|
| ±5% | CP | −\$96.33 | 54.87 | borderline |
| ±5% | CLMM | −\$1,012.46 | 51.21 | borderline |
| ±10% | CP | **+\$707.51** | 73.74 | **safe** |
| ±10% | CLMM | **−\$97.99** | 70.52 | **safe** |
| ±20% | CP | +\$1,236.39 | 85.99 | safe |
| ±20% | CLMM | +\$705.56 | 83.87 | safe |

The headline verdict (`safe`) is identical in both columns while net profit moves from
+\$707.51 to −\$97.99. A reader cannot detect the model error from the verdict, and the
score's own arithmetic absorbs it. **The score cannot be used as evidence that the model
choice is immaterial.**

### F4 — Stability and Rolling inherit the error, and Rolling's distortion is larger than the result page's. **Correctness defect (economic, downstream).**

Both screens call `simulate` with the snapshot's frozen `pool.type`, so both are affected.
Neither carries any model provenance in its own output types
(`core/engine/rolling/outcomes.ts:30 EntryOutcome` has no `model` field;
`core/types/stability.ts` cells carry survival counts only).

Measured (`D:\Hackathon Project\p33-stability-rolling-probe.mjs`), size \$10,000:

**Stability — `robustWidthPct` (the narrowest width whose worst period clears the 80% target):**

| pool | frozen (unknown→CP) | forced CLMM |
|---|---:|---:|
| MU/USDC | **20%** | **99%** |
| SKHY/USDC | **30%** | **99%** |

At ±10% the MU/USDC worst-period survival falls from **63.7%** to **32.1%** — from "nearly
clears the target" to "less than half". The screen's actual recommendation (the tightest range
that holds up) moves from 20% to 99%, i.e. from "a 20% range is robust" to "nothing narrower
than a full-range position is robust."

**Rolling — 30-day horizon, every supported entry date:**

| pool | metric | frozen (unknown→CP) | forced CLMM |
|---|---|---:|---:|
| MU/USDC | win rate | **75.4%** (101/134) | **32.1%** (43/134) |
| MU/USDC | median net | **+\$146.32** | **−\$225.55** |
| MU/USDC | worst | −\$360.17 | −\$2,400.67 |
| SKHY/USDC | win rate | **59.0%** (69/117) | **30.8%** (36/117) |
| SKHY/USDC | median net | **+\$59.10** | **−\$450.01** |
| SKHY/USDC | worst | −\$359.34 | −\$1,806.83 |

The rolling screen's headline claim — "this range held up on 75% of entry dates" — becomes
"32%" on the same data. The tail moves by 6.7× on MU/USDC. This is a bigger distortion than
the single-window result page, because it compounds across 134 entries.

### F5 — Classification provenance is **absent** from every user-facing surface, and `reason` is the only trace inside `resultHash`. **Presentation defect (severe) + Deferred architectural decision.**

- The result page renders `CP model · entry \$952.40 · may understate IL`. It never says the
  pool's curve was **unknown**, and never says the venue was `meteora`. "CP model" reads as a
  statement about the pool, not about a fallback.
- The receipt JSON contains **no** pool type and **no** DEX: `receipt keys = [resultId,
  engineVersion, snapshotHash, pool, date, params, resultHash, createdAt]`; `pool` is the
  address string only. Verified: `receipt JSON contains "meteora"? false`, `contains
  "unknown"? false`.
- Inside the hashed `result`, `model.reason` is the **only** string that records the
  classification decision. `result.model` for the affected pools is exactly
  `{model: "cp", isConservative: true, reason: "Pool type unknown; constant-product model used as a conservative estimate."}`.
- **No consumer reads `model.reason`.** Repo-wide search finds exactly one reader:
  `tests/unit/engine/il/select-model.test.ts:85`. The docstring at
  `core/engine/il/select-model.ts:37-38` claims it "is surfaced in the methodology page and the
  logs" — that claim is **false**: no methodology file references it, and no logger exists.

So the only durable record of *why* a model was chosen is a field nobody renders and only a
test reads.

### F6 — `engineVersion` is invisible in the product. **Presentation defect.**

`engineVersion` appears in exactly three places: `core/engine/simulate.ts:125` (written),
`core/types/simulate-io.ts:94` (typed), `scripts/verify.mjs:225,274` (verified), and the
receipt JSON. **No UI file references it.** A judge holding a receipt cannot see, on screen,
which engine version produced the number they are reading — although the verifier will report
it back to them if they run the command.

---

## 2. Current six-pool classification matrix

Measured from the committed snapshot files (`data/snapshots/**`), 9 snapshots / 6 distinct pools.

| # | address | pair | snapshots | recorded `dex` | recorded `type` | `feeTier.source` | fee | owning program (measured) | mechanism |
|---|---|---|---|---|---:|---|---|---|
| 1 | `13MEx6gj…YF5` | MU / USDC | 12-04 | `meteora` | **`unknown`** | `dex-default` | 0.30% | `LBUZ…` | **Meteora DLMM** |
| 2 | `DPAU7wDy…hgi` | SKHY / USDC | 12-04 | `meteora` | **`unknown`** | `dex-default` | 0.30% | `LBUZ…` | **Meteora DLMM** |
| 3 | `3ucNos4N…Uxv` | SOL / USDC | 12-02, 12-04 | `raydium-clmm` | `clmm` | `null`, `dex-default` | 0.25% | `CAMM…` | Raydium CLMM |
| 4 | `4sC7TFsm…nQy` | USDT / USDC | 12-02, 12-04 | `pancakeswap-v3-solana` | `clmm` | `null`, `null` | — | `HpNf…` | PancakeSwap v3 CLMM |
| 5 | `Czfq3xZZ…4zE` | SOL / USDC | 12-02, 12-04 | `orca` | `clmm` | `dex-default`, `dex-default` | 0.30% | `whir…` | Orca Whirlpool |
| 6 | `FjuBy7jj…Jza` | SPCX / USDC | 12-04 | `raydium-clmm` | `clmm` | `dex-default` | 0.25% | `CAMM…` | Raydium CLMM |

**Distribution:** 4 pools / 7 snapshots `clmm`; 2 pools / 2 snapshots `unknown`; **0 pools
`cp`.** The `cp` branch of `selectModel` is therefore exercised only by the fallback, never by
a genuine constant-product pool, on the committed data.

**Counts as rendered:** the product tracks six pools, but the pool picker and the judge lab
read `data/index.json`, which lists **9 entries** (one per snapshot, two pools appearing twice).

---

## 3. Evidence and provenance for each pool

Classification flows through exactly one function, and it has exactly one input.

**Source of the classification (all pools):**
`adapters/coingecko/mappers/pool.ts:111` `inferPoolType(dex, byDex)`:
`dex === null` → `unknown`; `byDex.clmm.includes(dex)` → `clmm`;
`byDex.cp.includes(dex)` → `cp`; otherwise → `unknown`.
The `dex` argument comes from `readPoolDex()` at `:98`, which reads
`relationships.dex.data.id` from the Coingecko pool resource.

**What the API does and does not provide.** Verified from the recorded fixture
`tests/fixtures/pool-detail-solana.json` (a real recorded response, not synthesised):

- attribute keys present: `address, base_token_price_*, fdv_usd, locked_liquidity_percentage,
  market_cap_usd, name, pool_created_at, pool_fee_percentage, pool_name,
  price_change_percentage, quote_token_price_*, reserve_in_usd, transactions, volume_usd`
- relationships present: `base_token, dex, quote_token`

**There is no curve, tick, bin-step, fee-tier-structure or program-id field.** The Coingecko
resource is a price/volume aggregate; it does not describe the mechanism. This is why the
classification had to be a config lookup in the first place, and it is why **no amount of
Coingecko data can resolve `meteora` correctly.**

**Per-pool provenance:**

| pool | how `dex` was obtained | how `type` was obtained | strength of evidence for the *true* mechanism |
|---|---|---|---|
| `13MEx6gj…` | API `relationships.dex.data.id` = `meteora` | config miss → `unknown` | **Measured**: owner program `LBUZ…` = Meteora DLMM per Meteora docs |
| `DPAU7wDy…` | same | config miss → `unknown` | **Measured**: owner program `LBUZ…` = Meteora DLMM per Meteora docs |
| `3ucNos4N…` | API `raydium-clmm` | config hit → `clmm` | **Measured**: owner program `CAMM…` = Raydium CLMM per Raydium docs |
| `4sC7TFsm…` | API `pancakeswap-v3-solana` | config hit → `clmm` | **Measured**: owner program `HpNf…` = PancakeSwap CLMM per PancakeSwap/IDL sources |
| `Czfq3xZZ…` | API `orca` | config hit → `clmm` | **Measured**: owner program `whir…` = Orca Whirlpools per Orca docs |
| `FjuBy7jj…` | API `raydium-clmm` | config hit → `clmm` | **Measured**: owner program `CAMM…` = Raydium CLMM per Raydium docs |

**Provenance classification of each input, per the brief's taxonomy:**

| value | comes from | taxonomy |
|---|---|---|
| `dex` | Coingecko `relationships.dex.data.id` | **API metadata** |
| `type` (clmm/cp) | `config.poolTypeByDex` lookup on `dex` | **pool configuration** (a human-authored table) |
| `type` = `unknown` | absence from both lists | **heuristic fallback** |
| `model` = `cp` on unknown | `selectModel` hard fallback | **heuristic fallback** |
| `feeTier` | `config.feeTier.dexDefaults[dex]` | **pool configuration** (never measured on Solana — G2) |
| owner program | `getAccountInfo` on the pool account | **measured on chain** — *not currently used anywhere* |

**No value in the current pipeline is derived from a program ID.** That capability exists in
the repo (`adapters/solana/rpc.ts` uses `@solana/web3.js` and `Connection`) but is used only for
memo reading, never for pool classification.

**One measurement that contradicts a nearby claim.** `core/venue/pool-url.ts:16,54` and
`docs/methodology.md:1003` link `meteora` pools to `app.meteora.ag/dlmm/{address}`, and the
comment records that the MU/USDC page rendered "MU - USDC", \$2.80 M TVL. That deep link is
DLMM-specific. It happens to be **correct for the two committed pools** (both are DLMM) but it
is **wrong for the DAMM v1 pool** in committed exit data — the same `meteora`-id ambiguity
reappearing in a second module. This is worth noting because it is independent corroboration
that the venue genuinely serves multiple products under one DEX id.

---

## 4. A5 root cause

Four links in one chain, and the chain is the defect — not any single link.

1. **The API supplies a venue id that is not a mechanism id.** `relationships.dex.data.id`
   returns `meteora`. That string identifies a *company*, and Meteora deploys at least four
   distinct trading programs (`lb_clmm` DLMM, `amm` DAMM v1, `cp_amm` DAMM v2, `dbc` DBC). The
   id cannot distinguish them, and 26/27 sampled `meteora` pools are one program while 1/27 is
   another.

2. **The config table is keyed on that venue id.** `config.poolTypeByDex` lists
   `meteora-dlmm-pro` and `meteora-damm-v2` — ids the Coingecko Solana API does not appear to
   emit — but not `meteora`, which it does emit. The two lists therefore have a **coverage
   hole exactly where the product's own flagship pools sit**.

3. **A miss becomes `unknown`, which is honest but is immediately overridden.**
   `inferPoolType` returning `unknown` is the correct behaviour. The problem is the next step.

4. **`selectModel` converts `unknown` into a specific, unlabelled-in-the-receipt claim.**
   `core/engine/il/select-model.ts:68` returns `{model: "cp", isConservative: true}` for
   `unknown`, whichever model was requested. From that point the engine runs the
   constant-product formula, and the *only* record that this was a fallback is the `reason`
   string, which nothing renders.

**Is the fallback "silently assuming CP"?** Partly — and the distinction matters for the
decision.

- **Not silent at the code level:** `unknown` is a distinct `PoolType`, `isConservative` is
  set, `reason` states it, and the UI prints `may understate IL`.
- **Silent where it counts:** the receipt cannot be audited for it (`reason` is inside the
  hash, but the receipt carries no pool type; a verifier reproduces the *same* fallback
  deterministically and reports MATCH, so a correct verification says nothing about whether
  the classification was right). The word "unknown" never reaches the screen. And the health
  band is unchanged across the error.

**Can an unknown classification produce a number presented as a verified result?** **Yes, and
this is the sharpest statement of the defect.** I built a receipt for MU/USDC and re-derived
it: `resultHash` MATCHes, `scripts/verify.mjs` reports MATCH, and the number inside is
\$805.51 away from the correct-curve answer with the opposite sign. Verification proves the
computation was **reproducible**, not that the **model was appropriate**. Nothing in the
verification path checks classification.

**Which existing guard or test misses it?** All of them.

- `scripts/check-guards.mjs`: 13 guards, none mention `poolType`, classification, or
  `inferPoolType`. Confirmed by search — zero matches.
- `scripts/check-arch.mjs`: layer purity, file size, test coverage. No semantic check.
- `tests/unit/config/parse-pool-types.test.ts:62-69`: asserts `meteora` is in neither list — it
  **pins the hole as intended behaviour**, on a rationale F2 shows is partly wrong.
- `tests/unit/engine/il/select-model.test.ts:58-68`: asserts `unknown` → `cp` + conservative.
  It pins the fallback's *shape*, not whether the fallback is *reached by a pool that should
  not reach it*.
- `tests/unit/adapters/mappers.test.ts:100`: asserts an unlisted dex → `unknown`. Correct, and
  again blind to whether real pools land there.
- **No test anywhere asserts the classification of any committed snapshot.** I searched for
  `.model.model` in tests: two hits, both in `simulate-behaviour.test.ts`, both on the Raydium
  pool (a `clmm` pool). The two `unknown` pools are never simulated in a test that checks
  their model.

---

## 5. A6 findings, classified

Per the brief's taxonomy. Each finding carries its evidence.

### A6-1 — `reason` is the sole classification provenance inside `resultHash`, and nothing renders it. **Presentation defect** (with a **deferred architectural decision** attached).

**Evidence.** `result.model.reason` is the only classification string in the hashed payload.
`buildReceipt` hashes `{engineVersion, snapshotHash, params, result}`; the receipt's `pool`
field is the address only. Repo-wide, the only reader of `model.reason` is one test assertion.

**Consumers of `reason`:** exactly one, `tests/unit/engine/il/select-model.test.ts` (four
`toEqual` blocks that include `reason` verbatim, plus one `.length > 0` check). Deleting the
field would require editing that test file — a test that exists to pin the fallback.

**Hash consequence of deletion (A6a), measured on MU/USDC 12-04:**

| variant | `resultHash` |
|---|---|
| current (reason kept) | `sha256:c6d173c9adff5e4113bdfaeab0cd2bf89f23d30a6a68a54e70b1de7d4cad07ca` |
| delete `reason` | `sha256:f5ddfd934e1b562478d35c2e46bef00e30be7cf6d2d5a2f25031270d6e3c2395` |

The hash moves. **Every receipt for every pool dies**, not just the two affected ones, because
`reason` is present in every `ModelChoice`.

**Why this is not a clean deletion.** Deleting `reason` removes the only machine-readable trace
of *why* a curve was chosen, from the only artifact that is cryptographically pinned. That
makes the product *less* auditable in exchange for a smaller hash payload. It is a **deferred
architectural decision**, not a tidy-up: the correct fix is to *surface* classification
provenance, and deleting the field first would remove the evidence needed to do so.

### A6-2 — `engineVersion` is written, hashed and verified but never displayed. **Presentation defect.**

**Evidence.** Four occurrences repo-wide (`simulate.ts:125`, `simulate-io.ts:94`,
`verify.mjs:225,274`) plus the receipt JSON. Zero in `app/src/**`. `ReceiptFooter.tsx` renders
`resultHash` and the verify command only.

**Consequence.** A reader cannot tell from the screen which engine version produced a number.
Since any A5/A6 remedy *must* move `resultHash`, and the honest way to distinguish an old
receipt from a new one is the version, this is the field that will carry the most weight right
after any change — and it is the one the UI omits.

**Hash consequence of a version bump alone (measured):** `1.0.0 → 1.0.1` moves `resultHash`
from `c6d173c9…` to `faa4c1a28b967012ec4f705fd6237ca2e18de5bdf40e5450b8ed7abc7257b285`.
A version bump is **not** hash-neutral; it invalidates every stored receipt by itself.

### A6-3 — Default behaviour when pool type is unknown is a specific model choice, not a refusal. **Correctness defect** (the A5 defect, restated from the A6 angle).

`selectModel("unknown", requested)` returns `cp` for both `requested` values. The request is
discarded without a user-visible signal beyond `may understate IL`. There is no path in which
an unknown pool type produces "we cannot model this pool."

### A6-4 — Stale/contradictory provenance metadata. **Documentation defect.**

- `core/engine/il/select-model.ts:37-38` says `reason` "is English because it is a code-level
  string surfaced in the methodology page and the logs." **False on both counts** — no
  methodology file references it and no logger exists.
- `core/format/assumptions.ts:145-148` says renaming `isConservative` would "invalidate every
  stored receipt to fix a word" — correct, and measured below.
- `docs/methodology.md:52` describes `select-model.ts` as deciding "`cp` or `clmm`, and whether
  the answer is conservative" — it does not mention that `unknown` forces `cp` regardless of
  request, which is the load-bearing behaviour.
- `app/src/pages/methodology/*` has **no** entry for "the curve was inferred from the venue
  name" in either the assumptions table or the limitations list. The limitation list covers
  TVL history, intraday spread, CLMM share bias, slippage, fee tier and depth — but not
  classification. Given F1–F4, that is the largest omission on the page.

### A6-5 — Result-hash and receipt compatibility under each candidate change. **Deferred architectural decision.**

All measured on MU/USDC 12-04 with the committed params; baseline `c6d173c9…`:

| change | `resultHash` | moves? | receipts broken |
|---|---|---|---|
| A6a delete `reason` | `f5ddfd93…` | yes | all |
| A6b rename `isConservative` → `mayUnderstateIl` | `f593a614…` | yes | all |
| add `result.poolType` | `4e5313ba…` | yes | all |
| reclassify pool to `clmm` | `34375cbb…` | yes | all for that pool |
| reclassify + A6a | `0229697c…` | yes | all for that pool |
| `engineVersion` 1.0.0→1.0.1 alone | `faa4c1a2…` | yes | all |

**Every option that fixes anything moves `resultHash`.** There is no hash-neutral remedy. The
fixture (`tests/fixtures/receipt-sample.json`, `resultHash`
`sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2`) is on a `clmm` pool
(`3ucNos4N…`, `type: clmm`, `model: clmm`), so **it would survive a classification-only fix
that touches nothing else** — its `resultHash` reproduces exactly today. It would **not**
survive A6a, A6b, a version bump, or adding `result.poolType`.

### A6-6 — Do the tests protect the intended behaviour? **Correctness defect (in the test suite).**

They protect the *implementation* and miss the *intent*:

| test | protects | misses |
|---|---|---|
| `parse-pool-types.test.ts:62` | `meteora` absent from both lists | that the rationale ("id does not state the model") is false for 26/27 pools, and that the true mechanism is measurable |
| `select-model.test.ts:58` | `unknown` → `cp` + flag | that two committed pools reach this branch at all |
| `select-model.test.ts:82` | `reason` non-empty | that nothing renders it |
| `mappers.test.ts:100` | unlisted dex → `unknown` | same |
| `simulate-behaviour.test.ts:332` | model surfaced on a **clmm** pool | any assertion on the two `unknown` pools |

There is no test that says "no committed snapshot may be simulated under a model the product
cannot justify." That is the missing guard, and it is the one that would have caught A5.

---

## 6. Economic sensitivity comparison

All figures measured read-only against committed data. **Measured**, not inferred or
hypothetical, except where marked.

### 6.1 Single window (result page), size \$10,000

| pool | width | metric | CP (frozen) | CLMM | Δ |
|---|---:|---|---:|---:|---:|
| MU/USDC | ±10% | IL \$ | −57.24 | −862.75 | **−805.51** |
| MU/USDC | ±10% | net \$ | **+707.51** | **−97.99** | **−805.51** |
| MU/USDC | ±20% | net \$ | +1,236.39 | +705.56 | −530.83 |
| MU/USDC | ±30% | net \$ | +1,405.63 | +1,068.92 | −336.71 |
| SKHY/USDC | ±10% | net \$ | **+114.22** | **−640.73** | **−754.95** |
| SKHY/USDC | ±20% | net \$ | +680.33 | +200.25 | −480.08 |

**Sign reversal:** yes, at ±10% on **both** pools — the committed default width.
**Health band:** unchanged in every row (MU `safe` at ±10% both ways; SKHY `borderline` at ±10%
both ways). Score moves 73.74 → 70.52 on MU, i.e. −3.2 points across an \$805 error.

### 6.2 Stability (grid recommendation), size \$10,000

| pool | metric | frozen | CLMM |
|---|---|---:|---:|
| MU/USDC | `robustWidthPct` | **20%** | **99%** |
| MU/USDC | worst survival @ ±10% | 63.7% | 32.1% |
| MU/USDC | worst survival @ ±20% | 84.7% | 54.1% |
| SKHY/USDC | `robustWidthPct` | **30%** | **99%** |
| SKHY/USDC | worst survival @ ±10% | 52.1% | 25.3% |

**Sign reversal:** the screen's recommendation changes category — from "a specific width is
robust" to "only a full-range position clears the target."

### 6.3 Rolling (30-day horizon, all entry dates), size \$10,000

| pool | metric | frozen | CLMM | ratio |
|---|---|---:|---:|---:|
| MU/USDC | wins / n | 101/134 (75.4%) | 43/134 (32.1%) | 2.35× |
| MU/USDC | median net | +146.32 | −225.55 | sign flip |
| MU/USDC | min net | −360.17 | −2,400.67 | **6.67×** |
| SKHY/USDC | wins / n | 69/117 (59.0%) | 36/117 (30.8%) | 1.92× |
| SKHY/USDC | median net | +59.10 | −450.01 | sign flip |
| SKHY/USDC | min net | −359.34 | −1,806.83 | 5.03× |

### 6.4 Required per-change quantification

| change | direct result change | `resultHash` | receipt compat | Stability | Rolling | can reverse profitability | evidence class |
|---|---|---|---|---|---|---|---|
| **Add `meteora` → `clmm` in config** | **none on committed pools** (frozen `type` wins) | none for committed; new snapshots differ | intact | none | none | no | **measured** |
| **Re-record the 2 snapshots** with a resolved type | −\$805.51 / −\$754.95 at ±10% | new `snapshotHash` → new `resultHash` | **broken** for those pools | 20%→99%, 30%→99% | 75.4%→32.1%, 59.0%→30.8% | **yes, both pools** | **measured** |
| **Override `type` at read time** | same as re-record | `resultHash` moves, `snapshotHash` does not | broken, and snapshot becomes self-inconsistent | same | same | yes | **measured** (hash), **inferred** (governance risk) |
| **Reject `unknown` pools (refuse to simulate)** | no number at all | n/a — no result | receipts cannot be produced | screen refuses | screen refuses | n/a (removes the claim) | **measured** (feasibility), **inferred** (UX) |
| **Program-id classification** | −\$805.51 / −\$754.95 at ±10% once DLMM is modelled | moves on reclassification | broken unless paired with re-record | 20%→99% | 75.4%→32.1% | **yes** | **measured** (classification), **hypothetical** (DLMM model — not implemented) |
| **A6a delete `reason`** | none (not rendered) | moves | all broken | none | none | no | **measured** |
| **A6b rename `isConservative`** | none | moves | all broken | none | none | no | **measured** |
| **Render `engineVersion`** | none | none (UI only) | intact | none | none | no | **measured** |
| **Render classification provenance** | none (copy only) | none if outside `result` | intact | none | none | no | **measured** |
| **`engineVersion` bump** | none by itself | moves | all broken | none | none | no | **measured** |

**The one asymmetry worth stating plainly:** the classification *fix* and the *hash* cost are
separable. Rendering provenance and showing the version are hash-neutral; fixing the model is
not.

### 6.5 The DLMM question — what the audit does *not* establish

I must be explicit, because the brief forbids assuming DLMM ≡ CLMM.

**Established:** the two pools run Meteora's DLMM program, which is a bin-based concentrated
mechanism, not a constant-product one.

**Not established, and not claimed:** that the existing `clmm` concentrated-liquidity formula
is *correct* for DLMM. It is not obviously so. DLMM discretises price into bins with a
per-bin liquidity distribution and a variable bin step; the concentrated formula in
`core/engine/il/concentrated.ts` assumes a continuous `L` between two tick bounds. The
magnitudes above were produced by *forcing* `type: "clmm"`, which answers "what does the
product's existing concentrated model say", **not** "what is the true IL on a DLMM pool."

**What that means for the numbers:** the −\$805.51 / −\$754.95 figures are a **measured
sensitivity to the model choice**, and they are the best available estimate of the error's
size. They are **not** a validated DLMM result. A correct DLMM model needs bin-level data
(bin step, active bin, per-bin liquidity) which the Coingecko API does not provide — see §7.

---

## 7. Proposed classification policy

Six options, each with the four implication classes the brief requires. **None is approved.**

### Option 1 — Reject unsupported/unknown pool types (refuse to simulate)

Treat `unknown` as a terminal state: the result screen, Stability and Rolling all refuse with
a stated reason, as the product already does when a fee tier is missing.

- **Economic:** removes the −\$805.51 / −\$754.95 error by removing the number. No figure is
  wrong because no figure is shown. Also removes the correct part of the result — the fee
  model, time-in-range and cost figures are all still valid on these pools.
- **Technical:** smallest possible change. `selectModel` gains a refusal branch or
  `simulate` throws a typed error; the three screens need a blocked-state render, which they
  already have (`StabilityPage.tsx:57` has a `Blocked` component; `ResultScreen.tsx:48` has
  one too). No new data source.
- **UX:** the two flagship tokenized-stock pools — the ones the product was built to serve —
  become unusable. This is the option most likely to cost the demo.
- **Compatibility:** no `resultHash` for refused pools; existing receipts still verify
  (nothing changed for them). Zero fixture impact.

### Option 2 — Classify from the on-chain owner program (recommended direction)

Resolve the pool's owning program with `getAccountInfo` and map *program id* → mechanism. Keep
the DEX id for display and fee defaults only.

- **Economic:** correct classification for all six committed pools (measured above). Whether
  that produces a *correct IL* depends on Option 4.
- **Technical:** `adapters/solana/rpc.ts` already depends on `@solana/web3.js`, so the
  dependency exists; but `build-snapshot.ts` has no RPC dependency today and `core/` may not
  call the network (guard `core-no-io-globals`). The mapping table would live in config as
  `poolTypeByProgramId`. The snapshot would record `programId` so classification is frozen and
  auditable, like every other field. **This requires an RPC endpoint at snapshot time**, which
  the recording pipeline does not currently have.
- **UX:** no visible change except correct figures; enables an honest "classified from program
  `LBUZ…` (Meteora DLMM)" line.
- **Compatibility:** a new `pool.programId` field is inside `snapshotHash` → **every snapshot
  must be re-recorded**, which breaks every receipt. Pairing it with Option 4 is the only way
  to get value for that cost. It also contradicts the brief's "Coingecko only" data-source
  story unless documented as an additional source.

### Option 3 — Add `meteora` to `clmm` in config (config-only)

- **Economic:** **zero** change for committed pools (frozen `snapshot.pool.type` wins — measured
  hash unchanged). Fixes only future snapshots.
- **Technical:** one-line change; but `parse-pool-types.test.ts:62` pins the opposite and would
  need editing, and the change would be **wrong for the DAMM v1 pool** in committed exit data
  (F2). Rejected on correctness grounds, not effort.
- **UX:** none now; mislabels future DAMM v1 pools as concentrated.
- **Compatibility:** hash-neutral for everything committed. The cheapest option and the least
  honest.

### Option 4 — Implement a distinct DLMM model

Only if bin-level data and formulas can be validated.

- **Economic:** the only option that could produce a *correct* number for these pools. The
  magnitude is unknown; the CLMM figures in §6 are an upper-ish proxy, not a prediction.
- **Technical:** needs bin step, active bin, per-bin liquidity and a bin-crossing IL formula.
  **The Coingecko pool resource carries none of these** (verified: no bin/tick/curve fields).
  Meteora publishes a DLMM Data API, but I could not reach it from this environment (every
  `dlmm-api.meteora.ag` path returned 404, including a control path, so this is an
  environment limit, not evidence of absence). **Evidence gap: unverified whether that API
  exposes per-bin liquidity for these pools.** Also note Meteora states the `lb_clmm` program
  source is **not open source** — formulas would have to come from published docs and be
  validated independently.
- **UX:** honest "DLMM model" label; a third model label beside CP and CLMM.
- **Compatibility:** a new model value inside `result.model` → `resultHash` moves; new
  `engineVersion`; every receipt broken. This is a research task, not a sprint task.

### Option 5 — Keep unsupported types research-only

Simulate them, but present the output as research/indicative rather than as a verified result:
no receipt, no health band, no Stability/Rolling, an explicit "classification unresolved"
banner.

- **Economic:** the number still exists and is still −\$805.51 wrong, but is no longer
  presented as verified. Partially addresses F5's "verified result" problem without deleting
  the feature.
- **Technical:** needs a notion of "unverified run" threaded through the result, which the
  type system does not have today. Moderate.
- **UX:** keeps the demo alive and is the most defensible middle path, but "here is a number
  you must not trust" is a hard thing to render honestly.
- **Compatibility:** no receipt means no `resultHash` — which is itself a strong signal.

### Option 6 — Surface provenance without changing the model (hash-neutral, do first)

Render the pool type, the venue, the resolved model and *why*; render `engineVersion`; add a
classification entry to the methodology limitations list; fix the false docstring.

- **Economic:** none. Changes no number.
- **Technical:** copy and one new render path. `result.model.reason` already contains the
  reason — it simply needs rendering, which also gives `reason` a purpose and resolves A6a in
  the *opposite* direction (keep and render, rather than delete).
- **UX:** the reader learns the curve was inferred, on the screen where it matters.
- **Compatibility:** **zero `resultHash` impact**, zero fixture impact, zero receipt impact.
  This is the only option in this list with no compatibility cost.

### Recommended direction (pending review)

**Option 6 now, then decide between Option 2 + Option 4 and Option 1.** Rationale:

1. Option 6 is free and closes the most severe presentation defect (F5/F6) immediately.
2. F2 establishes that DEX-id keying is structurally unfixable, so Option 3 should be
   **rejected outright** regardless of its low cost.
3. The real choice is whether the product *models* DLMM (Options 2+4, a research task) or
   *declines* to (Option 1). That is a product decision about the tokenized-stock lane, not an
   engineering one, and it should not be made inside a bug fix.
4. Option 5 is the fallback if the demo must keep these pools and Option 4 cannot be validated
   in time.

---

## 8. UX and methodology implications

**Result page.** Today the IL line reads `CP model · entry $952.40 · may understate IL`. The
reader is told which model ran, but not that it was chosen *because the pool was not
classified*. "CP model" on a Meteora DLMM pool is a statement that sounds like a fact about
the pool. The line should name the fallback: that the curve was inferred, from what, and that
the venue serves more than one mechanism.

**Receipt.** The receipt is the artifact a judge audits, and it cannot be used to audit
classification: no type, no dex, no program. Adding either field to the *receipt* (outside the
hash) is hash-neutral and would let a reader see the classification without breaking anything.
Adding it to `result` (inside the hash) is not.

**Health band.** Must be explicitly disclosed as insensitive to the model choice. A `safe`
band on a pool whose model is unknown is a stronger claim than the product can support. The
measured facts (band unchanged across an \$805 sign flip) should appear in the methodology
limitations list.

**Stability.** `robustWidthPct` moving 20% → 99% is a recommendation-level change, not a
cosmetic one. The screen currently discloses "measured on this snapshot's recorded history
only" but not "measured under an inferred curve".

**Rolling.** A 75.4% → 32.1% win-rate swing on the same data is the largest single distortion
in the audit. The disclaimer says the distribution is not a backtest of a strategy; it does
not say the curve was guessed.

**Methodology page.** Missing entries, all of which this audit supports with measurement:
classification-from-venue-name; `unknown` → `cp`; the health score's insensitivity; the
`meteora` id spanning multiple programs. The limitations list currently has six items and none
of them is classification — the largest omission on the page given F1–F4.

**Language.** All proposed copy is English, per the product rule. No Indonesian in the product
surface.

---

## 9. Test and migration requirements

### Guards and tests that should exist (none do today)

1. **Committed-snapshot classification test.** For every file in `data/snapshots/**`, assert
   `inferPoolType(dex, config)` is not `unknown`, or assert it explicitly against an allowlist
   with a reason. This is the guard that would have caught A5.
2. **`meteora`-id regression test.** Assert the *measured* fact: the id spans DLMM and DAMM v1
   programs, so it must never be added to a single-type list. This replaces
   `parse-pool-types.test.ts:62`'s false rationale with a true one.
3. **Provenance-render test.** Assert the result page states the pool type and the fallback
   reason for an `unknown` pool — the two committed pools make this a real fixture.
4. **Band-insensitivity test.** Assert and pin that the health band is identical across the
   CP/CLMM switch on MU/USDC, so the disclosure cannot be quietly dropped.
5. **Version-render test.** Assert `engineVersion` reaches the DOM.

### Migration, if the model is ever fixed (Options 2/4)

- **Every receipt for every pool is invalidated** by a version bump alone (measured). Sequence
  must be: bump `engineVersion` → re-record snapshots (if `programId` is added) → regenerate
  the fixture → regenerate the committed economic baseline → update the `resultHash` literals
  in docs and tests.
- `tests/fixtures/receipt-sample.json` sits on a `clmm` pool, so it survives a
  classification-only change; it does **not** survive A6a, A6b, a version bump, or adding
  `result.poolType`.
- `docs/gates.md` G2/G3 facts must **not** be touched here — that is a separate documentation
  task (deferred by the user). This audit did not change `gate-facts.ts`.

### What must not be done

Do not delete `reason` before classification provenance is rendered. It is currently the only
record of *why* a model was chosen inside the hash; deleting it first makes the product less
auditable and forecloses the hash-neutral Option 6.

---

## 10. Explicit approval questions

Each requires a decision. **Nothing here is approved.**

**Q1 — Which classification policy?** Option 1 (refuse), Option 2+4 (classify from program id
and model DLMM), Option 5 (research-only), or Option 6 only (surface provenance, leave the
model alone)? Options 2+4 is a research commitment; Option 1 costs the demo its two flagship
pools.

**Q2 — May the product read an RPC endpoint at snapshot time?** Option 2 requires
`getAccountInfo`, which is a second data source beside Coingecko and changes the data-source
story in `docs/methodology.md`. If no, Option 2 is not available and the choice narrows to
Options 1 / 5 / 6.

**Q3 — Is the tokenized-stock lane allowed to show a number on a pool whose curve is
inferred?** This is the question the whole package reduces to. If yes, Option 6 (or 5). If no,
Option 1.

**Q4 — A6a: delete `reason`, keep it, or render it?** I recommend **render it** (Option 6),
which resolves A6a in the opposite direction from the original proposal and costs zero hash
movement. Deletion moves `resultHash` and removes the only provenance inside it.

**Q5 — A6b: rename `isConservative` → `mayUnderstateIl`?** Measured to move `resultHash`
(`f593a614…`) and break every receipt, to fix a name nobody renders. Recommend **defer**.

**Q6 — Should `engineVersion` and the pool type be added to the receipt (outside the hash)?**
Hash-neutral, receipt-compatible, and directly addresses F5/F6. This is the cheapest
improvement in the package.

**Q7 — When may the `engineVersion` bump happen?** It is not hash-neutral (measured). If any
change ships, the version must move, and every stored receipt stops verifying. Should that be
one coordinated bump, and is there a receipt-preservation story (e.g. keeping the old
`verify.mjs` path)?

---

## 11. Unresolved evidence gaps

Stated as: what is missing, and what would resolve it.

1. **No validated DLMM IL formula.** Missing: bin-level IL mathematics for `lb_clmm`, checked
   against a real position. Resolves by: reading Meteora's published DLMM formulas, deriving
   the bin-crossing IL, and validating against a known position's actual P&L. Until then the
   CLMM figures in §6 are a sensitivity proxy, not a DLMM result.

2. **Bin-level data availability unknown.** Missing: whether any reachable API exposes bin
   step, active bin and per-bin liquidity for these pools. Resolves by: reaching
   `dlmm-api.meteora.ag` from an environment where it responds (every path 404'd here,
   including a control path, so this is an environment limit) and inspecting a pool response
   for bin fields.

3. **`meteora` id coverage is measured on 29 addresses, not exhaustively.** Missing: the
   full population of Coingecko `meteora` pools. Resolves by: paging the Coingecko
   `onchain/networks/solana/pools` listing for `dex=meteora` and resolving each owner program.
   The finding that the id spans ≥2 programs is already proven; the *proportion* (26:1) is
   sample-limited.

4. **Whether the two committed pools' true IL is closer to CP or CLMM.** Missing: an
   independent IL calculation for a real DLMM position on these exact windows. Resolves by
   gap 1 + gap 2. This is the single most important open question, because it determines
   whether the current output is wrong by \$805 or by some other amount.

5. **No receipt-level audit trail for classification.** Missing: any field a verifier could
   read to see which classification was used. Resolves by Q6 (add pool type to the receipt
   outside the hash).

6. **`engineVersion` semantics unverified.** Missing: whether `1.0.0` is intended to mean "the
   engine arithmetic" or "the whole pipeline including classification". Resolves by: a
   versioning policy statement, which this audit does not have the authority to set.

7. **The other five `meteora*`-adjacent ids are unclassified.** `meteora-dlmm-pro`,
   `meteora-damm-v2` and `meteora-dbc` appear in config/committed data but the Coingecko API
   appears to emit plain `meteora`. Missing: confirmation of which ids the API actually
   emits. Resolves by: inspecting a live pools listing.

---

## 12. Verification performed (read-only)

| check | result |
|---|---|
| HEAD unchanged | `78600d8` — unchanged |
| Working tree | only `docs/` files added by this audit; no source, config, fixture, receipt or snapshot touched |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH** (`snapshotHash` and `resultHash` both match) |
| Economic fixture vs committed baseline | **BYTE-IDENTICAL** (`resultHash` `c7ade67e…bbd5b2`, `netUsd` `450.5353117152619`, `ilUsd` `-162.75120731970839`, health `75.4020290863995` / `safe`) |
| Full test suite | 3,089 tests / 211 files — pass |
| `tsc --noEmit` | clean |
| `eslint` | clean |
| `check:arch` | 219 files / 521 files / 121 source files — pass |
| `check:guards` | 13 guards held, 5 controls clean |

**Engineering result: clean.** No code changed, so no engineering regression is possible.

**Data-quality result (G1–G5), reported separately and unchanged by this audit:** G1 PASS,
G4 PASS, G5 PASS, **G2 FAIL**, **G3 FAIL**. G2 and G3 remain failed; this audit neither fixes
nor worsens them, and `gate-facts.ts` was deliberately not touched.

---

## 13. Recommended implementation order

Sequenced so that each step is independently reviewable and the hash cost is paid once.

| step | change | hash cost | gate |
|---|---|---|---|
| 0 | **This document** — review and decide Q1–Q7 | none | **pending your review** |
| 1 | **Option 6** — render pool type, venue, resolved model and `reason`; render `engineVersion`; add classification to the methodology limitations; fix the false docstring at `select-model.ts:37-38` | **none** | needs Q4, Q6 |
| 2 | Add the receipt fields (pool type, dex) **outside** the hash | **none** | needs Q6 |
| 3 | Add the five missing tests/guards (§9) | none | — |
| 4 | Decide Q1: model DLMM (Option 2+4) or refuse (Option 1) or research-only (Option 5) | — | **product decision** |
| 5 | If Option 2+4: add `programId` to the snapshot, re-record, implement and validate the DLMM model, bump `engineVersion` | **moves every `resultHash`** | needs Q2, Q7 |
| 6 | Regenerate fixture, baseline and `resultHash` literals in one commit | — | after 5 |

Steps 1–3 are free and close the presentation defects (F5, F6, A6-2, A6-4). Step 5 is the only
step that can correct the economic defect (F1, F3, F4), and it cannot be made hash-neutral.

**Nothing in this document is approved. Every recommendation above is pending explicit review.**
