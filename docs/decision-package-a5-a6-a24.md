# Decision package — A5, A6, A24

**Status:** decision package only. Read-only. Nothing in this document has been implemented.
`config.version` is still `1.0.0`, `tests/fixtures/receipt-sample.json` is untouched,
`git status` is 33 entries before and after (26 modified + 7 untracked groups from Phase 1),
and `npm run verify -- tests/fixtures/receipt-sample.json` still reports **MATCH**
(`sha256:c7ade67e…bbd5b2`).

**Purpose:** put A5, A6 and A24 in front of the product owner as three separable decisions,
each with the measured cost of taking it, and each with the technical decisions already
settled so that only the *methodological* ones remain open.

**How to read this:** §6 is the approval sheet. Everything before it is the evidence for it.
Every number in this document was measured against the committed repository during this
review; none is estimated, and where a number cannot be produced the text says so and says
why.

---

## 0. Summary of the three decisions

| # | decision | moves `resultHash`? | moves a figure on screen? | needs product-owner approval? | blocks what |
|---|---|---|---|---|---|
| **A5** | Which IL model runs by default, and what happens to a venue whose curve is unknown | **only if the fallback changes** | yes, up to **+$805** on one committed pool | **yes** — methodological | nothing; can ship alone |
| **A6** | Keep or delete the unrendered `ModelChoice.reason`, and how to version the engine | **yes** (deletion) / **yes** (bump) | no | **partly** — deletion is technical, versioning policy is not | A24 (shared version bump) |
| **A24** | Cost line charges `params.feeTier` instead of the global `0.25%` constant | **yes** | yes, −$20 to −$3,000 per run | **yes** — needs the unresolved-tier rule | nothing; can ship alone |

Two of the three are correctness fixes. A5 is not: it is a modelling choice, and it is the
only one of the three where the "right" answer cannot be derived from the data.

---

## 1. A5 — IL model decision

### 1.1 What the two models are

Both are implemented, tested, and reachable. They are not two settings of one model; they
describe two different positions.

**Constant product** (`core/engine/il/constant-product.ts`)

```
k  = priceNow / priceEntry
IL = 2·sqrt(k) / (1 + k) − 1
```

**Assumptions, stated exactly:**

1. Liquidity is spread uniformly over `(0, ∞)`. There is no range, so there are no bounds.
2. The position holds a constant 50/50 value split at every price. It buys the falling
   token and sells the rising one continuously, with no limit.
3. Fees are not in the formula. IL is a pure curve effect measured against holding the
   entry composition.
4. `k` and `1/k` lose identically — the function is symmetric. That symmetry is a property
   of the formula and is asserted as a test.

**Concentrated liquidity** (`core/engine/il/concentrated.ts`)

```
p < lower :  x = L·(1/√lower − 1/√upper)   y = 0
p > upper :  x = 0                          y = L·(√upper − √lower)
otherwise :  x = L·(1/√p − 1/√upper)        y = L·(√p − √lower)

L  = sizeUsd / (2·√entry − entry/√upper − √lower)
IL = (x·p + y) / V_hold − 1
```

**Assumptions, stated exactly:**

1. Liquidity is concentrated on `[lower, upper]` and nowhere else.
2. Inside the range the position behaves like constant product *over that sub-interval*.
3. **At a bound the position stops converting.** Below `lower` it is 100% base; above
   `upper` it is 100% quote. This is the whole difference, and it is why the two models
   diverge.
4. `L` is calibrated so the position is worth `sizeUsd` at entry, and the entry price must
   lie inside `[lower, upper]` or the function throws. That refusal is deliberate: an entry
   outside the range describes a position nobody could open.
5. Same fee exclusion, same holding counterfactual.

### 1.2 When each model is legitimate

| Venue / situation | Legitimate model | Why |
|---|---|---|
| Uniswap-v2-style full-range AMM (Raydium `raydium`, PumpSwap, Meteora DAMM v2, Saros AMM, FluxBeam) | **CP** | Full-range is the model's premise, not an approximation of it |
| Concentrated / DLMM venue (Orca, Raydium CLMM, PancakeSwap v3, Meteora DLMM, Saros DLMM) | **CLMM** | The range *is* the position |
| Venue whose curve is unknown to this build | **neither** — see §1.4 | A guess must be labelled, not hidden |
| A concentrated pool the user explicitly asks to price with CP | CP, **flagged** | Legitimate as a comparison; dishonest only if unflagged |

The engine already encodes this. `selectModel` returns CP for an unknown venue *and* sets
`isConservative: true`, so the choice is visible rather than implied.

### 1.3 Quantitative impact on the committed pools

All nine committed snapshots, entry = first daily close, spot = last daily close,
`sizeUsd = 10,000`. IL is a negative fraction; a larger magnitude is a worse position.

| pool | dex | frozen type | move | CP IL @±1% | CLMM IL @±1% | CLMM/CP |
|---|---|---|---|---|---|---|
| 13MEx6gj MU/USDC | meteora | **unknown** | −37.58% | −2.7134% | −23.0311% | **8.5×** |
| 3ucNos4N SOL/USDC | raydium-clmm | clmm | −12.47% | −0.2215% | −6.4464% | **29.1×** |
| 3ucNos4N SOL/USDC | raydium-clmm | clmm | −17.06% | −0.4358% | −9.1381% | **21.0×** |
| 4sC7TFsm USDT/USDC | pancakeswap-v3-solana | clmm | −0.35% | −0.0002% | −0.0303% | 200.5× |
| 4sC7TFsm USDT/USDC | pancakeswap-v3-solana | clmm | −0.06% | −0.0000% | −0.0009% | 200.5× |
| Czfq3xZZ SOL/USDC | orca | clmm | −13.36% | −0.2564% | −6.9547% | **27.1×** |
| Czfq3xZZ SOL/USDC | orca | clmm | −17.90% | −0.4840% | −9.6430% | **19.9×** |
| DPAU7wDy SKHY/USDC | meteora | **unknown** | −16.52% | −0.4063% | −8.8156% | **21.7×** |
| FjuBy7jj SPCX/USDC | raydium-clmm | clmm | −17.08% | −0.4370% | −9.1515% | **20.9×** |

