# Decision package — Phase 3.7: classification decision closure and implementation readiness audit

**Status:** STRICT READ-ONLY. Nothing in this document is approved, and nothing in it is implemented.
No application source, configuration, snapshot, fixture, receipt, baseline, formula, version or hash was
changed while producing it. `config.version` is still `1.0.0`, `HEAD` is still `78600d8`,
`tests/fixtures/receipt-sample.json` still verifies **MATCH** (`sha256:c7ade67e…bbd5b2`), and no commit
was created. A24a is closed and is not reopened. G2/G3 and `gate-facts.ts` are not touched. Stage A,
Stage B and DLMM support are not implemented.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`.
**This task adds exactly one file:** this document. Eight defects in earlier drafts of *this document* were
found and corrected before delivery; all are disclosed in §8.6 rather than quietly fixed.

**Evidence labels used throughout** (the four the brief names):

| label | means |
|---|---|
| **measured** | reproduced from committed artifacts, a read-only probe run this session, or a recomputation against the repo |
| **documented** | stated by an external vendor source, cited, not reproduced here |
| **inferred** | a conclusion drawn from measured/documented facts that does not uniquely determine it |
| **proposed** | a design proposal; no artifact or measurement exists for it yet |

**What this document is.** Phase 3.6 closed the *policy* questions. It left the *mechanism* questions
open: whether `verified-supported` may authorize a receipt when nothing is economically validated;
whether a registry's resolved mechanism can actually bind the model the engine runs; whether the
availability derivation can run in a browser with no RPC; and whether a receipt can say which
classification authorized it. This document answers those six questions and returns a readiness verdict.

**Headline: NOT READY.** Two blockers are structural, not stylistic. §2 measures that **no binding
exists between a registry mechanism and the engine's model** — and the Phase 3.6 schema cannot express
one. §3 measures that Phase 3.6's runtime derivation order, applied as written, would render **every
committed snapshot as a chain-unreachable refusal**, because the browser has no RPC and no RPC
dependency exists to add one to.

---

## 0. The audit in one page

1. **Three separate claims, not one.** *Mechanism identity verified* (we know what the pool is),
   *model implementation available* (a formula exists in the repo), *economic validation completed*
   (the formula's output was checked against realised P&L). The repo has the first two for `clmm` and
   neither for DLMM. It has the third for **nothing**. `verified-supported` means the first two.

2. **`verified-supported` may authorize output and a receipt with `economicallyValidated=false`, but
   only if the receipt's claim is narrowed to what it can support** — "the engine reproduces these
   numbers from this snapshot and these params" — and the IL figure carries a visible non-validation
   line. Passing unit tests is not economic validation and must never be presented as such.

3. **The binding does not exist.** `SimulateInput` has no registry field *(measured)*. The engine calls
   `selectModel(input.pool.type, params.model)`, and `pool.type` is `inferPoolType(dex)` *(measured)*.
   A registry entry declaring `clmm` for SKHY/USDC changes nothing: the engine still runs `cp`,
   producing `ilUsd −51.74` instead of `−806.69` *(measured)*. The Phase 3.6 schema has no field that maps
   `mechanismId → "cp" | "clmm"`, so the binding is not merely unimplemented — it is **inexpressible**.

4. **`params.model` is unguarded.** It is read in exactly two places outside tests *(measured)*: passed
   through by `clampParams`, and passed to `selectModel`. Nothing cross-checks it against `pool.type`,
   the snapshot, or any registry. A receipt asking for the naive `cp` model on a concentrated pool
   verifies **MATCH** *(measured: `sha256:2aa6806f…`)*.

5. **An unclassifiable pool issues a full result and a receipt today.** MU/USDC (`type: "unknown"`)
   produces `ilUsd −57.24`, `netUsd +707.51`, `health.band "safe"`, and a receipt the verifier calls
   **MATCH** at exit 0 *(measured)*. The product's current safety control for this state is: none.

6. **Three availability axes, only one of which is a browser concern.** Historical snapshot
   availability (browser, static file), classification evidence availability (browser, static file),
   live RPC availability (**maintainer only, never the browser**). The app imports zero `@solana`
   packages, reads zero environment variables, and fetches only static `/data/*` paths *(measured)*.

7. **Phase 3.6 §3.4 step 3 must be amended before D5/D6 can be implemented.** "If evidence is missing
   or expired, attempt a live read" is unimplementable in the browser and, applied literally today,
   blackouts all nine snapshots. Evidence acquisition is a **commit-time** act; classification at
   runtime is a **read of committed data**.

8. **A historical receipt and a current classification are different claims.** The fixture verifies
   because verification recomputes a hash from a committed snapshot; it says nothing about whether the
   pool is currently supported. Its MATCH is coupled to `config.version` *(measured: a bump to `1.0.1`
   produces a finding)*, which constrains any later version change.

9. **Seven Phase 3.6 schema contradictions** are named in §5.4, including `mechanisms[…]` vs
   `capabilities[…]` naming, array-vs-map indexing, three overlapping sources of truth for "is this
   supported", and **X7**: the cross-check rule covers `clmm` vs `cp` but is silent on `unknown`, which
   is the type on both Meteora snapshots.

10. **Verdict: NOT READY.** Eight of the twelve D-items are independently ratifiable today; four need a
    named amendment first (D5, D6, D11, D12); five questions (P1–P5) must be answered before any code is
    written. Separately, two **structural** blockers (B1, B2) are not D-items at all — they are false
    premises inside Phase 3.6 that no ratification of D1–D12 repairs. §7 gives the triage, the minimal
    sequence and the acceptance criteria per stage.

---

## 1. Separating mechanism verification from economic validation

### 1.1 Three claims that are routinely collapsed into one word

The product has one phrase — "verified" — doing three jobs. They are different claims with different
evidence, different failure modes, and different user-facing consequences.

| # | claim | question it answers | evidence required | held today for |
|---|---|---|---|---|
| **C1** | **Mechanism identity verified** | *What is this pool, mechanically?* | committed account bytes + committed decode predicate resolving exactly one mechanism | nothing *(measured: 0 of 9 snapshots contain program/layout/selector)* |
| **C2** | **Model implementation available** | *Does this repo contain a formula for that mechanism?* | a file under `core/engine/il/` + a unit test that pins its arithmetic | `clmm` (`concentrated.ts`), `cp` (`constant-product.ts`); **not** DLMM |
| **C3** | **Economic validation completed** | *Does the formula's output match what real LPs actually earned?* | an independent realised-P&L dataset + a published comparison | **nothing** |

`verified-supported` in Phase 3.6 is **C1 ∧ C2**. It is not C3, and Phase 3.6 §3.1 says so. This
document keeps that definition and adds the discipline the definition needs: a claim is only honest if
the surface that shows it cannot be read as claiming C3.

**Measured basis for "C3 is held for nothing":** there is no realised-P&L dataset anywhere in the repo.
The only cross-checks present are internal consistency checks — CP against CLMM on the same candles
(`judge-lab/check-il.ts`), fee estimates against recorded trades (`audit-fee.ts`), the snapshot against
its own hash. Every one of them compares the model to another model or to itself. None compares the
model to a real position's outcome.

### 1.2 Passing unit tests is not economic validation

This is the single sentence the rest of §1 depends on, so it is stated with the measurement that proves
it rather than as an assertion.

**Measured (Phase 3.4/3.6, re-confirmed here):** on the same pool, the same window and the same
parameters, the two "fully tested" IL models disagree by a factor of **15.07×** (MU/USDC) and
**15.59×** (SKHY/USDC). Both models pass their unit tests. Both are internally consistent. Both are
"available" under C2. At most one of them can be economically right, and the test suite cannot tell you
which — because a unit test pins that the formula computes what its author intended, not that the
intention matches the market.

Concretely: `tests/unit/engine/il/constant-product.test.ts` asserts the symmetry property
`IL(k) = IL(1/k)` *(measured: the `symmetry` describe block at line 36 pins
`constantProductIl(ENTRY, ENTRY * 2) === constantProductIl(ENTRY, ENTRY / 2)`)*. That is a true
statement about the formula. It is not evidence that a real constant-product LP lost exactly that
much. The same holds for the concentrated formula's boundary cases. **A green test suite is evidence of
C2 and never of C3.**

### 1.3 May `verified-supported` authorize full output and a receipt when `economicallyValidated=false`?

**Yes — but only under three conditions, and the current design satisfies none of them.**

The question is not "is the number right" (it is not claimed to be) but "what does the artefact the
user takes away assert". A receipt asserts something. If that something is *"the engine reproduces
these numbers from this snapshot and these params"*, the claim is true and useful today. If a reader
takes it as *"these numbers are correct"*, the claim is false.

| condition | why it is required | satisfied today? |
|---|---|---|
| **R1 — The receipt's claim is narrowed in words, next to the hash** | a `MATCH` line is read as an endorsement; the receipt must say what it does and does not attest | **no** — `verify.mjs` prints `MATCH` and nothing about model adequacy *(measured)* |
| **R2 — The IL figure carries a visible non-validation line at the point of display** | the assumption line is the product's existing mechanism for exactly this; it currently says nothing about C3 | **no** — `ilAssumption` names the model and `may understate IL`, not "not validated" *(measured)* |
| **R3 — No surface presents C1∧C2 as C3** | a `safe` band, a 99% `robustWidthPct` and a 32.1% win rate beside a "verified" badge is a C3 claim made by composition | **no** — no classification code exists at all *(measured: 0 matches for `verified-supported`/`modelAvailable` in `core/`, `adapters/`, `application/`, `app/`)* |

**Inferred conclusion:** authorizing output and a receipt at `economicallyValidated=false` is
defensible, and is strictly better than today's unlabelled `cp`-fallback receipt. It becomes
indefensible the moment the receipt or the result screen uses the word "verified" without the
qualifier, because a reader will supply the missing C3 themselves.

### 1.4 Precise user-facing terminology

Words matter more here than anywhere else in the product, because the difference between C2 and C3 is
invisible in the numbers. The following strings are **proposed**; none is implemented.

**Terminology to adopt**

| where | wording | asserts |
|---|---|---|
| classification badge, supported state | `Mechanism verified` | C1 |
| classification badge, unsupported state | `Mechanism verified · no model` | C1, not C2 |
| classification badge, unresolved state | `Mechanism not verified` | not C1 |
| IL assumption line, always | `formula, not validated against realised P&L` | not C3 |
| receipt header, supported state | `Reproducible result · mechanism verified · model not economically validated` | C1, C2, not C3 |
| receipt header, legacy receipt | `Reproducible result · classification not recorded in this receipt` | recomputation only |

**Words to forbid on every surface**

| forbidden | why |
|---|---|
| `verified` unqualified | reads as C3 |
| `validated model` | reads as C3; Phase 3.6 already renamed `validated` → `modelAvailable` for this reason |
| `accurate`, `correct`, `proven` | C3 claims with no C3 evidence |
| `safe` as a summary of the model | the band word is a score bucket, not a validation verdict |
| `economically validated` in any affirmative construction | it is false for every mechanism today |

**Why `Mechanism verified` and not `Pool verified`.** The claim's subject is the pool's *mechanism*, not
the pool's economics and not the user's position. `Pool verified` would be read as "this pool is a good
place to put money", which the product has never claimed and cannot support.

### 1.5 The disclosure that must travel with the IL figure

Proposed, as an addition to `core/format/assumptions.ts` (not implemented):

```
IL · concentrated-liquidity model · entry $72.38 · formula, not validated against realised P&L
```

This is a *second* sentence beside the existing `may understate IL` caveat, and the two are not
interchangeable:

- `may understate IL` is a statement about **model fit** — the chosen curve may be the wrong shape for
  this pool. It is true only when `isConservative` is set.
- `formula, not validated against realised P&L` is a statement about **evidentiary status** — no
  realised-P&L comparison exists for any model. It is true always, including on the best-supported pool.

Phase 3.6 §5.8 correctly refuses to let a caveat substitute for withholding. The converse also holds and
is added here: **withholding is not a substitute for disclosure on the states that do render.** A
`verified-supported` result that renders IL with no C3 disclosure is making the C3 claim by silence.

---

## 2. Proving classification-to-engine model binding

### 2.1 The path, audited end to end

The brief names the path `registry mechanism → classification result → engine model selection →
simulation output → UI rendering`. Measured against the current source, **the first two links do not
exist and the third is not connected to them**.

| link | exists? | evidence |
|---|---|---|
| registry mechanism | **no** | no registry file, no registry type, no loader *(measured: 0 matches for `mechanismId`/`modelAvailable`/`verified-supported` in `core/`, `adapters/`, `application/`, `app/`)* |
| classification result | **no** | same |
| engine model selection | **yes** | `selectModel(input.pool.type, params.model)` — `core/engine/simulate.ts:64` |
| simulation output | **yes** | `output.model` carries `{model, isConservative, reason}` |
| UI rendering | **yes** | `assumption-lines.ts:153-154` reads `output.model.model` / `.isConservative` |

The engine's only classification input is `pool.type`, a field on `PoolMeta` that the snapshot records
and that was produced at record time by `inferPoolType(dex)` (`adapters/coingecko/mappers/pool.ts:111`).
**`pool.type` is a DEX-id lookup, not a mechanism reading.** Phase 3.5 §1.3 already established this;
§2.2 measures what it costs.

### 2.2 Measured: a registry claim cannot reach the engine

**Probe `p37-binding.mjs`, run outside the repo, read-only.** The pool is SKHY/USDC
(`DPAU7wDy…/2026-12-04`), whose snapshot records `dex: "meteora"`, `type: "unknown"` *(measured)*.

```
snapshot.pool.type        = unknown
engine model (as stored)  = cp
engine model (forced clmm)= clmm
ilUsd stored              = -51.73951077203087
ilUsd forced-clmm         = -806.6927118789368
```

The middle two lines are the finding. Writing `clmm` into a registry entry, into a capability record, or
into a classification result changes **nothing**, because `SimulateInput` has no field to carry it:

```
SimulateInput keys = pool, candles, params, config, now, resultId
any registry input? = no
```

`pool.type` is the only mechanism input the engine has, and it comes from the snapshot. Therefore:

> **Measured:** under the current architecture, a `verified-supported` classification for a pool whose
> snapshot records `type: "unknown"` would gate the UI into rendering a `clmm`-shaped result while the
> engine computed `cp`. The two figures differ by 15.6× on IL. The classification would be correct and
> the number would be wrong — which is exactly the A5 failure, with a new provenance story attached.

### 2.3 The Phase 3.6 schema cannot express the binding

This is stronger than "the binding is unimplemented". Phase 3.6 §2.3 defines:

```
capabilities: {
  mechanismId: string
  modelAvailable: boolean
  formulaPath: string | null
  economicallyValidated: false
  sources: EvidenceSource[]
}[]
```

There is **no `model` field**. Phase 3.5 §2.2 had one — `model: "cp" | "clmm" | null` — and Phase 3.6
replaced it with `modelAvailable` + `formulaPath`. That replacement lost the only field that could have
said *"this mechanism must run the `clmm` curve"*. A capability record today can say *"a formula exists"*
but not *"this is the formula"*.

**Inferred:** the Phase 3.6 registry as specified can classify a pool and can withhold figures, but it
cannot bind the model. To satisfy §2 it must regain a mapping from `mechanismId` to the engine's
`RequestedModel`, and that mapping must be checked, not assumed.

### 2.4 Measured: `params.model` is a free field

`params.model` is read in exactly two places outside tests:

- `core/engine/clamp-params.ts:46` — `model: params.model` (pass-through, no validation)
- `core/engine/simulate.ts:64` — passed to `selectModel`

Nothing cross-checks it against `pool.type`, the snapshot, or anything else. The consequence, measured:

```
fixture snapshot.pool.type = clmm
receipt with model=clmm    = sha256:c7ade67e…bbd5b2   (== stored fixture, MATCH)
receipt with model=cp      = sha256:2aa6806f…2f7261
```

A forged receipt that asks for the naive constant-product curve on a concentrated pool was written
outside the repo and verified:

```
receipt          p37-forged-naive (3ucNos4N…/2026-12-02)
engine        1.0.0 (verifier 1.0.0)
resultHash    stored   sha256:2aa6806fa79365037d98badedbb22e75bb4b66bb1bb17970ed8d5ef72c2f7261
              computed sha256:2aa6806fa79365037d98badedbb22e75bb4b66bb1bb17970ed8d5ef72c2f7261
MATCH
EXIT=0
```

**Measured:** the verifier calls a deliberately wrong-model receipt `MATCH`. It is not a verifier bug —
`resultHash` is a content hash and the content is self-consistent. It is a **scope** fact that must be
stated: `MATCH` means "the engine reproduces this", never "this model was the right one".

The app's own paths are safer than the receipt format, because the model is derived rather than typed:
`resultParams` calls `modelFor(poolType)` and `modelFor` is `poolType === "clmm" ? "clmm" : "cp"`
(`app/src/pages/configurator/param-fields.ts:250`). But that is a **UI convention**, not a control. A
hand-edited link cannot set `model` (`FIELD_ORDER` has no `model` key), yet `runSimulation` accepts any
`SimParams` from any caller — including `judge-lab`, `compare-venues`, `compute-resolution-gap` and
`verify-result`, all of which pass a `SimParams` straight through *(measured)*.

### 2.5 Measured: an unresolved pool produces a full result and a receipt today

**Probe `p37-unresolved.mjs`, receipt written outside the repo.**

```
snapshot.pool.dex      = meteora
snapshot.pool.type     = unknown
output.model.model     = cp
output.model.reason    = Pool type unknown; constant-product model used as a conservative estimate.
summary.ilUsd          = -57.240881664131216
summary.netUsd         = 707.5133277988446
health.band            = safe
resultHash             = sha256:a1eb4b59…ae119f
```

and `node scripts/verify.mjs` on it:

```
resultHash    stored   sha256:a1eb4b59ead47ea2852a9713d93678f6e4fbaaedc90055591db6427520ae119f
              computed sha256:a1eb4b59ead47ea2852a9713d93678f6e4fbaaedc90055591db6427520ae119f
MATCH
EXIT=0
```

This is the A5 defect **plus** a receipt, and it is the state Phase 3.6 §5.10 says must never render
(*"A receipt for any non-supported state"*, item 2). It occurs today because no control exists at any
layer. The `reason` string is present and truthful; it is also invisible unless rendered, and the
receipt does not carry it.

### 2.6 The four acceptance tests the brief requires

Each is stated as a test that must fail on the current tree. None is implemented.

**T1 — A supported mechanism cannot silently execute another model.**

The naive form of this test is too weak and would pass today. `selectModel` honours `requested` in two of
its three branches — a `clmm` pool returns whatever was requested, and a `cp` pool returns `cp` either
way — so on a pool the snapshot already types correctly, asserting
`selectModel(pool.type, capability.engineModel).model === capability.engineModel` proves only that the
function honours its own argument. The test must assert the **input wiring**, not the function:

```
for every registry entry whose classification is verified-supported:
  # (a) the wiring: the model the engine ran came from the registry, not from params
  run simulate() through the product's own use case (runSimulation), not by hand
  assert the SimulateInput the engine received carried the registry's engineModel
  assert output.model.model === capability.engineModel
  # (b) the adversarial case: a params.model that disagrees with the registry
  run simulate() with params.model = the OTHER model
  assert it is refused, OR output.model.model === capability.engineModel
  # (c) the `unknown` snapshot, which is where the current code actually breaks
  run simulate() with pool.type === "unknown" and a capability declaring engineModel = "clmm"
  assert output.model.model === "clmm"     # FAILS today: selectModel forces "cp"
```

Part (c) is the one that fails on the current tree for a real reason rather than a tautology: with
`pool.type === "unknown"`, `selectModel` returns `cp` before it ever looks at the request
*(measured: `p37-binding.mjs`, `ilUsd −51.74` vs `−806.69`)*. That is the assertion that has teeth.

**The gap part (c) exposes, stated exactly.** Phase 3.6 §3.4 step 6 downgrades to `unresolved` when
`snapshot.pool.type` "conflicts with the resolved mechanism family (`clmm` vs `cp`)". `unknown` is neither
of those two values, so the rule **does not say what happens** when a resolved mechanism meets an
`unknown` snapshot. Two readings:

- *Reading 1 — `unknown` is an absence, not a conflict.* MU/USDC and SKHY/USDC (`type: "unknown"`) could
  be classified `verified-unsupported` for DLMM today, and `verified-supported` the moment a DLMM model
  lands — while the engine keeps forcing `cp`, because nothing changed `pool.type`. That is **A5
  surviving the entire remediation**, wearing a verified badge.
- *Reading 2 — `unknown` is a conflict.* Then no pool whose snapshot says `unknown` can ever be
  `verified-*`, even after its bytes are committed and decoded — which makes the registry unable to
  rehabilitate exactly the two pools it exists for.

Only reading 2 is safe, and it must be written down. This is recorded as **X7** in §5.4.

**The consequence is not a registry-only fix, and that is measured.** `pool.type` sits inside
`snapshotHash`, so reclassifying the snapshot changes the hash:

```
13MEx6gj…/2026-12-04, stored canonicalHash  sha256:edb4524b…8d32
  recomputed as committed                    sha256:edb4524b…8d32   (matches)
  recomputed with pool.type "unknown"→"clmm" sha256:4be7b60c…93f5   (differs)
```

*(measured this session, recomputing `snapshotHashPayload` with the repo's own digest.)* So either the
snapshots are re-recorded, or the resolved model is passed into the engine. Both are P1 (§7.4), and
neither is available under a "presentation-only gating" design.

**T2 — An unresolved mechanism cannot issue a normal LP simulation.**

```
assert buildReceipt({ …, classification: "unresolved" }) throws, naming the reason
assert the result surface for "unresolved" contains no ResultFigure with key in
  {il, net, hodl, threshold} and no receipt footer
```

Today this fails on the first line: `buildReceipt` takes no classification and succeeds (measured above,
`a1eb4b59…`).

**T3 — A mismatch blocks IL-derived output.**

```
given a pool where registry mechanism family ≠ snapshot.pool.type family:
  assert classification === "unresolved" (Phase 3.6 §3.4 step 6)
  assert all 8 IL-derived fields are withheld
  assert all 5 indirect surfaces are withheld (risk money rules, cost-threshold line,
         resolution Net, diagnosis panel, venue Net)
  assert the health band is withheld
```

The test must enumerate the withheld set from one derivation, so that adding a ninth IL-derived field
without gating it fails a test rather than shipping.

**T4 — UI gating is not the only safety control.**

Three independent controls, each sufficient to prevent the wrong artefact:

| control | layer | what it prevents |
|---|---|---|
| **C-a** `buildReceipt` refuses unless `classification === "verified-supported"` | `application/` | the receipt exists at all |
| **C-b** `runSimulation` returns a refusal value for non-supported states | `application/` | the output reaches the card as a normal result |
| **C-c** a `check-guards` rule forbids constructing an IL `ResultFigure` without a classification input | build | a future render path bypasses both |

Today there are **zero** controls at all three layers. A design that gates only in `app/src` fails T4 by
construction, because `judge-lab`, `compare-venues` and the verifier all call `simulate` without passing
through the render layer.

### 2.7 Why the binding must be checked, not declared

The tempting shortcut is to add `capabilities[mechanismId].engineModel = "clmm"` and trust it. That
converts a silent `cp` fallback into a silent `clmm` assumption — the same class of error, one level up,
and with a better-sounding justification. The binding must be **executable**: a test that runs
`simulate()` with the registry's declared model and asserts the output's own `model.model` matches. A
declared mapping that nothing executes is a comment with a type.

---

## 3. Separating data availability from evidence availability

### 3.1 Three axes, not one

Phase 3.6 §3.2 defines one availability axis with five states and places a live RPC read inside the
runtime derivation (§3.4 step 3). Measured against the architecture, that conflates three unrelated
things.

| axis | question | who evaluates it | where it runs | today |
|---|---|---|---|---|
| **H — historical snapshot availability** | can this build read the committed candle file for this pool and date? | the browser | static `fetch("/data/snapshots/…")` | **exists** — `app/src/state/snapshot-store.ts` |
| **E — classification evidence availability** | is there a committed, non-expired, offline-reproducible registry entry for this pool? | the browser | static `fetch("/data/registry/…")` (proposed) | **does not exist** |
| **R — live RPC availability** | can a fresh `getAccountInfo` be obtained right now? | the maintainer | `scripts/`, offline from the browser's perspective | **does not exist for this purpose** |

### 3.2 Measured: the browser has no RPC path, and no place to put one

| check | result |
|---|---|
| `@solana` imports anywhere under `app/` | **0** *(measured)* |
| `import.meta.env` / `VITE_*` usage under `app/` | **0** *(measured)* |
| every `fetch` in `app/src` | 8 sites, all static `/data/*` paths *(measured)* |
| `adapters/solana/rpc.ts` `readMemo` call sites in the whole repo | **0** — the function has no consumer *(measured)* |
| `adapters/solana/memo.ts` consumers | `scripts/stamp.mjs` (the writer) plus one unit test; no `app/` consumer *(measured)* |
| `package.json` runtime deps | `@solana/spl-memo`, `@solana/web3.js`, `bs58`, `react`, `react-dom` — the SDK is present but unimported by the bundle |

So the browser's data source is, and is designed to be, **committed JSON over static paths**. Phase 3.5
§2.1 states the reason the product works at all: a judge can read the same file the app read. Introducing
a runtime RPC call would make the app's behaviour depend on a network the judge may not have, and on a
provider whose rate limits Phase 3.4 measured producing false negatives.

### 3.3 Measured: Phase 3.6's derivation order would blackout the product

Phase 3.6 §3.4, applied as written, today:

1. Load the committed snapshot → succeeds for all 9 files.
2. Resolve evidence → **fails for all 9**, because no registry exists and no snapshot records
   program/layout/selector *(measured: 0 of 9)*.
3. *"If evidence is missing or expired, attempt a live read"* → in the browser, there is nothing to
   attempt. If the read were implemented, it would fail (no endpoint, no key in the bundle).
4. Availability becomes `retryable-unreachable`.
5. §5.6 says: *"refusal + retry — the chain could not be reached; try again"*, **no figure**.

**Inferred consequence:** every pool, every snapshot, every screen would render a chain-unreachable
refusal. The offline demo — the product's entire trust argument — would be destroyed by a policy step
that was written for a maintainer's workstation and placed in the browser's render path.

This is not a hypothetical. It follows from the measured facts in §3.2 and the 0-of-9 measurement in
Phase 3.6 §1.5, and it is the second structural blocker.

### 3.4 The amendment: evidence acquisition is commit-time, classification is read-time

**Proposed amendment to Phase 3.6 §3.4 and §3.5.** Stated as an amendment so it is not a silent change.

| Phase 3.6 says | amended to |
|---|---|
| Step 3: "if evidence is missing or expired, **attempt a live read**" | Step 3: "if the committed registry has no entry, the classification is `unresolved` and the run continues with research figures. **No live read occurs at runtime.**" |
| `retryable-unreachable` is a runtime availability state shown to the user | `retryable-unreachable` is a **registry-maintenance** outcome recorded by the maintainer when a refresh fails. It never reaches the user as a chain error. |
| Availability is computed at runtime from a read | Availability is computed at **commit time** and stored in the registry entry as data the browser reads |

The state names stay exactly as Phase 3.6 defines them. What moves is **where they are decided**. This
is the distinction the brief asks for: *evidence acquisition by a maintainer* versus *runtime
user-facing classification*.

The resulting runtime derivation is three steps, all offline:

1. **H** — load the snapshot; if it is missing or unparseable, that is a local page error (already
   implemented: `snapshot-store.ts` has `empty`/`error` states with reasons).
2. **E** — read the committed registry entry for `(network, poolAddress)`. Absent, expired, or
   `externalEvidenceReproducible: false` → `unresolved`. Present and reproducible → classification is
   derived from it.
3. **Render** per Phase 3.6 §5.5.

**R never appears.** A maintainer who cannot reach the chain records that in the registry as
`lastRefresh: { status: "retryable-unreachable", observedAt }`; the browser shows `unresolved` with
reason `evidence-refresh-failed`, which is a data-gap statement and not a chain statement. This keeps
Phase 3.6 §3.5's rule intact — *no RPC failure becomes a classification result* — while removing RPC
from the render path entirely.

### 3.5 What may remain visible when RPC is unreachable but the snapshot is usable

**Everything the snapshot supports, which is the entire product.** Measured, the app never needed RPC for
a result: `runSimulation` reads a snapshot, asserts its hash, simulates and builds a receipt, with no
network call. So:

| output | visible when RPC is unreachable? | why |
|---|---|---|
| historical snapshot, all figures derived from it | **yes** | no RPC in the path *(measured)* |
| model-independent figures (the 14 of Phase 3.6 §5.5) | **yes** | derived from committed candles |
| IL-derived figures | **only if E says supported** | gated by classification, not by RPC |
| receipt | **only if E says supported** | same |
| a chain-error message | **never** | the user is not making a chain call |

**Inferred:** RPC availability and classification availability are not merely separable — in this
architecture RPC availability is *irrelevant to the user*. The only reason it appears in Phase 3.6 at all
is that the evidence artifact has to come from somewhere, and that somewhere is a maintainer's read.

### 3.6 Recommended offline-first approach

It invents nothing. It uses the pattern every other data source in the app already uses.

| step | mechanism | exists today? |
|---|---|---|
| maintainer records `getAccountInfo` | `scripts/` tool, run outside the browser, output committed | **no** — `scripts/stamp.mjs` is the closest pattern and is never run |
| registry file committed | `data/registry/registry.json`, static path | **no** — but `data/basis/index.json` is the identical pattern *(measured)* |
| browser loads registry | `fetch("/data/registry/registry.json")`, cached once per page load | **no** — but `basis-index-store.ts` is the identical pattern *(measured)* |
| classification derived | pure function over snapshot + registry | **no** |
| figures gated | render-layer withheld kind | **no** |

**What must not be built:** a browser RPC client, a serverless function that proxies one, an environment
variable holding a key, or a "try again" button that implies the user can trigger a chain read. Each of
those adds a network dependency the product's trust story exists to avoid, and each makes the judge's
offline verification path conditional.

---

## 4. Historical receipt compatibility

### 4.1 Three different claims

| claim | question | depends on | held today |
|---|---|---|---|
| **V — historical receipt verification** | does the engine still reproduce this receipt's hash from the committed snapshot and params? | snapshot bytes + `params` + **the engine build on disk** (the receipt's `engineVersion` is copied as a label, not selected for) | **yes** for the fixture *(measured: MATCH)* — but only because the engine has not changed since the receipt was written |
| **N — new receipt issuance** | may this run emit a receipt at all? | classification == `verified-supported` | **no pool qualifies** *(Phase 3.6 §1.7)* |
| **S — current classification status** | is this pool's mechanism verified *now*? | committed evidence | **`unresolved`** for all six *(Phase 3.6 §4.1)* |

These are independent. V is a statement about arithmetic and committed data. S is a statement about
evidence. N is the policy that connects them. Conflating them in either direction is an error:

- Gating V on S would break every historical receipt the moment a registry entry expired, which is a
  regression with no benefit — the hash still reproduces or it does not.
- Gating S on V would let a matching hash imply a supported mechanism, which §2.4 measured to be false.

**One dependency V does have, measured, and it is not on classification.** V is conditional on the
engine build being unchanged: `scripts/verify.mjs` recomputes with whatever is in `dist/engine.mjs` and
copies `receipt.engineVersion` as a label *(§6.5, S8)*. So "the fixture verifies" is true today and is not
a promise that it will verify after any engine change — including the model binding P1 may choose. That
is B6, and it is why B6 is a blocker for P1 rather than a footnote to it.

### 4.2 Measured: the fixture verifies, and what that does and does not say

```
receipt          receipt-sample-2026-12-03 (3ucNos4N…/2026-12-02)
engine        1.0.0 (verifier 1.0.0)
snapshotHash  stored   sha256:cf751e6a…e88fc
              computed sha256:cf751e6a…e88fc
resultHash    stored   sha256:c7ade67e…bbd5b2
              computed sha256:c7ade67e…bbd5b2
MATCH
EXIT=0
```

It says: the engine, from that committed file and those params, produces that hash. It does **not** say:
the pool is supported, the model was the right one, the pool type is correct, or the IL is economically
validated. The receipt carries none of those fields:

```
receipt keys = resultId, engineVersion, snapshotHash, pool, date, params, resultHash, createdAt
contains pool.type?        = false
contains mechanism?        = false
contains classification?   = false
contains registry version? = false
```

### 4.3 Measured: the fixture's MATCH is coupled to `config.version`

`compareReceipt` reports a finding when `receipt.engineVersion !== config.version`
(`scripts/lib/verify-report.mjs:50`). Measured against a bumped config:

```
config.version now        = 1.0.0
findings, same version    = 0 []
findings, version 1.0.1   = 1
  - receipt.engineVersion 1.0.0 differs from this verifier's 1.0.1.
```

**Measured, and worth stating as two distinct failures.** Bumping `config.version` alone produces a
**finding** (`verify-report.mjs:50`) — the receipt is still recomputable, but the report is non-zero.
Changing the engine's arithmetic without bumping produces a **`resultHash` mismatch** — the receipt no
longer reproduces at all, and the `engineVersion` check passes because both sides still say `1.0.0`. The
second is the dangerous one: it looks like tampering and is not.

**Inferred:** any future `engineVersion` bump — including the coordinated Stage C bump Phase 3.4 Q9
recommends — will break the fixture and every stored receipt unless one of three things happens: (a) the
verifier gains a legacy-version acceptance window, (b) the fixture is re-recorded (forbidden in this
phase), or (c) the version comparison is scoped to a compatibility class. This is not a Phase 3.7
decision, but it must be decided **before** the bump, not discovered during it.

### 4.4 Legacy behaviour to specify

**Proposed** — no code changes here.

| receipt | verifier behaviour | exit code |
|---|---|---|
| carries no classification fields (all receipts written so far) | verify as today; print one informational line: `classification: not recorded in this receipt` | unchanged (0 on match) |
| carries `poolType`/`dex` matching the snapshot | verify; print `classification metadata: consistent with the snapshot` | 0 on match |
| carries `poolType`/`dex` differing from the snapshot | verify recomputation; add a finding naming both values | non-zero |
| carries classification fields but the pool is currently `unresolved` | verify as usual; the informational line says `classification: not verified at this revision` — **not a finding** | 0 on match |

The last row is the one that matters. A receipt issued while a pool was supported does not become
invalid when the evidence expires; it becomes *old*. The verifier's job is to report what it can check
and to be silent about what it cannot — which is exactly the discipline `verify-report.mjs` already
documents for the chain findings.

### 4.5 Tests to add (proposed)

1. `verify-result` — the committed fixture still returns `isMatch: true` and an unchanged
   `computedHash`, with no finding added. **Guards the fixture's preservation.**
2. `verify-report` — a receipt with no classification fields produces zero findings and one
   informational line, not a finding.
3. `verify-report` — a receipt whose `poolType` differs from `snapshot.pool.type` produces exactly one
   finding naming both values.
4. `verify-report` — a receipt for a pool that is currently `unresolved` produces zero findings.
5. `build-receipt` — refuses when classification ≠ `verified-supported` (T2 in §2.6).
6. A test that asserts the fixture file's bytes are unchanged (hash of the fixture against a pinned
   digest), so a future refactor cannot quietly re-record it.

---

## 5. Capability registry contract

### 5.1 Three states, not a boolean

The brief asks for the difference between a missing record, `modelAvailable: false`, and
`modelAvailable: true`. They are three different claims and map to three different classifications.

| capability state | meaning | classification | IL rendered? | receipt? |
|---|---|---|---|---|
| **record missing** | the repo has never said whether it can model this mechanism | `unresolved` — *we do not know* | no | no |
| **`modelAvailable: false`** | the repo has examined this mechanism and has **no** formula for it | `verified-unsupported` — *we know, and we cannot* | no | no |
| **`modelAvailable: true`** | the repo has a formula, and a test pins its arithmetic | `verified-supported` — *we know, and we can* | **yes, with C3 disclosure** | **yes** |

**Why missing ≠ false.** Phase 3.6 §3.1 already makes this argument for classification, and it applies
identically one layer down. `false` is a positive finding: someone looked at DLMM and decided the repo
cannot model it. Missing is the absence of a finding. Collapsing them would let a pool with no capability
record be reported as "known unsupported", which is a claim nobody made.

### 5.2 Valid `formulaPath` behaviour

Phase 3.6 §2.3 declares `formulaPath: string | null` but states no rule relating it to `modelAvailable`.
Four combinations are possible and only two are coherent:

| `modelAvailable` | `formulaPath` | coherent? | rule |
|---|---|---|---|
| `true` | a path under `core/engine/il/` that exists at the commit | **yes** | the only supported form |
| `true` | `null` | **no** | a formula that cannot be named is not available; must fail validation |
| `false` | `null` | **yes** | the only unsupported form |
| `false` | a path | **no** | contradictory: a named formula that is declared unavailable |

**Proposed rules, to be enforced by a test rather than by convention:**

1. `modelAvailable === true` ⟺ `formulaPath !== null`.
2. `formulaPath` must resolve to an existing file under `core/engine/il/`.
3. `formulaPath` must be accompanied by `testPath`, and that test must exist.
4. The set of **`engineModel`** values (not `formulaPath` values — a path and a model id are different
   kinds) must be a subset of the `RequestedModel` values the engine can execute, today
   `{"cp", "clmm"}`. A capability naming a model the engine cannot run is a classification the engine
   will not honour (§2.3). The stronger form — that the sets are **equal** — is what proves no engine
   model is unreachable from the registry; the weaker form (subset) is what prevents a false claim.
   Start with subset as a hard test and equality as a reported gap.

Rule 4 is the one that closes §2's binding gap, and it is a **schema change** to Phase 3.6 (it requires
the `engineModel` field that X3 records as missing).

### 5.3 Is a capability record mandatory for both `verified-supported` and `verified-unsupported`?

**Yes, for both — and Phase 3.6 §1.1 says so only ambiguously.**

Phase 3.6 §1.1 defines `verified-unsupported` as *"uses conditions 1–3 and 5, and fails 4"*, where
condition 4 is *"capability record committed"*. "Fails 4" can be read two ways:

- **(a)** the record exists and `modelAvailable` is `false` — the intended reading;
- **(b)** no record exists at all — which would make "we never looked" indistinguishable from "we looked
  and cannot model it".

Reading (b) contradicts §3.1's own definition (*"the repo has no model for it"* — a positive finding)
and contradicts §5.1's distinction above. **The contract must be explicit: `verified-unsupported`
requires a capability record with `modelAvailable: false`.** A missing record is `unresolved`.

This matters practically: it is the difference between telling a user *"this is a DLMM pool and Ambang
cannot model DLMM"* and telling them *"Ambang does not know what this is"*. Phase 3.6 §4.1 already
expects the Meteora pools to reach `verified-unsupported` only *"after committing the capability record
`dlmm: modelAvailable=false`"* — which is reading (a). §1.1's wording should be corrected to match.

### 5.4 Seven contradictions and gaps in the Phase 3.6 schema

All are **measured** by reading Phase 3.6 §1.1, §2.3, §2.9, §3.1 and §3.4 against each other.

| # | contradiction | where | consequence |
|---|---|---|---|
| **X1** | §1.1 condition 4 names `mechanisms[mechanismId].modelAvailable`; §2.3 and §2.9 name `capabilities[mechanismId]` | 3.6 §1.1 vs §2.3/§2.9 | two names for one collection; an implementer must guess which is authoritative |
| **X2** | `capabilities` is declared as an **array** (`{…}[]`) but indexed as a **map** (`capabilities[mechanismId]`) | 3.6 §2.3 vs §2.9 | an array cannot be indexed by id; either the type or the access is wrong |
| **X3** | **no `model` / `engineModel` field** — only `modelAvailable` and `formulaPath` | 3.6 §2.3 | the registry cannot bind a mechanism to an engine model; §2 of this document is unsatisfiable |
| **X4** | `economicallyValidated: false` is declared as a **literal type** | 3.6 §2.3 | a field that can only be `false` carries no information and cannot ever record a future validation; either it is a boolean with a rule, or it should be a documented invariant rather than a field |
| **X5** | three overlapping sources of truth for support: `pools[].mechanismStatus`, `pools[].modelSupport`, and `capabilities[].modelAvailable` | 3.6 §2.3 | they can disagree; nothing says which wins. Classification must be **derived** from one, not stored three times |
| **X6** | `verified-unsupported` "fails 4" is ambiguous between *record present, false* and *record absent* | 3.6 §1.1 | lets a missing record masquerade as a positive unsupported finding (§5.3) |
| **X7** | §3.4 step 6 downgrades only when `snapshot.pool.type` conflicts with the resolved family "(`clmm` vs `cp`)" — a third value, `unknown`, is **not covered** | 3.6 §3.4 step 6 | on the two Meteora snapshots the rule is silent; under reading 1 the engine keeps forcing `cp` while the UI reports `verified-*`, which is A5 with a verified badge (§2.6) |

**Proposed fixes** (schema only; no implementation):

- Rename the collection to `capabilities` everywhere and declare it as
  `Record<MechanismId, CapabilityRecord>` (X1, X2).
- Add `engineModel: "cp" | "clmm"` to `CapabilityRecord`, required when `modelAvailable` is true (X3).
- Change `economicallyValidated` to `economicallyValidated: boolean` plus
  `economicValidationArtifactPath: string | null`, with the invariant that `true` requires a committed
  artifact (X4).
- Delete `pools[].modelSupport`; derive it from `capabilities[mechanismId].modelAvailable` (X5).
- Keep `pools[].mechanismStatus` as a **provenance** field only, and state that classification is derived
  from `mechanismStatus` + `capabilities`, never read from a stored classification (X5).
- State explicitly: `verified-unsupported` requires `capabilities[mechanismId].modelAvailable === false`
  with the record present (X6).
- State explicitly what happens when `snapshot.pool.type === "unknown"`: it is a **conflict**, not an
  absence, so the state is `unresolved` and the reason is `snapshot-type-unresolved`. State also that a
  pool cannot leave that state until `pool.type` is resolved in a committed snapshot or the resolved
  model is passed into the engine (X7).

### 5.5 What a capability record must not be allowed to claim

A capability record says *"this formula exists and its arithmetic is pinned by a test"*. It must not be
read as *"this formula is right for this pool"* (that is C1's job, plus C3 which nobody has) or *"this
formula is validated"* (C3). The field name `modelAvailable` was chosen in Phase 3.6 precisely to avoid
the second reading, and §5.2's rule 4 is what makes the first reading checkable.

---

## 6. Receipt and registry relationship

### 6.1 Measured: nothing binds a receipt to a classification

| check | result |
|---|---|
| receipt fields | `resultId, engineVersion, snapshotHash, pool, date, params, resultHash, createdAt` — **no classification, no registry** *(measured)* |
| `resultHash` payload | `{engineVersion, snapshotHash, params, result}` — **no registry** *(measured)* |
| `snapshotHash` payload | the snapshot minus `canonicalHash` — **no registry** *(measured)* |
| verifier checks | snapshot hash, snapshot identity, `engineVersion`, `resultHash` — **no classification** *(measured)* |

**Inferred:** the absence of a registry binding creates exactly the ambiguity the brief asks about. A
reader holding a receipt cannot determine **which classification authorized it**, or whether any did. The
`MATCH` line is identical for a receipt issued under a supported classification and for the forged
`cp`-on-a-`clmm`-pool receipt measured in §2.4. The verifier cannot tell them apart because the
information is not there.

### 6.2 Should a future receipt record `classificationRegistryVersion` or a registry/evidence digest?

**Proposed: both, and both outside `resultHash`.**

| option | what it buys | what it costs | verdict |
|---|---|---|---|
| put `classificationRegistryVersion` **inside** `resultHash` | a receipt commits to the registry | moves `resultHash` for every receipt; invalidates the fixture and all stored receipts; makes the registry part of the arithmetic it does not affect | **reject** |
| record it **outside** the hash, optional | a reader can see which registry gated the run; absence is tolerated for legacy receipts | consistency only — the field can be edited without detection | **adopt** |
| record a `classificationRegistryHash` (digest of the registry file) outside the hash | a reader can compare the digest to the committed file and detect drift between what the UI used and what the repo holds | still consistency, not authenticity; needs a canonicalization rule for the registry file | **adopt as a second field** |
| record an `evidenceDigest` per pool (digest of the committed `getAccountInfo` artifact) | ties the classification to the bytes it rested on, not just the file that named them | more fields; needs the artifact canonicalization defined | **defer** — the registry hash already covers the artifact path, and the artifact is content-addressed by its own file |

**Why not inside the hash, stated precisely.** `resultHash` answers *"did the engine produce this from
this snapshot and these params"*. The registry does not affect that answer. Phase 3.6 §2.11 asserts this
as a design property rather than a measurement — the registry does not exist yet, so no registry change
could have been measured — and the code read here confirms the mechanism: `build-receipt.ts` hashes
`{engineVersion, snapshotHash, params, result}`, and no registry field appears in that payload
*(measured)*. Putting the registry inside `resultHash` would make the hash claim something the engine does
not compute, which is the same category error as hashing `createdAt`.

### 6.3 Consistency, reproducibility, authenticity — three different properties

The brief asks for the distinction, and it is the distinction that keeps every claim in this project
honest.

| property | question | what establishes it | held today |
|---|---|---|---|
| **Consistency** | do these artefacts agree with each other? | cross-checking a receipt field against the snapshot, or a registry digest against the registry file | **partially** — snapshot/receipt cross-check exists; registry cross-check does not exist |
| **Reproducibility** | can a third party re-derive the same bytes from committed inputs? | recomputing the hash from the committed snapshot, params and engine | **yes** for the fixture *(measured: MATCH)* |
| **Authenticity** | who produced this, and has it been altered since? | an external anchor the producer does not control — the on-chain memo | **no** — `scripts/stamp.mjs` has never been run *(unchanged from prior phases)* |

**Measured support for the separation:**

- A receipt with a deliberately wrong model still prints `MATCH` *(§2.4)* — consistency without
  authenticity.
- A receipt with a `poolType: "cp"` lie still prints `MATCH` *(Phase 3.4/3.5)* — the same.
- Repointing `pool` to another pool prints `MISMATCH` — but only because the snapshot hash changes, which
  is reproducibility detecting a mismatch, not authenticity detecting a forgery.

**The one sentence that must survive into the UI:** *"A matching receipt means the engine reproduces
these numbers from this committed file. It does not mean the model was the right one, and it does not
prove who produced it."*

### 6.4 What must not be said about the registry, ever

- It is **not** tamper-proof. It is a committed file outside both hashes *(measured)*.
- It is **not** receipt-bound, now or after §6.2's proposal. Recording a version outside the hash is
  consistency.
- It is **not** a second engine. Phase 3.6 §2.10 says the engine reads `snapshot.pool.type`; §2 of this
  document shows that is the *problem*, not a reassurance — see §6.5.

### 6.5 The uncomfortable consequence of §2 plus §6

If the registry is to gate receipts and the engine still reads `snapshot.pool.type`, then the registry's
classification and the engine's model can disagree with nothing detecting it. Two options, and only two:

| option | what changes | hash impact | verdict |
|---|---|---|---|
| **A — registry gates presentation only; engine keeps `pool.type`** | nothing in the engine | none | **safe but insufficient**: a supported classification can render a result computed by the wrong model (§2.2), and an `unknown` snapshot keeps forcing `cp` forever (X7) |
| **B — the registry's resolved model is passed into `simulate`** | `SimulateInput` gains a mechanism/model input, or `pool.type` is replaced by a resolved value | **moves `resultHash` for every receipt**, because `result` and the model choice change | **correct, and expensive** |

**Inferred:** there is no hash-neutral way to make the engine honour a registry classification, because
the model choice is inside the hashed result. **Measured:** `result` is in the `resultHash` payload
(`build-receipt.ts`), and the model choice changes `result` — the same probe measured `ilUsd −51.74` vs
`−806.69` for the two models, so the hashed payload differs. Any implementation that claims to bind the
model without moving the hash should be treated as not having bound it.

**And old receipts do not survive it.** This is worth stating plainly because the opposite is easy to
assume. `verify.mjs` recomputes with the engine build **currently on disk** (`dist/engine.mjs`) and only
copies the receipt's `engineVersion` **label** into the rebuilt payload
*(measured: `scripts/verify.mjs:213-234` — `engine.simulate(…)` then `engineVersion: receipt.engineVersion`)*.
So under option B, an old receipt's stored `resultHash` would be compared against a hash computed by the
new engine from the new result, and would print **MISMATCH** — not because the receipt is wrong, but
because the verifier has no historical engine. The `engineVersion` string is decorative in that path.

The honest consequence: **option B requires a version-compatibility policy (B6) or retained engine
artifacts, not just a re-issue.** Without one, binding the model silently converts every stored receipt
into a permanent mismatch — which is a worse failure than the ambiguity it fixes, because it looks like
tampering.

This is the decision that must be made before Stage A is built, and it is not made here.

---

## 7. Final readiness decision

### 7.1 Binary recommendation

> **NOT READY FOR RATIFICATION.**

Not because the policy is wrong — Phase 3.6's output-safety policy is sound and its withholding list is
correct — but because two of its premises are false in this architecture (§7.2, B1 and B2), and because
**four of the twelve D-items are not ratifiable as literally written** (§7.3: D5 and D6 carry a
derivation order that cannot run; D11 lacks the C3 disclosure; D12 lacks the legacy rule).

The verdict is about the package **as a whole**. It is not a verdict on every item in it, and the
difference is the operative content of §7.3:

- **Eight D-items are independently ratifiable today, unchanged:** D1, D2, D3, D4, D7, D8, D9, D10.
- **Four require a named amendment first:** D5, D6 (§3.4 of this document), D11 (§1.5), D12 (§4.4).
  The amendment text is supplied here, so ratification is a matter of accepting it — but accepting it is
  a decision, not a formality, and it must not be applied silently.
- **Five questions must be answered before any implementation begins:** P1–P5 (§7.4). P1 is the fork
  that decides whether every stored receipt is invalidated.

A product owner may ratify the eight self-contained items immediately and treat the rest as open. What
cannot happen honestly is ratifying the package in one pass and calling it implementation-ready.

### 7.2 Exact unresolved blockers

| # | blocker | label | why it blocks |
|---|---|---|---|
| **B1** | **No mechanism→model binding exists, and the schema cannot express one** | **measured** (§2.1–§2.4) | `verified-supported` would gate the UI into a model the engine does not run; §2's four acceptance tests cannot even be written |
| **B2** | **Phase 3.6 §3.4 step 3 places a live RPC read in the browser's render path** | **measured** (§3.2) + **inferred** (§3.3) | unimplementable (no RPC dependency), and its literal application blackouts all 9 snapshots |
| **B3** | **Capability schema is internally inconsistent and lacks the binding field** | **measured** (§5.4, X1–X7) | an implementation must guess which of three "supported" fields wins, and X7 leaves the two Meteora pools undefined |
| **B4** | **No decision on hash-neutral vs hash-moving model binding** | **inferred** (§6.5) + **measured** (§2.6: changing `pool.type` moves `snapshotHash` `edb4524b…`→`4be7b60c…`) | determines whether the engine changes at all, and whether every receipt is invalidated |
| **B5** | **`verified-unsupported` is ambiguous between "record says false" and "no record"** | **measured** (§5.3) | lets "we never looked" be reported as "we know it is unsupported" |
| **B6** | **Receipt verification is coupled to the engine build on disk, and the version label is only a label** | **measured** (§4.3, §6.5) | a version bump produces a finding; an arithmetic change without a bump produces a `resultHash` mismatch that looks like tampering. Any model binding (P1) lands here first |
| **B7** | **No safety control exists at any layer today** | **measured** (§2.5) | an unclassifiable pool issues a receipt the verifier calls MATCH; the design must specify controls, not just render states |

B1 and B2 are structural. B3–B7 are contractual and can be closed on paper, in this phase's format, by a
decision.

### 7.3 Which D1–D12 can be ratified independently

| # | decision (Phase 3.6 §6.4) | ratifiable now? | note |
|---|---|---|---|
| **D1** | Adopt Standard S; D is supporting provenance only | **yes** | self-contained; §1.2–§1.4 of Phase 3.6 remain valid |
| **D2** | Committed decode artifact + predicate required for `verified-*` | **yes** | self-contained |
| **D3** | Registry is committed/versioned/reviewed; not tamper-proof, not receipt-bound | **yes** | confirmed and strengthened by §6.3–§6.4 |
| **D4** | Separate `registryFileReproducible` from `externalEvidenceReproducible` | **yes** | self-contained |
| **D5** | 3 classification states + 5 availability states | **with amendment** | the state *names* are ratifiable; the *derivation order* in §3.4 must be amended per §3.4 of this document first |
| **D6** | Retry only `retryable-unreachable`; one paced re-check for `invalid-absent`; no RPC failure becomes a classification | **with amendment** | valid as a **maintainer-time** policy; invalid as a runtime policy (§3.4) |
| **D7** | All six pools `unresolved` today; no receipt until artifacts are committed | **yes** | measured consequence of D1/D2; unchanged by this audit. Read it as **no *new* receipt**: the existing fixture receipt is historical and stays verifiable under §4.4 |
| **D8** | Withhold the 8 IL-derived fields for non-supported states | **yes** | unchanged; §2.5 shows why it is urgent |
| **D9** | Withhold the 5 indirect surfaces | **yes** | unchanged |
| **D10** | Withhold the band unconditionally for non-supported states | **yes** | unchanged; the width-5% flip stands |
| **D11** | Keep the 14 model-independent fields with assumption lines; never call them economically validated | **yes, plus the C3 disclosure** | §1.5 adds a sentence; it does not change the field list |
| **D12** | No receipt for non-supported states; Stage B later | **yes, plus the legacy rule** | §4.4 defines legacy verification, which D12 does not. D7 and D12 govern **issuance**; neither may be read as invalidating a receipt already written |

**Eight ratifiable as written: D1, D2, D3, D4, D7, D8, D9, D10.**
**One ratifiable with a strengthened disclosure: D11.**
**Two ratifiable with a defined amendment: D5, D6.**
**One ratifiable with a defined legacy rule: D12.**

### 7.4 Decisions that must remain pending

| # | decision | why it cannot be ratified yet |
|---|---|---|
| **P1** | Hash-neutral presentation gating vs hash-moving model binding (§6.5) | decides whether `resultHash` moves for every new receipt, and — because the verifier uses the engine on disk (§6.5, B6) — whether every **stored** receipt still verifies. The cost is not yet accepted |
| **P2** | The capability schema fixes in §5.4 (X1–X7) | requires editing a Phase 3.6 artefact; must be ratified as an amendment, not applied silently |
| **P3** | The runtime availability derivation (§3.4 of this document) | amends Phase 3.6 §3.4/§3.5; must be ratified explicitly |
| **P4** | Receipt `classificationRegistryVersion` + `classificationRegistryHash`, outside the hash | schema change to a frozen artefact; §6.2 recommends it but it is not free |
| **P5** | The `engineVersion` compatibility policy for the fixture and for stored receipts (§4.3) | interacts with Phase 3.4 Q9's coordinated bump; it is also the prerequisite for P1 option B |

### 7.5 Minimal implementation sequence after ratification

Ordered so that each stage is independently verifiable and no stage depends on a later one.

| stage | work | changes a hash? | acceptance criteria |
|---|---|---|---|
| **0** | Ratify D1–D4, D7–D12; resolve P1–P5 | no | all twelve D-items have an explicit yes/no; P1–P5 have a written answer |
| **1** | Amend the Phase 3.6 schema: `capabilities` as a map, add `engineModel`, fix `economicallyValidated`, delete `modelSupport`, disambiguate `verified-unsupported` | no | a schema test rejects all four incoherent `modelAvailable`/`formulaPath` combinations; a test rejects a capability naming a model the engine cannot run |
| **2** | Record `getAccountInfo` evidence artifacts for the target pools; commit them under `data/evidence/` | no | each artifact re-decodes offline; the decoded space/discriminator matches the recorded value; the discriminator recomputes as `sha256("account:<Name>")[:8]` |
| **3** | Write the registry file and the decode predicates; commit under `data/registry/` | no | every pool resolves to exactly one mechanism or to an explicit `unresolved` reason; no pool resolves from `dex` |
| **4** | Implement the classification derivation as a pure function over snapshot + registry (offline; no RPC) | no | the six-pool matrix reproduces Phase 3.6 §4.1; absence → `unresolved`, never `verified-*` |
| **5** | Bind the model: pass the resolved model into `simulate` (P1 option B) or prove presentation-only gating is sufficient (P1 option A) | **yes if B** | T1 passes; a supported mechanism's `output.model.model` equals the capability's `engineModel`; if B, P5's compatibility policy is already in place and every stored receipt is re-checked against it |
| **6** | Add the safety controls C-a, C-b, C-c from §2.6 | no | T2, T3, T4 pass; the forged-receipt probe from §2.4 now fails to verify |
| **7** | Implement the withheld-figure render kind and gate the 5 indirect surfaces | no | the 8 fields + 5 surfaces are withheld for every non-supported state; the 14 model-independent fields render with their assumption lines |
| **8** | Add the C3 disclosure (§1.5) and the receipt header wording (§1.4) | no | no surface uses "verified" unqualified; every IL figure carries the non-validation sentence |
| **9** | Only now consider issuing receipts for supported pools | no (engine already bound in 5) | a receipt is issued only for `verified-supported`; the verifier prints the narrowed claim |

**Stage 5 is the fork.** If P1 chooses option A (presentation only), the hash never moves but §2's T1
cannot pass, X7 is unfixable for the two Meteora pools, and `verified-supported` remains a UI claim the
engine does not honour. If P1 chooses option B, the engine gains a mechanism input and every **new**
receipt moves; stored receipts are then governed by P5, which is why P5 must be answered before stage 5,
not after. There is no third option, and choosing neither is choosing A by default — which is the state
this audit recommends **against** shipping silently.

### 7.6 Acceptance criteria per stage, as tests

Each stage above lists its criteria in prose. The ones that must exist as executable tests:

1. **Schema coherence** — four `modelAvailable`/`formulaPath` combinations, two accepted, two rejected.
2. **Capability totality** — every `engineModel` a capability names is a `RequestedModel` the engine
   implements (subset, hard test); whether every engine `RequestedModel` is reachable from a capability
   is reported as a gap, not asserted as equality (§5.2 rule 4).
3. **Evidence reproducibility** — every committed artifact re-decodes to its recorded fields, offline.
4. **Default-deny** — a pool with no registry entry is `unresolved`; a pool with an expired entry is
   `unresolved`; neither ever yields `verified-*`.
5. **Binding** — T1 (§2.6): `output.model.model === capability.engineModel` for every supported pool.
6. **No receipt** — T2: `buildReceipt` throws for `verified-unsupported` and `unresolved`.
7. **Withholding** — T3: the 8 fields and 5 surfaces are withheld, enumerated from one derivation.
8. **Not-UI-only** — T4: the three controls exist and each independently prevents the artefact.
9. **Legacy receipts** — the fixture still verifies with zero findings; a receipt with no classification
   fields produces an informational line, not a finding.
10. **Offline** — a test asserts the classification derivation performs no `fetch` and imports no
    `@solana` package (the `core-no-io-globals` guard already covers the first for `core/`).

---

## 8. Verification

### 8.1 What this task did

| check | result |
|---|---|
| files created by this task | **exactly one:** `docs/decision-package-phase3-7-closure-audit.md` |
| files modified by this task | **none** (the only write inside the repo is the new document; eight corrections were made to *this* document's own text before delivery — see §8.6) |
| `HEAD` | `78600d8967594238add50a3a92d3796c5d6064ac` — **unchanged** |
| commit created | **no** |
| source / config / snapshot / fixture / receipt / baseline / formula changed | **no** *(measured: no repo file outside `docs/` has an mtime later than the Phase 3.6 document, and the only newer file in the tree is this document)* |
| `config.version` | still `1.0.0` |
| `resultHash` / `snapshotHash` / `engineVersion` changed | **no** |
| Phase 3.3 / 3.4 / 3.5 / 3.6 documents | **unmodified** (mtimes `00:26`, `00:48`, `01:25`, `01:51`, all before this task) |
| working tree | 33 modified tracked + 23 untracked (22 pre-existing + this document) — **same tracked set as before this task** |
| `gate-facts.ts` | not touched |
| G2 / G3 | not touched |
| A24a | not reopened |
| `scripts/stamp.mjs` | not run |
| `LICENSE` | skipped |
| `D:\Hackathon Project\Sandiwara\` | untouched |
| Stage A / Stage B / DLMM support | not implemented |

### 8.2 Existing fixture verification, re-run this session

```
node scripts/verify.mjs tests/fixtures/receipt-sample.json
  snapshotHash  stored   sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
                computed sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
  resultHash    stored   sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
                computed sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
  MATCH   EXIT=0
```

### 8.3 Test and lint results — reported, not re-run

The read-only creation of a Markdown document does not exercise the test suite, the type checker, the
linter or the architecture checks. The figures below are the **last recorded results** from the Phase 3.6
run, carried forward unchanged. They are not re-measured by this task and must not be read as such.

| check | last recorded result (Phase 3.6) | re-run by this task? |
|---|---|---|
| `vitest run` | 3,089 tests / 211 files — pass (79.25 s) | **no** |
| `tsc --noEmit` | exit 0 | **no** |
| `eslint .` | exit 0 | **no** |
| `check:arch` | 219 files / 521 files / 121 source (104 tested, 17 exempt) — pass | **no** |
| `check:guards` | 13 guards held, 5 controls clean | **no** |

The only executable work this task performed is the five read-only probes in §8.4 plus the snapshot-hash
recomputation in §2.6. Three probes write nothing; two write one JSON file each, both **outside** the
repository, both then fed to `scripts/verify.mjs`. No test file, type check or lint run was performed.

### 8.4 Probes used, and where they live

All outside the repo, consistent with the rule that audit tooling must not enter the working tree.

| probe | what it measured | writes |
|---|---|---|
| `D:\Hackathon Project\p37-binding.mjs` | registry claim cannot reach the engine; `params.model` is free; a wrong-model receipt hashes independently | nothing |
| `D:\Hackathon Project\p37-receipt.mjs` | an `unknown` pool produces output + receipt; fixture MATCH coupled to `config.version`; receipt carries no classification | nothing |
| `D:\Hackathon Project\p37-unresolved.mjs` | receipt for MU/USDC (`type: "unknown"`), written to `D:\Hackathon Project\p37-unresolved-receipt.json` (outside repo) | a JSON file outside the repo |
| `D:\Hackathon Project\p37-forge.mjs` | naive-`cp` receipt on a concentrated pool, written to `D:\Hackathon Project\p37-forged-receipt.json` (outside repo) | a JSON file outside the repo |
| `D:\Hackathon Project\p37-bundle.mjs` | `dist/engine.mjs` is newer than every engine source; bundle contains both IL formulas | nothing |

Both receipts written outside the repo were fed to `node scripts/verify.mjs` and both printed `MATCH`,
exit 0. That is the measurement behind §2.4 and §2.5.

### 8.5 Engineering result vs data-quality result, reported separately

**Engineering:** clean. No code, config, snapshot, fixture, receipt, baseline or formula was changed, so
no engineering regression is possible. The fixture still verifies MATCH.

**Data quality (G1–G5):** unchanged from Phase 0 and **not re-measured here**. G2 (`pool_fee_percentage`
populated) and G3 (OHLCV depth ≥ 730 days) remain **FAIL** as published. The known divergence between a
live run (G2 `0 of 10`, G3 best depth `220`) and `gate-facts.ts` (`0/12`, `625`, `183`) remains
**deferred** and is neither fixed nor worsened by this document.

The separation is load-bearing: a green engineering battery says nothing about whether the data supports
the product's claims, and a failing gate says nothing about whether the code is correct. Neither is
allowed to stand in for the other.

### 8.6 Self-corrections made to this document before delivery

Recorded so the audit's own accuracy is auditable, not asserted.

| # | defect in an earlier draft of this document | how it was caught | correction |
|---|---|---|---|
| **S1** | cited `tests/unit/il/constant-product.test.ts`, which **does not exist** | every file path cited in the document was resolved against the working tree; 1 of 16 failed | repointed to the real file `tests/unit/engine/il/constant-product.test.ts`, and the quoted assertion was then **read** at line 36–39 rather than remembered |
| **S2** | said "the four read-only probes in §8.4" while the table lists **five** | the prose was counted against the table | prose corrected to five; the write behaviour of each is now stated (three write nothing, two write one JSON file outside the repo) |
| **S3** | §8.1 said "files modified: none" without qualifying that this document's own text was edited after its first write | the claim was re-read against what actually happened | qualified: the only repo write is the new document, and corrections to *its own* text are disclosed here |
| **S4** | attributed the `ilUsd −51.74 / −806.69` measurement to **MU/USDC** | the probe was re-read against the snapshot it actually loaded; `DPAU7wDy…/2026-12-04` is `SKHY / USDC`, not `MU / USDC` *(measured)* | pool corrected to SKHY/USDC in §0 item 3 and §2.2, with the snapshot address and the recorded `dex`/`type` added so the attribution is checkable |
| **S5** | wrote that Phase 3.6 §2.11 **measured** that a registry change moves neither hash | no registry exists, so no registry change can have been measured; §2.11 asserts the property, and §2.10 is where the payloads are measured | relabelled: the *payload* exclusion is **measured** (code read of `build-receipt.ts`), the *consequence* is **documented** in Phase 3.6 §2.10–§2.11 |
| **S6** | wrote that Phase 3.6 §3.4 step 6 covers the `unknown` case, implying the cross-check would catch a Meteora misclassification | the rule's own text names only "`clmm` vs `cp`"; `unknown` is a third value and is not covered *(measured: §3.4 step 6 read)* | promoted to a first-class finding, **X7** in §5.4, with the two readings and their consequences stated in §2.6 |
| **S7** | T1's first assertion was written as `selectModel(pool.type, capability.engineModel).model === capability.engineModel`, which **passes today** on any correctly-typed pool and therefore proves nothing | the assertion was checked against `select-model.ts:67-83`; two of three branches return the requested model, so the test is tautological | T1 rewritten to assert the **wiring** (what `SimulateInput` the engine received), the adversarial disagreement case, and the `unknown` case that actually fails today |
| **S8** | claimed option B (hash-moving binding) "does not invalidate history on its own", on the theory that the verifier recomputes with the receipt's `engineVersion` | read `scripts/verify.mjs:213-234`: it calls `engine.simulate(...)` on the **current** `dist/engine.mjs` and only copies the receipt's `engineVersion` as a **label** into the rebuilt payload | claim reversed and replaced with the measured consequence: old receipts would print MISMATCH under B, so B requires a version-compatibility policy or retained engine artifacts |

S1, S2 and S4 were citation or labelling defects; S3 and S5 were overclaims about the provenance of a
statement; S6, S7 and S8 were substantive: S6 surfaced a gap the earlier draft assumed closed, S7 would
have shipped a test that cannot fail, and S8 stated the **opposite** of what the verifier does. None of
them changes a measured value, a state definition, or a D-item classification — S6 *adds* a finding (X7),
S7 *strengthens* a test, and S8 *strengthens* a blocker (P1). All 26 distinct repo-relative file paths
cited in the delivered document resolve against the working tree *(measured)*.

---

## Appendix A — evidence ledger

| claim | label |
|---|---|
| `SimulateInput` has no registry/classification field | **measured** (code read: `core/types/simulate-io.ts`) |
| `selectModel(input.pool.type, params.model)` is the only model input | **measured** (code read: `core/engine/simulate.ts:64`) |
| `pool.type` is `inferPoolType(dex)` | **measured** (code read: `adapters/coingecko/mappers/pool.ts:111`) |
| a registry `clmm` claim leaves the engine on `cp`; IL differs 15.6× | **measured** (`p37-binding.mjs`, SKHY/USDC) |
| `params.model` is read in exactly 2 non-test places, neither validating | **measured** (repo grep) |
| a naive-`cp` receipt on a `clmm` pool verifies MATCH | **measured** (`p37-forge.mjs` + `verify.mjs`, exit 0) |
| an `unknown`-type pool produces IL/net/band and a MATCH receipt | **measured** (`p37-unresolved.mjs` + `verify.mjs`, exit 0) |
| zero classification code exists in `core/`, `adapters/`, `application/`, `app/` | **measured** (repo grep, 0 matches) |
| the browser imports no `@solana` package and reads no env var | **measured** (repo grep, 0 matches) |
| all 8 `fetch` sites in `app/src` are static `/data/*` paths | **measured** (repo grep) |
| `adapters/solana/rpc.ts` `readMemo` has zero consumers | **measured** (repo grep) |
| fixture MATCH is coupled to `config.version` | **measured** (`p37-receipt.mjs`) |
| the receipt carries no classification/registry field | **measured** (fixture keys + `build-receipt.ts`) |
| `resultHash` payload excludes the registry | **measured** (code read) |
| Phase 3.6 schema has no `engineModel` field | **measured** (Phase 3.6 §2.3 read) |
| Phase 3.6 §1.1 vs §2.3/§2.9 name the capability collection differently | **measured** (Phase 3.6 read) |
| CP and CLMM disagree 15.07× / 15.59× on the same inputs | **measured** (Phase 3.4/3.6 probes) |
| passing unit tests cannot establish economic validity | **inferred** from the 15× disagreement between two tested models |
| applying Phase 3.6 §3.4 step 3 literally would blackout all 9 snapshots | **inferred** from the 0-of-9 measurement + the zero-RPC measurement |
| no binding exists between registry mechanism and engine model | **measured** (§2.2) |
| changing `snapshot.pool.type` moves `snapshotHash` (`edb4524b…`→`4be7b60c…`) | **measured** (recomputed this session with the repo's own `snapshotHashPayload` + digest) |
| a hash-neutral model binding is impossible | **inferred** from `resultHash` covering `result`, which the model choice changes |
| `verify.mjs` recomputes with the engine on disk and copies `engineVersion` as a label | **measured** (code read: `scripts/verify.mjs:213-234`) |
| Phase 3.6 §3.4 step 6 does not cover `snapshot.pool.type === "unknown"` | **measured** (Phase 3.6 §3.4 read) |
| the two Meteora snapshots are the ones with `type: "unknown"` | **measured** (9 snapshot files read; `13MEx6gj…` and `DPAU7wDy…`) |
| capability records should be mandatory for `verified-unsupported` | **proposed** |
| the `engineModel` field, the C3 disclosure, and the legacy receipt rule | **proposed** |
| reading 2 (`unknown` is a conflict) is the safe reading of X7 | **proposed** — it is a design choice, not a measurement |

## Appendix B — reproduction commands

```
# fixture verification (read-only)
cd "D:\Hackathon Project\ambang"
node scripts/verify.mjs tests/fixtures/receipt-sample.json

# probes used by this document (outside the repo, write nothing inside it)
cd "D:\Hackathon Project"
node --import ./ambang/scripts/lib/ts-resolve.mjs p37-binding.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p37-receipt.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p37-unresolved.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p37-forge.mjs
node p37-bundle.mjs

# the forged receipts, each expected to print MATCH today
cd "D:\Hackathon Project\ambang"
node scripts/verify.mjs "D:\Hackathon Project\p37-forged-receipt.json"
node scripts/verify.mjs "D:\Hackathon Project\p37-unresolved-receipt.json"

# the snapshotHash recomputation quoted in §2.6 (read-only, inline)
cd "D:\Hackathon Project"
node --import ./ambang/scripts/lib/ts-resolve.mjs -e "
const fs = await import('node:fs');
const { pathToFileURL } = await import('node:url');
const R = 'D:/Hackathon Project/ambang';
const load = (r) => import(pathToFileURL(R + '/' + r).href);
const { snapshotHashPayload } = await load('core/hash/snapshot-payload.ts');
const { digestWith } = await load('core/hash/digest.ts');
const { sha256 } = await load('adapters/storage/sha256.ts');
const s = JSON.parse(fs.readFileSync(R + '/data/snapshots/13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5/2026-12-04.json','utf8'));
const before = digestWith(sha256, snapshotHashPayload(s));
const s2 = JSON.parse(JSON.stringify(s)); s2.pool.type = 'clmm';
const after = digestWith(sha256, snapshotHashPayload(s2));
console.log(before, after, before !== after);
"
```

**Nothing in this document is approved. The verdict is NOT READY. Every recommendation is pending
explicit review.**