The ratio is not a constant — it depends on the move and the width — but the *sign* of the
error is. I tested this rather than assuming it: **29,997 points** (widths 1–99% × price
ratios 0.05–20, log-spaced) produced **0 cases** where CLMM IL was less negative than CP.
CP understates the magnitude of IL at every point tested.

One caution about reading the ratio column: the `4sC7TFsm` rows show 200.5×, which is a
ratio of two numbers so small they are effectively zero (−0.0002% against −0.0303%). The
absolute gap there is 0.03pp — immaterial. The rows that matter are the ones with a large
move, where the ratio is 8–29× *and* the absolute gap is 6–20pp.

Convergence, as the range widens (a 2× move, so `k = 2`):

| half-width | CP IL | CLMM IL | CLMM/CP | gap |
|---|---|---|---|---|
| ±1% | −5.7191% | −33.0566% | 5.78× | 27.34pp |
| ±10% | −5.7191% | −30.6569% | 5.36× | 24.94pp |
| ±50% | −5.7191% | −21.5581% | 3.77× | 15.84pp |
| ±99% | −5.7191% | −11.5747% | 2.02× | 5.86pp |

So the two models never coincide in practice. Even at the widest range the product allows,
CLMM reports about twice the loss. **The choice is worth a factor of 2–29 on every figure
downstream of IL.**

### 1.4 The live defect A5 is actually about

A5 was reported as a *labelling* problem, and the label was fixed in this stage
(`"conservative estimate"` → `"may understate IL"`, hash-neutral, verified MATCH). But the
audit found a second, larger problem underneath it.

`config.poolTypeByDex` does not contain the DEX id `meteora`. The live API reports
`dex: "meteora"` for two of the six committed pools — I re-checked both against
`/onchain/pools/{address}` and both return `"meteora"` — and `inferPoolType` maps an
unlisted DEX to `"unknown"`. The config comment says this is deliberate:

> `meteora` is deliberately absent: the id does not say whether it is the DLMM or the legacy
> AMM, and guessing would mislabel the model.

That reasoning is sound, and it is why the fallback exists. But the consequence on the two
committed Meteora pools is not small:

| pool | width | model | `ilPct` | `ilUsd` | `netUsd` | `netPct` | band |
|---|---|---|---|---|---|---|---|
| **13MEx6gj MU/USDC** | ±10% | CP (today) | −0.572% | −$57.24 | **+$707.51** | +7.08% | safe |
| | ±10% | CLMM (if concentrated) | −8.627% | −$862.75 | **−$97.99** | −0.98% | safe |
| | ±20% | CP (today) | −0.572% | −$57.24 | +$1,236.39 | +12.36% | safe |
| | ±20% | CLMM (if concentrated) | −5.881% | −$588.07 | +$705.56 | +7.06% | safe |
| **DPAU7wDy SKHY/USDC** | ±10% | CP (today) | −0.517% | −$51.74 | **+$114.22** | +1.14% | borderline |
| | ±10% | CLMM (if concentrated) | −8.067% | −$806.69 | **−$640.73** | −6.41% | borderline |

A sign flip and an $805 swing on the first pool. The health *band* does not change, which is
worth noting: the score is not sensitive enough to catch this, so the band cannot be used as
evidence that the model choice does not matter.

**This is measured by relabelling the pool object in memory** (`{...pool, type: "clmm"}`), not
by editing any file. My first attempt at this probe was confounded — I passed
`model: "clmm"` while the pool type stayed `"unknown"`, and `selectModel` correctly returned
CP, so both columns were identical. The corrected run forces the pool type.

### 1.5 Why the config cannot simply be fixed

`snapshot.pool.type` is **inside** `snapshotHash` (`snapshotHashPayload` covers the whole
snapshot except `canonicalHash`). Adding `meteora` to `poolTypeByDex` therefore changes
nothing for the committed snapshots: the app reads `snapshot.pool.type` from the frozen file
(`ConfiguratorForm.tsx:39`, `position-defaults.ts:53`, `position-params.ts:35`), and it says
`"unknown"`.

There are exactly three routes, and each has a cost:

| route | effect on committed pools | cost |
|---|---|---|
| **1.** Add `meteora` to one of the lists | none — frozen type still wins | config-only, but fixes only *future* snapshots |
| **2.** Re-record the two snapshots with a resolved type | new `snapshotHash` → every receipt on those pools dies | 2 new files + the whole downstream literal set |
| **3.** Resolve the type at read time, overriding the snapshot | changes `resultHash` for those two pools without changing `snapshotHash` | a new override layer; the snapshot stops being self-describing |

Route 3 is the dangerous one. It would make the snapshot no longer sufficient to reproduce a
result, which is the one property the receipt design is built on. I recommend against it.

**There is also a data problem that decides the question.** Meteora on Solana runs both a
DLMM (concentrated) and a DAMM (constant-product) product, and the Coingecko DEX id does not
distinguish them. I cannot resolve which product `13MEx6gj` and `DPAU7wDy` are from the API
alone — the pool resource carries no curve, tick, bin-step or program-id field. Adding
`meteora` to `clmm` would be a **guess presented as a fact**, which is the failure mode the
config comment was written to prevent.

### 1.6 Risk if the model does not match the venue

| direction of mismatch | effect | measured |
|---|---|---|
| CLMM venue priced as CP | IL understated 2–29×, net overstated, a losing range can read as profitable | MU/USDC: **+$707.51 → −$97.99** |
| CP venue priced as CLMM | IL overstated; a working range reads as failing | symmetric — the grid shows CP is always the smaller magnitude, so CLMM is always the larger |
| Either, with the flag set | the figure is wrong but *labelled* | `UNDERSTATEMENT_CAVEAT` = "may understate IL" |

The asymmetry matters for the recommendation. Overstating IL (CLMM on a CP pool) produces a
false negative — the product talks the user out of a fine position. Understating it produces
a false positive — the product talks the user into a bad one. Both are wrong; only one is
dangerous to the user's capital.

### 1.7 Recommendation

**Recommendation: keep CP as the unknown-venue fallback, and fix the classification rather
than the fallback. Do not switch the default to CLMM.**

The technical reasons, none of which is "it produces a more conservative number":

1. **CP is the correct model for the venues it is actually used on.** The `cp` list
   (`raydium`, `pumpswap`, `meteora-damm-v2`, `saros-amm`, `fluxbeam`) is a list of
   full-range AMMs. Making CLMM the default would be *wrong* for every one of them, and
   wrong in the direction that invents a range the user never chose.
2. **CLMM requires bounds, and the fallback has no bounds to use.** `concentratedIl` throws
   unless the entry sits inside `[lower, upper]`. A default that can throw on a legitimate
   pool is not a safe default.
3. **CP is the honest answer for an unknown venue** — not because it is accurate there, but
   because it is the model with no range assumption, and the result is flagged. The product's
   rule is that a labelled guess is acceptable and an unlabelled one is not.
4. **Switching the default would not even reach the committed pools.** Per §1.5, the frozen
   `pool.type` wins. Changing the default would change *new* pools while leaving the two
   wrong ones wrong, so it would add a second inconsistency without fixing the first.

**What I would fix instead, as a separate, approval-gated change:** add the two Meteora
pool addresses to a small explicit per-pool classification, sourced from the venue's own
documentation, with the source recorded beside it. That is a data fix, not a model default
change, and it does not require guessing what `meteora` means in general — only what those
two pools are.

**What must not be done:** do not add `meteora` to `clmm` or `cp` wholesale to make the two
pools look better. That is a guess, and it would silently change the model for every Meteora
pool the product ever sees.

---

## 2. A6 — model semantics and the receipt

### 2.1 What each field is, and what it must mean

`ModelChoice` (`core/engine/il/select-model.ts`):

```ts
type ModelChoice = {
  readonly model: RequestedModel;      // "cp" | "clmm" — the curve that actually ran
  readonly isConservative: boolean;    // true when CP was applied to a possibly-concentrated pool
  readonly reason: string;             // a sentence explaining the choice
};
```

| field | required semantics | current reality | verdict |
|---|---|---|---|
| `model` | The curve that **ran**, not the one requested | Correct. Four return sites, each naming the model that ran | **sound** |
| `isConservative` | `true` ⟺ CP applied where the pool may be concentrated | Correct as *behaviour*; the **name** asserts a safety property it does not have | **name is wrong, value is right** |
| `reason` | A human explanation of the choice | Inside `result`, therefore inside `resultHash`; **rendered nowhere** | **dead weight inside the hash** |
| `engineVersion` | The arithmetic version that produced the result | `input.config.version`, `"1.0.0"` | **sound, but has no policy** |
| `resultHash` | `sha256(canonicalize({engineVersion, snapshotHash, params, result}))` | Exactly that | **sound** |

### 2.2 `isConservative` is the defect, and it cannot be renamed cheaply

The flag's *value* is correct: it is `true` for exactly the two cases where CP is applied to
a pool that may be concentrated (`unknown` venue, and `clmm` requested as `cp`), and `false`
for a genuine CP pool.

The flag's *name* claims a direction the arithmetic does not have. "Conservative" reads as
*erring toward the safe side*, so a reader concludes the true loss is no worse than the
number shown. For both cases that raise the flag, the measured relationship is the opposite:

- On a concentrated pool, CP reports the **smaller** loss (§1.3: 2–29× smaller).
- So the shown figure is plausibly a **floor**, not a ceiling.

This was fixed at the copy layer in this stage: `UNDERSTATEMENT_CAVEAT = "may understate IL"`
in `core/format/assumptions.ts`, which is **outside** the hash. Verified hash-neutral:
`MATCH`, `sha256:c7ade67e…bbd5b2` unchanged.

What was *not* changed, and must not be changed silently: the field name. `ModelChoice` is
inside `result`, which is inside `resultHash`. Renaming `isConservative` to something honest
(`mayUnderstateIl`) would invalidate every stored receipt — for a word.

**There is a real cost to leaving it.** The name is public surface: it appears in
`SimulateOutput`, in the browser, in tests, and in `core/format/assumptions.ts`'s own input
type. A future contributor reading `isConservative` will reasonably assume it means "safe".
The docstrings defend against that today, and docstrings are exactly what gets skipped.

### 2.3 `reason` is a hashed string nobody sees

I grepped the entire repository for consumers. `ModelChoice.reason` is read in exactly two
places:

- `tests/unit/engine/il/select-model.test.ts:30,85` — asserts it is non-empty and matches
  `/understates/`.
- Nothing in `app/`, `core/format/`, `application/` or `scripts/` reads it.

So the field costs a hash, carries no information to the user, and — because it is a string
inside `result` — **moves every receipt if anyone ever edits the wording**. That is a
liability with no benefit: a docstring change becomes a breaking change.

### 2.4 What must be visible to the user

The user must be able to see, on the result screen, all three of:

1. **Which model ran.** Already shown: `MODEL_LABEL = { cp: "CP model", clmm: "CLMM model" }`
   in the IL assumption line.
2. **Whether the figure may understate IL.** Already shown, via `UNDERSTATEMENT_CAVEAT`.
3. **Which engine version produced it.** **Not shown.** The receipt carries it, the verifier
   prints it, the result page does not.

Item 3 is the gap. A user holding a screenshot cannot tell whether it came from `1.0.0` or
`1.1.0`, and after a bump those two produce different numbers for the same inputs.

### 2.5 What happens to old receipts on a model change

The hash covers `engineVersion`, so a version bump makes every old receipt fail loudly:

```
application/verify-result.ts:109-113
  if (receipt.engineVersion !== deps.engineVersion) {
    notes.push(`Receipt engineVersion ${receipt.engineVersion} differs from this verifier's …`);
  }
```

Measured, on the committed fixture:

| scenario | `entryCost` | `netUsd` | `resultHash` |
|---|---|---|---|
| today (`swapFee` 0.25%, version `1.0.0`) | $1.359501 | $450.535312 | `sha256:c7ade67e…bbd5b2` — **matches fixture** |
| A24 applied, version still `1.0.0` | $1.609501 | $448.535312 | `sha256:37f56624…c50aacf9` — **moved, no version marker** |
| version bumped to `1.1.0`, arithmetic unchanged | $1.359501 | $450.535312 | `sha256:1eff22c7…728540bb` |

Two things follow, and both are important:

1. **A version bump alone moves the hash even if no arithmetic changed.** That is why a bump
   is a claim, not a label: it asserts the arithmetic differs. A cosmetic bump is therefore
   a lie the hash records.
2. **A24 without a bump is the dangerous case.** The hash moves and *nothing distinguishes
   the new receipts from the old* — a `1.0.0` receipt from before the fix and a `1.0.0`
   receipt from after it make different claims under the same version label. This is the
   strongest argument in this document for pairing A24 with the bump.

### 2.6 Versioning strategy

**Recommendation: semantic version, bump the minor on any hash-moving arithmetic change, and
never reuse a version label.**

| change | version move | why |
|---|---|---|
| copy/label change outside `result` | **none** | proven hash-neutral (A5's copy fix) |
| a field removed from `result` (A6) | **minor** | hash moves |
| a formula corrected (A24) | **minor** | hash moves, figures move |
| a new model added, old results unchanged | **minor** | old receipts must stay reproducible |
| canonicalization changed | **major** | old hashes become unverifiable by construction |

The `verify.mjs` tooling needs one addition to make this survivable: a way to pin the version
a receipt was stamped with, so the old fixture stays checkable after the bump. Without it,
bumping the version silently retires the only artifact proving reproducibility.

### 2.7 A6 recommendation

Split A6 into two parts, because they are not the same decision:

| part | what | who decides | recommendation |
|---|---|---|---|
| **A6a** | Delete `ModelChoice.reason` from the hashed result | **engineer** — pure net deletion, zero user-visible change, verified zero consumers | **do it**, but only bundled with A24's bump, never alone |
| **A6b** | Rename `isConservative` → `mayUnderstateIl` | **product owner** — it is a public-surface rename and it costs every receipt | **defer**; the copy fix already removes the misleading claim, and the rename buys clarity at the price of a breaking change |

Do not do A6b as a drive-by. If it is done at all, it should be in the same bump as A24 and
A6a, so one version move pays for all three.

---

## 3. A24 — swap cost model

### 3.1 The formula, and where every term comes from

`core/engine/costs/swap-cost.ts`:

```
cost = sizeUsd · (swapFee · swappedFraction + slippagePct) + gasUsd
```

| term | current source | measured? | honest label |
|---|---|---|---|
| `swapFee` | **`config.costs.swapFee` = 0.25%, a global constant** | no | should be the pool's tier |
| `swappedFraction` | `0.5` manual deposit, `1.0` zap | a product convention | not a measurement |
| `slippagePct` | `min(coefficient · size / tvl, cap)`, `coefficient = 0.5` | **estimated** from `reserve_in_usd` | "slippage estimate" — already says so |
| `gasUsd` | `config.costs.gasUsd` = $0.02 | no — a configured constant | not a measurement |

And the multipliers:

```
entryCost     = cost
exitCost      = cost
rebalanceCost = cost · 2 · rebalanceCount
```

**The defect:** `params.feeTier` — the tier the user chose, the tier that drives the
*revenue* line via `computeFeeBandSeries` — is never read on the cost path. The two lines
describe the same pool at two different fee tiers.

Proof, not inference — same snapshot, same $10,000, same width, only `feeTier` changed from
0.01% to 0.30%:

```
feeTier = 0.0001  →  entryCost = $1.359501   fee.mid = $20.81
feeTier = 0.0030  →  entryCost = $1.359501   fee.mid = $624.16
```

`entryCost` is **byte-identical across a 30× tier change**, while `fee.mid` scales 30×. One
of those two numbers is wrong, and it is the cost.

### 3.2 Pool fee tier versus swap fee paid — they are not the same thing

This distinction is the reason A24 is not simply "read a different variable":

| cost | what it is | source today | measurable? |
|---|---|---|---|
| **Pool fee** | the LP fee the pool charges, e.g. 0.30% | `pool_fee_percentage` (null 100/100 live Solana pools), else `feeTier.dexDefaults[dex]`, else `params.feeTier` | **no** — it is a *chosen* tier |
| **Swap fee** | what a router charges on top | none | **no** |
| **Price impact / slippage** | the move your own trade causes | `reserve_in_usd` → `estimateSlippage` | **estimated**, never quoted |
| **Routing fee** | aggregator/platform fee | none | **no** |
| **Gas** | network fee per transaction | `config.costs.gasUsd` | **no** — configured |
| **Priority fee** | Solana compute-unit price | none in this API | **no** |

The API publishes **no** swap-cost data at all. I re-verified both resources:

- `trades/range` rows carry `block_number, block_timestamp, from_token_address,
  from_token_amount, is_anomalous, kind, price_from_in_currency_token, price_from_in_usd,
  price_to_in_currency_token, price_to_in_usd, to_token_address, to_token_amount,
  tx_from_address, tx_hash, volume_in_usd` — **no fee, cost, slippage, route or impact field**.
- The pool resource's only fee field is `pool_fee_percentage`, **null for 100 of 100** live
  Solana pools sampled across 11 DEXes.

So every cost figure this product prints is a **model output**. The correct change is not
"add fields"; it is to make the model internally consistent and to disclose what it does not
model.

### 3.3 Effect on entry, exit and rebalance — measured, revenue held fixed

My first A24 probe was confounded: I re-ran `simulate` with the tier changed, which moved the
*revenue* line too, and the reported `Δnet` included the revenue difference. The table below
isolates the cost path — the revenue line is held at `params.feeTier`, and only the
`swapFee` argument is substituted, with `slippagePct` recovered from the real run so no other
term changes.

**$10,000, ±10%, 90 days, `includeCosts: true`:**

| pool | tier | `entryCost` before | after | Δentry | total cost before | after | **Δnet** | health | rebalance tax | break-even |
|---|---|---|---|---|---|---|---|---|---|---|
| 13MEx6gj meteora | 0.30% | $30.2669 | $32.7669 | +$2.5000 | $302.67 | $327.67 | **−$25.00** | 73.7→73.0 | 0.227→0.246 | 5→5 |
| 3ucNos4N raydium-clmm | 0.25% | $21.8270 | $21.8270 | $0 | $174.62 | $174.62 | **$0.00** | 73.2→73.2 | 0.026→0.026 | 33→33 |
| Czfq3xZZ orca | 0.30% | $15.1462 | $17.6462 | +$2.5000 | $121.17 | $141.17 | **−$20.00** | 75.4→75.4 | 0.012→0.014 | 8→8 |
| Czfq3xZZ orca | 0.30% | $15.3340 | $17.8340 | +$2.5000 | $122.67 | $142.67 | **−$20.00** | 73.7→73.6 | 0.012→0.014 | 10→10 |
| DPAU7wDy meteora | 0.30% | $34.5100 | $37.0100 | +$2.5000 | $414.12 | $444.12 | **−$30.00** | 60.4→60.4 | 0.595→0.638 | 6→6 |
| FjuBy7jj raydium-clmm | 0.25% | $32.1834 | $32.1834 | $0 | $386.20 | $386.20 | **−$0.00** | 87.5→87.5 | 0.146→0.146 | 35→35 |
| 4sC7TFsm pancake | **null** | — | — | — | — | — | **blocked** | — | — | — |

**$1,000,000, same parameters:**

| pool | tier | Δentry | **Δnet** | netPct before→after |
|---|---|---|---|---|
| 13MEx6gj meteora | 0.30% | +$250.00 | **−$2,500.00** | −43.916% → −44.166% |
| 3ucNos4N raydium-clmm | 0.25% | $0 | **$0.00** | unchanged |
| Czfq3xZZ orca | 0.30% | +$250.00 | **−$2,000.00** | 33.943% → 33.743% |
| Czfq3xZZ orca | 0.30% | +$250.00 | **−$2,000.00** | 29.311% → 29.111% |
| DPAU7wDy meteora | 0.30% | +$250.00 | **−$3,000.00** | −57.971% → −58.271% |
| FjuBy7jj raydium-clmm | 0.25% | $0 | **$0.00** | unchanged |

**Pools at exactly 0.25% are unchanged — which is why this defect survived.** The constant
was set to the most common tier. The error is at both ends: a 0.01% pool is overcharged 25×,
a 1% pool undercharged 4×.

**Note the direction, and note that it is not the basis of the recommendation.** For every
pool above 0.25% the corrected figure is *worse*. A correction that makes the product look
less attractive is the one most worth making, because it cannot be motivated by flattery.
But the reason to make it is that the two lines must agree, not that the new number is
lower.

**Per-tier sensitivity on one pool ($10,000, Orca SOL/USDC):**

| tier | pool-fee term | `entryCost` | total cost | vs 0.25% |
|---|---|---|---|---|
| 0.01% | $0.50 | $1.4150 | $11.3201 | **−$96.00** |
| 0.05% | $2.50 | $3.4150 | $27.3201 | −$80.00 |
| 0.25% | $12.50 | $13.4150 | $107.3201 | $0 — today's constant |
| 0.30% | $15.00 | $15.9150 | $127.3201 | +$20.00 — Orca's recorded tier |
| 1.00% | $50.00 | $50.9150 | $407.3201 | +$300.00 |
| 4.00% | $200.00 | $200.9150 | $1,607.3201 | +$1,500.00 |

At $10,000 on a 0.01% pool with four rebalances the overcharge is $96 against a `fee.mid` of
$5.19 — the cost line is **19× the entire revenue estimate**.

### 3.4 Pools with a null fee tier

`config.feeTier.dexDefaults` covers 5 DEXes. The committed snapshots use 4, and one is
absent:

| dex | in `dexDefaults` | committed snapshots |
|---|---|---|
| orca | 0.003 | 2 |
| meteora | 0.003 | 3 |
| raydium-clmm | 0.0025 | 3 |
| **pancakeswap-v3-solana** | **absent** | **2** |
| raydium | 0.0025 | 0 |
| pumpswap | 0.0025 | 0 |

`snapshot.pool.feeTier` is `null` for both PancakeSwap snapshots *and* for `3ucNos4N` on
2026-12-02. `typicalTier` returns `null` for exactly this case, by design:

> `null` is a real answer: PancakeSwap's tier is pair-specific and no measurement for the
> tracked pool exists, so the product asks the user instead of inventing a number.

**Important finding about the current behaviour:** the configurator already handles this
correctly, and I verified the chain rather than assuming it. `prefillFeeTier` falls through
to `typicalTier("pancakeswap-v3-solana", config)`, which returns `null` because there is no
`dexDefaults` entry; `feeAsPercent(null)` returns `""`; `readSpec` on an empty string returns
`{ value: null, error: "Fee tier is required." }`; and `buildParams` returns `null` while any
field is unreadable. **So the PancakeSwap run is already blocked in the UI today**, before
A24 — the user must type a tier.

That means option A is **not new behaviour for the form**. It is new behaviour for the
*engine and receipt paths*, which have no such gate: `verify.mjs` recomputes from a receipt's
`params`, and a receipt whose `params.feeTier` was typed by hand carries no record of whether
it was typed. Option A is what makes the engine agree with the form.

### 3.5 PancakeSwap: the unresolved-tier decision

With A24 applied and no tier, `params.feeTier` is whatever the user typed — and there is no
guarantee one was typed on the non-UI paths (`verify.mjs`, receipts, tests).

| option | behaviour | measured cost | verdict |
|---|---|---|---|
| **A** | Refuse the run: "this venue's fee tier is unknown; enter it" | requires a tier on 2 snapshots; product never prints a cost it cannot source | **recommended** |
| B | Add `pancakeswap-v3-solana: 0.0005` to `dexDefaults` | one config line, but 0.05% is a *choice*; PancakeSwap v3 on Solana lists **seventeen** tiers from 0.01% to 4% | rejected — invents a number |
| C | Keep 0.25% as a fallback | reintroduces the exact defect for exactly the pools with no data | rejected |

Measured spread across plausible PancakeSwap tiers ($10,000, USDT/USDC, 0 rebalances):

| assumed tier | `entryCost` | vs 0.25% |
|---|---|---|
| 0.01% | $1.4150 | −$12.00 |
| 0.05% (option B) | $3.4150 | −$10.00 |
| 0.25% (option C) | $13.4150 | $0 |
| 1.00% | $50.9150 | +$37.50 |

A 50× spread in the entry cost across tiers the venue actually offers. **Any single number
chosen here would be wrong for most PancakeSwap pools**, which is precisely why option A is
the only one that does not fabricate.

**This is the decision that blocks A24.** Everything else in the change is mechanical.

### 3.6 Risk of one default for every DEX

The current constant is a single number for all venues. Option B would replace it with a
*per-DEX* default, which is better but still a default. The risk is structural:

- Raydium CLMM publishes **four** tiers (0.01%, 0.05%, 0.25%, 1%) bound to an `AmmConfig`
  chosen at pool creation.
- Orca publishes tiers from 0.01% to 2% and states each tier for a pair is a **separate pool**.
- PancakeSwap v3 on Solana lists **seventeen** tiers from 0.01% to 4%.

So there is no such thing as "the DEX default" for a concentrated pool. The product already
says this correctly — `FEE_SOURCE_CLAIM["dex-default"]` reads *"a typical tier for this venue,
not your pool's tier"*. A24 must not weaken that. It makes the cost line use the *same*
chosen tier as the revenue line; it does **not** make that tier measured.

### 3.7 A24 recommendation

**Recommendation: change one argument, disclose the rest, and bump the minor version.**

```diff
 core/engine/simulate.ts
 const swapCost = computeSwapCost({
   sizeUsd: params.size,
-  swapFee: input.config.costs.swapFee,
+  swapFee: params.feeTier,
   slippagePct,
   gasUsd: params.gasUsd,
   swappedFraction: params.swappedFraction,
 });
```

Then delete `config.costs.swapFee` and its `CostsConfig` field, because a constant that
duplicates a parameter is a second definition waiting to disagree with the first.

The assumption line should split the cost into **pool fee**, **slippage estimate** and
**gas**, and state that routing and priority fees are **not modelled**.

---

## 4. Cross-impact dependency matrix

This is the part that decides whether a change ships cleanly or leaves a component behind.
Every consumer below was located by grep, not recalled.

### 4.1 A24 — cost path (`entryCost`, `exitCost`, `rebalanceCost`, `netUsd`)

| consumer | file | what it does with the value | affected? |
|---|---|---|---|
| summary assembly | `core/engine/assemble-summary.ts:44,48` | `totalCosts`, `netUsd`, `netPct` | **yes** — direct |
| break-even threshold | `core/engine/assemble-summary.ts:73-76` | `\|IL\| + entryCost + exitCost` | **yes** — direct |
| position health | `core/engine/score/position-health.ts:56,59,61` | `feeCoversCost` and `costRatio` components | **yes** — measured 73.7→73.0 |
| verdict risks | `core/verdict/risks.ts:82,101,149` | `lostMoney`, `feesNeverCoveredCosts`, `slowCostThreshold` | **text unchanged on all 6 pools tested**, but the *inputs* move, so it must be re-measured, not assumed |
| rebalance tax | `core/engine/resolution/rebalance-tax.ts:66-74` | `rebalanceCost / fee.mid` | **yes** — measured 0.227→0.246 |
| resolution gap | `core/engine/resolution/resolution-gap.ts:96,98` | `rebalanceCost`, `netUsd` per arm | **yes** |
| stability | `core/engine/stability/stability-row.ts:68` | `netUsd > 0` decides survival | **yes** — up to **−4.31pp** |
| rolling outcomes | `core/engine/rolling/outcomes.ts:107-108` | `netUsd`, `netPct` per entry | **yes** |
| rolling percentiles | `core/engine/rolling/percentiles.ts:34,50` | distribution over those nets | **yes** — winRate up to **−3.73pp** |
| venue comparison | `application/compare-venues.ts:183-184` | `netUsd`, `healthTotal` per venue | **yes** |
| diagnose | `application/diagnose-position.ts:46` | cost fields | **yes** |
| assumption lines | `core/format/assumptions.ts:82-84,187-190` | `netAssumption` prints entry/exit | **yes** — the number printed moves |
| summary lines | `core/format/summary-lines.ts:76-79` | cost threshold sum | **yes** |
| rebalance-tax copy | `core/format/rebalance-tax-copy.ts:55` | the ratio's band | **yes** |
| resolution-gap copy | `core/format/resolution-gap-copy.ts:115-116` | `netUsd` per arm | **yes** |
| rolling claim | `core/format/rolling-claim.ts:59,79` | win rate | **yes** |
| methodology formula | `app/src/pages/methodology/formula-fee.ts:49-52` | publishes `swapFee` in the formula | **yes** — text must change |
| judge-lab check 4 | `app/src/pages/judge-lab/check-fee.ts:108-112` | searches widths where costs flip the sign | **yes** — the flip width can move |
| result figures | `app/src/pages/result/result-figures.ts:102,128,168-178` | net, cost, threshold display | **yes** |
| receipt | `application/build-receipt.ts` | hashes `result` | **yes — `resultHash` moves** |
| verify | `application/verify-result.ts` | recomputes and compares | **yes** — old receipts fail unless version-pinned |
| integration literals | `tests/integration/audit-fee.test.ts` | pins `entryCost`/`netUsd` literals | **yes** — must be re-measured, explained, not re-baselined |
| methodology doc | `docs/methodology.md` §3.6 | states the defect as known-and-unfixed | **yes** — must be rewritten |

**Measured Stability impact** (survival share, costs included, 7/14/30-day windows):

| pool | tier | ±1% | ±5% | ±10% | ±20% | ±50% |
|---|---|---|---|---|---|---|
| Czfq3xZZ orca | 0.30% | −1.99pp | −0.17pp | −0.17pp | −0.17pp | 0.00pp |
| 3ucNos4N raydium-clmm | 0.25% | 0.00pp | 0.00pp | 0.00pp | 0.00pp | 0.00pp |
| 13MEx6gj meteora | 0.30% | 0.00pp | **−4.31pp** | −1.81pp | −0.45pp | 0.00pp |
| DPAU7wDy meteora | 0.30% | 0.00pp | −2.05pp | **−4.10pp** | −1.03pp | −0.26pp |

**Measured Rolling impact** (30-day horizon):

| pool | winRate | median | p5 | worst |
|---|---|---|---|---|
| Czfq3xZZ orca | 0.00pp | −$15.00 | −$10.00 | −$10.00 |
| 3ucNos4N raydium-clmm | 0.00pp | $0.00 | $0.00 | $0.00 |
| 13MEx6gj meteora | **−3.73pp** | −$12.45 | −$24.75 | −$10.00 |
| DPAU7wDy meteora | **−2.56pp** | −$22.90 | −$18.00 | −$25.00 |

Both features are **materially affected**, and neither is visible from the result page. That
is the dependency the matrix exists to catch.

### 4.2 A5 — model choice (`ilPct`, `ilUsd`, `model`, `isConservative`)

| consumer | file | affected? |
|---|---|---|
| summary | `core/engine/assemble-summary.ts:43` | **yes** — `grossNet` uses `\|ilUsd\|` |
| break-even | `assemble-summary.ts:75` | **yes** — threshold includes `\|ilUsd\|` |
| position health | `score/position-health.ts:60` | **yes** — `drawdown` component reads `ilPct` |
| verdict risks | `core/verdict/risks.ts:82` | **yes** — `lostMoney` reads `netUsd` |
| daily rows | `core/engine/series.ts` via `buildDailyRows` | **yes** — per-day `ilPct` |
| IL assumption line | `core/format/assumptions.ts:150-158` | **yes** — model label and caveat |
| result figures | `app/src/pages/result/result-figures.ts` | **yes** |
| receipt | `application/build-receipt.ts` | **yes if the fallback changes** — `result` contains `model` |
| methodology §3.1/3.2 | `docs/methodology.md:64-126` | only if the default changes |

A5's impact is *conditional*: if the fallback stays CP and only the classification is fixed
per-pool, then only the two Meteora pools move. If the default changes, every `unknown` venue
moves.

### 4.3 A6 — semantics (`ModelChoice`, `engineVersion`)

| consumer | file | affected by `reason` deletion? | by rename? |
|---|---|---|---|
| IL assumption line | `core/format/assumptions.ts:150` | no — reads `model` and `isConservative` only | **yes** — input type |
| assumption-line builder | `core/format/assumption-lines.ts:15,154` | no | **yes** |
| simulate output type | `core/types/simulate-io.ts:116` | **yes** — type shape | **yes** |
| receipt | `application/build-receipt.ts` | **yes — hash moves** | **yes — hash moves** |
| verify | `application/verify-result.ts:109` | no | no |
| judge-lab hash check | `app/src/pages/judge-lab/check-hash.ts:90,129` | **yes** | **yes** |
| verify script | `scripts/verify.mjs:225`, `scripts/lib/verify-report.mjs:50` | no | no |
| 7 app test fixtures | `tests/unit/app/result/*.test.tsx` | **yes** — they construct `reason: "ok"` | **yes** |
| select-model tests | `tests/unit/engine/il/select-model.test.ts` | **yes** — asserts on `reason` | **yes** |

### 4.4 Components that must not be forgotten

- **`tests/integration/audit-fee.test.ts`** pins three stale literals already refreshed with
  named causes in Phase 1. A24 will move them again, and each delta must be explained by the
  tier difference, not accepted because it changed.
- **`scripts/verify.mjs`** and **`scripts/lib/verify-report.mjs`** both compare
  `receipt.engineVersion` against `config.version`. A bump retires the current fixture
  unless a version-pin flag is added.
- **`docs/methodology.md` §3.6** currently documents the defect as *confirmed, quantified and
  not yet fixed*. Shipping A24 without rewriting it leaves the documentation asserting a bug
  that no longer exists — a different kind of false claim.
- **`app/src/pages/methodology/formula-fee.ts:49-52`** publishes
  `swapCost = size · (swapFee · swappedFraction + slippagePct) + gasUsd` to the user. After
  A24 the symbol `swapFee` means the pool's tier, and the page must say so.

---

## 5. Decisions requiring the product owner

### 5.1 Engineer-decidable (technical, no product judgement)

| # | decision | recommendation | why it is technical |
|---|---|---|---|
| E1 | Delete `ModelChoice.reason` | **yes** | zero consumers, net deletion, no user-visible change |
| E2 | `swapFee` ← `params.feeTier` | **yes** | the two lines must agree; this is a correctness fix |
| E3 | Delete `config.costs.swapFee` | **yes** | a duplicate definition is a bug waiting to happen |
| E4 | Bump `config.version` to `1.1.0` | **yes** | required to distinguish pre- and post-fix receipts |
| E5 | Add a version-pin flag to `verify.mjs` | **yes** | otherwise the existing fixture becomes unverifiable |
| E6 | Keep `receipt-sample.json` as a v1 receipt; add a v1.1.0 fixture | **yes** | never rewrite evidence |
| E7 | Split the cost assumption line into pool fee / slippage / gas | **yes** | disclosure of what is and is not modelled |
| E8 | Resolve the two Meteora pools by explicit per-pool classification | **recommended** | a data fix with a cited source, not a guess |

### 5.2 Product-owner decisions (methodological)

| # | decision | options | recommendation |
|---|---|---|---|
| **P1** | **Unresolved-tier behaviour** (§3.5) | A refuse · B invent 0.05% · C keep 0.25% | **A** |
| **P2** | **Default model for an unknown venue** (§1.7) | CP (today) · CLMM · refuse | **CP, flagged** — CLMM can throw and is wrong for AMMs |
| **P3** | **Rename `isConservative`** (§2.7) | keep · rename in the 1.1.0 bump | **defer** — the copy fix already removes the misleading claim |
| **P4** | **Show `engineVersion` on the result page** (§2.4) | show · do not show | **show** — otherwise a screenshot cannot be dated to an arithmetic |
| **P5** | **Fix the two Meteora pools at all** | re-record · override at read time · leave wrong | **re-record**, if at all; never override (it breaks snapshot self-description) |
| **P6** | **Ship A24 without A6?** | A24 only · A24+A6a · all three | **A24+A6a in one 1.1.0 bump** — one version move pays for both |

### 5.3 The approval sheet

Approve or reject each line independently:

```
[ ] A24   cost line uses params.feeTier; config.costs.swapFee deleted
[ ] P1    unresolved tier -> refuse the run (option A)
[ ] A6a   ModelChoice.reason deleted from the hashed result
[ ] E4    config.version 1.0.0 -> 1.1.0
[ ] E5    verify.mjs --engine <version> pin
[ ] E6    keep receipt-sample.json; add receipt-sample-v110.json
[ ] E7    cost assumption line split into pool fee / slippage / gas
[ ] A6b   isConservative -> mayUnderstateIl        (defer recommended)
[ ] P4    engineVersion shown on the result page
[ ] P5    re-record the two Meteora snapshots      (separate change)
```

**A24 cannot be coded until P1 is answered.** Everything else is mechanical.

---

## 6. What I did not do, and what I am not claiming

**Not done, by the rules of this stage:**

- No source code, formula, `resultHash`, receipt, baseline, fixture, config or documentation
  was changed.
- No migration was written or started.
- Nothing was committed. `HEAD` is still `78600d8`.
- No probe file survives. `git status` is **33 entries** before and after; `npm run verify`
  still reports **MATCH** at `sha256:c7ade67e…bbd5b2`.

**Not claimed:**

- I did not establish what `13MEx6gj` and `DPAU7wDy` actually are. The API exposes no curve,
  tick, bin-step or program-id field, and `meteora` covers both a DLMM and a DAMM product.
  The CLMM column in §1.4 is a *conditional* — "if these are concentrated" — not a finding.
- I did not claim any figure is "more conservative". The A5 recommendation is argued from
  model applicability and failure modes, not from which number is lower. Where a number is
  lower I say so and say why that is not the reason.
- I did not claim the corrected cost is measured. It is still a model output at a *chosen*
  tier; A24 only makes it the *same* chosen tier on both lines.
- I did not claim the PancakeSwap tier can be discovered. It cannot be, from this API, and
  that is why P1 exists.
- I did not claim the verdict text is unaffected by A24 in general. It was unchanged on the
  six pools tested at one width and one size; the *inputs* to every rule move, so it must be
  re-measured after the change rather than assumed stable.

**One correction to my own earlier work, recorded here so it is not lost:** my first A24
probe reported `Δnet` of +$177.90 and +$1,266.39, which contradicted the migration document's
−$20 and −$25. The probe was wrong, not the document: re-running `simulate` with a changed
`feeTier` moves the revenue line as well as the cost line, so the delta was a mix of the two.
The isolated measurement in §3.3 reproduces the document exactly.

**STOP.** Awaiting approval on the sheet in §5.3, one line at a time.
