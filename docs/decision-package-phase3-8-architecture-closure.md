# Decision package — Phase 3.8: architecture decision closure

**Status:** STRICT READ-ONLY DESIGN CLOSURE. Nothing in this document is approved until the product owner
says so, and nothing in it is implemented. This task adds exactly **one file** — this document. No
application source, configuration, snapshot, fixture, receipt, baseline, formula, version or hash was
changed. `config.version` is still `1.0.0`, `HEAD` is still `78600d8`, no commit was created, and
`tests/fixtures/receipt-sample.json` still verifies **MATCH** (`sha256:c7ade67e…bbd5b2`). A24a is closed
and is not reopened. G2/G3 and `gate-facts.ts` are not touched. `scripts/stamp.mjs` was not run.
Classification, registry loading, model binding, receipt compatibility and DLMM support are **not
implemented**.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`.

**What this document is for.** Phases 3.3–3.7 established what is wrong and what a safe policy would look
like. Phase 3.7 ended with a verdict of **NOT READY** and named five questions (P1–P5), seven schema
contradictions (X1–X7) and seven blockers (B1–B7) that had to be answered before any implementation plan
could be written without guessing. This document answers all of them, with measurements taken this
session, and produces one canonical contract per question.

**It changes one Phase 3.7 conclusion, and that is the central result.** Phase 3.7 §6.5 concluded that
there were exactly two options for binding a registry classification to the engine — hash-neutral
presentation gating (which cannot bind) or a hash-moving engine change (which invalidates every stored
receipt) — and that "there is no hash-neutral way to make the engine honour a registry classification".
That dichotomy is **incomplete**, and §3.4 measures the third path. The consequence is that the most
expensive blocker in the package (B4, "every stored receipt is invalidated") does not have to be paid.

---

## 0. The decisions in one page

1. **P1 — binding contract: an authorization object carried inside `SimParams`.** The registry resolves a
   pool to a `MechanismId` and a mechanism *family*; the family is placed in the hashed `params` of the
   run; the engine derives the model from the family through **one total function**, and refuses if
   `params.model`, the family and `snapshot.pool.type` disagree. Measured: this leaves `snapshotHash`
   untouched, leaves the stored fixture's `resultHash` byte-identical, and lets a registry-less verifier
   reproduce a receipt for a pool whose snapshot says `type: "unknown"` — the case Phase 3.7 measured as
   unreproducible (§3.3). New receipts do move, because `params` is inside `resultHash`; that is the price
   and it is stated.

2. **P2 — canonical registry schema.** `capabilities` is a `Record<MechanismId, CapabilityRecord>`, not an
   array; it regains `engineModel`; `economicallyValidated` becomes a boolean with a committed-artifact
   invariant; `pools[].modelSupport` is deleted; `mechanismStatus` is provenance only; classification is
   **derived**, never stored; `verified-unsupported` requires a **present** capability record with
   `modelAvailable: false`. All seven contradictions X1–X7 are resolved by name in §4.2, and twelve
   mandatory rules make each resolution executable.

3. **P3 — three axes, offline-first.** H (historical snapshot), E (classification evidence) and R (live
   RPC) are separated. **R never appears in the render path.** Evidence is acquired by a maintainer at
   commit time and read by the browser as a static file, exactly as `data/basis/index.json` already works.
   The five availability state *names* from Phase 3.6 are kept; where they are decided moves from runtime
   to commit time.

4. **P4 — receipt ↔ registry commitment.** Nothing about the *registry* goes inside `resultHash`: a
   registry version and registry digest are recorded **outside** the hash as consistency fields, and are
   editable without detection (measured, §6.3). What *does* go inside the hash is the **mechanism
   authorization**, because it is an input to the arithmetic. The three properties — consistency,
   reproducibility, authenticity — are separated, and only reproducibility is held today.

5. **P5 — historical engine compatibility: option C, input-shape-scoped.** A receipt without an
   authorization replays through the legacy derivation and is byte-identical; a receipt with one replays
   through the bound derivation. No version bump, no fixture re-recording, no retained engine artifacts.
   The version bump is deferred to a coordinated commit and its trigger is stated (§7.4).

6. **Seven independent safety layers**, C-a through C-g (§8), of which C-a/C-b/C-c are the three Phase 3.7
   named and the other four close the gaps that let the A5 class of defect survive a UI-only fix.

7. **Six-pool matrix** separating committed evidence from external evidence, with the exact artifact each
   pool still needs (§9). Under Standard S today: **six `unresolved`, zero `verified-*`** — unchanged from
   Phase 3.6, and not improved by this document.

8. **Verdict: READY FOR IMPLEMENTATION DESIGN**, with three execution preconditions stated in §12. It is
   *not* "ready for implementation": no evidence artifact is committed, no DLMM model exists, and the
   engine change in §3.4 has not been written.

---

## 1. Method, labels, and what was actually read

### 1.1 Evidence labels

The four the brief names, used without exception. A proposal is never labelled measured.

| label | means |
|---|---|
| **measured** | reproduced this session from committed artifacts, a read-only probe, or a recomputation with the repo's own engine, hasher and receipt builder |
| **documented** | stated by an external source, cited, not reproduced here |
| **inferred** | a conclusion drawn from measured or documented facts that does not uniquely determine it |
| **proposed** | a design choice; no measurement of the design exists, because it is not implemented |

### 1.2 Documents read in full for this task

`docs/decision-package-phase3-3-a5-a6-classification.md` (813 lines),
`…phase3-4-a5-a6-decision-validation.md` (960),
`…phase3-5-classification-evidence-contract.md` (707),
`…phase3-6-final-classification-decision.md` (691),
`…phase3-7-closure-audit.md` (1,170).
Read in full this session. No prior agent report was used in place of a document.

### 1.3 Source read for this task

`core/engine/simulate.ts`, `core/engine/il/select-model.ts`, `core/engine/clamp-params.ts`,
`core/engine/score/position-health.ts`, `core/types/simulate-io.ts`, `core/types/sim-params.ts`,
`core/types/pool-meta.ts`, `core/types/snapshot.ts`, `core/hash/snapshot-payload.ts`,
`core/hash/digest.ts`, `core/format/assumptions.ts`, `core/format/usd.ts`, `core/verdict/health-band.ts`,
`application/build-receipt.ts`, `application/run-simulation.ts`, `application/verify-result.ts`,
`application/engine-entry.ts`, `application/compare-venues.ts`, `application/compute-resolution-gap.ts`,
`app/src/pages/result/result-figures.ts`, `app/src/pages/result/FigureValueView.tsx`,
`app/src/pages/result/MissingFigure.tsx`, `app/src/pages/result/RangeVerdict.tsx`,
`app/src/pages/result/result-params.ts`, `app/src/pages/configurator/param-fields.ts`,
`app/src/pages/judge-lab/check-hash.ts`, `app/src/state/snapshot-store.ts`,
`app/src/state/basis-index-store.ts`, `app/src/state/app-config.ts`, `scripts/verify.mjs`,
`scripts/lib/verify-report.mjs`, `scripts/check-arch.mjs`, `scripts/check-guards.mjs`,
`scripts/lib/guard-cases.mjs`, `scripts/lib/guard-allowed.mjs`, `scripts/lib/arch-rules.mjs`,
`scripts/lib/lint-probe.mjs`, `bin/ambang.mjs`, `eslint.config.js`, `config/config.json`,
`vite.engine.config.ts`, `.gitignore`, `tests/fixtures/receipt-sample.json`,
`tests/unit/engine/il/select-model.test.ts`, `tests/integration/verify-result.test.ts`.

### 1.4 Probes run this session, all outside the repository

Ten read-only probes were written under `D:\Hackathon Project\p38-*.mjs`, following the `p37-*.mjs` pattern.
None writes inside the repo. **Nine are cited**; the tenth, `p38-assert.mjs`, is the first assertive-binding
probe whose two defects are recorded as S1 and S2 in Appendix C, and it was superseded by
`p38-mechanisms.mjs` rather than repaired. Its measurements are not relied on anywhere in this document.
Measurements are cited inline, listed in Appendix A, and the commands are in Appendix B.

| probe | what it measures |
|---|---|
| `p38-bind.mjs` | which input fields are inside which hash; version-bump effect; extra-key effect |
| `p38-verify-replay.mjs` | replays `scripts/verify.mjs` `recompute()` exactly and varies one thing at a time |
| `p38-matrix.mjs` | resolved-mechanism binding across all 9 snapshots |
| `p38-mechanisms.mjs` | three candidate mechanisms × 9 snapshots, plus two adversarial cases |
| `p38-m4.mjs` | authoritative vs asserted binding; whether a bound receipt still verifies |
| `p38-m5.mjs` | the combined contract, and the reproduction failure it causes |
| `p38-params-auth.mjs` | the authorization-inside-params design: reproduction, tamper detection, hash cost |
| `p38-receipt-meta.mjs` | what the verifier does with registry metadata on a receipt |
| `p38-legacy-replay.mjs` | whether the legacy branch reproduces all 9 committed snapshots, separately from whether the binding accepts them |

---

## 2. The closure checklist

Phase 3.7 left three lists. Each item is answered in this document, and no item is left as "to be decided".

| # | open item | answered in |
|---|---|---|
| **P1** | hash-neutral presentation gating vs hash-moving model binding | §3.4 — neither; authorization inside `params` |
| **P2** | capability schema fixes X1–X7 | §4 |
| **P3** | runtime availability derivation | §5 |
| **P4** | receipt `classificationRegistryVersion` + digest | §6 |
| **P5** | `engineVersion` compatibility policy | §7 |
| **B1** | no mechanism→model binding exists | closed by P1 (§3) |
| **B2** | live RPC read in the browser render path | closed by P3 (§5) |
| **B3** | capability schema internally inconsistent | closed by P2 (§4) |
| **B4** | no decision on hash-neutral vs hash-moving binding | closed by P1, and its cost is smaller than Phase 3.7 believed (§3.4, §10) |
| **B5** | `verified-unsupported` ambiguous between "record says false" and "no record" | closed by P2, rule R7 (§4.3) |
| **B6** | verification coupled to the engine on disk; version label is only a label | closed by P5 (§7) |
| **B7** | no safety control exists at any layer | closed by §8 (seven layers) |
| **X1–X7** | schema contradictions | each named and resolved in §4.2 |

---

## 3. P1 — the binding contract

### 3.1 The question, stated exactly

The brief names the path `registry mechanism → classification result → engine model selection →
simulation output → UI rendering`. Measured today, the first two links do not exist and the third is not
connected to them:

| link | exists? | evidence |
|---|---|---|
| registry mechanism | **no** | no registry file, no registry type, no loader — **measured**: 0 matches for `mechanismId`/`modelAvailable`/`verified-supported`/`classificationRegistry`/`economicallyValidated` across `core/`, `adapters/`, `application/`, `app/`, `scripts/` |
| classification result | **no** | same |
| engine model selection | **yes** | `selectModel(input.pool.type, params.model)` — `core/engine/simulate.ts:64` |
| simulation output | **yes** | `output.model` carries `{model, isConservative, reason}` |
| UI rendering | **yes** | `result-figures.ts`, `assumptions.ts` read `output.model.model` / `.isConservative` |

**Measured:** `SimulateInput` has exactly six fields — `pool, candles, params, config, now, resultId`
*(read: `core/types/simulate-io.ts:19-28`)*. There is no field through which a classification can reach
the engine.

**Measured:** `params.model` is read in exactly two non-test places, neither validating it —
`core/engine/clamp-params.ts:46` (pass-through) and `core/engine/simulate.ts:64` (into `selectModel`).

So P1 is not "should we add a field". It is: **which field, at which layer, and what does adding it cost in
hash terms.** The candidates differ only in that answer.

### 3.2 The four candidate contracts

| id | contract | where the authority lives | where it is committed |
|---|---|---|---|
| **M1** | *resolved-mechanism* — replace `SimulateInput.pool.type` with the registry's resolved family | engine input `pool` | `snapshotHash` is unaffected; `result` changes where the family differs from `pool.type` |
| **M2** | *authorization-object, outside the hash* — add `SimulateInput.authorization`, not hashed | engine input, new field | **nowhere** — not in `params`, not in `result` |
| **M3** | *assertive* — engine runs as-is; refuse unless `output.model.model` equals the authorized model | application layer | nothing new; the authorization is a check, not an input |
| **M4** | *authorization-object inside `params`* — `params.authorization = {mechanismId, family}` | `params` | `resultHash` (because `params` is hashed) and the receipt (because `params` is stored) |

M2 is included because it is the design the brief's phrase "authorization object" most literally suggests,
and it is the one that fails. M3 is included because it is the cheapest, and it is the one that cannot fix
the `unknown` case. M4 is the recommendation. All four were measured.

### 3.3 Measured: what each candidate actually does

Nine committed snapshots, one request per snapshot, `resultHash` recomputed with the repo's own
`buildReceipt`. "same" means the bound run's `resultHash` equals the unbound run's on the same snapshot.

**Resolved-mechanism (M1), authoritative family from the Standard S resolution:**

```
pool      date        dex                     snapshot.type  family  today  bound  hash-same
13MEx6gj  2026-12-04  meteora                 unknown        dlmm    cp     refuse n/a
3ucNos4N  2026-12-02  raydium-clmm            clmm           clmm    clmm   clmm   true
3ucNos4N  2026-12-04  raydium-clmm            clmm           clmm    clmm   clmm   true
4sC7TFsm  2026-12-02  pancakeswap-v3-solana   clmm           clmm    clmm   clmm   true
4sC7TFsm  2026-12-04  pancakeswap-v3-solana   clmm           clmm    clmm   clmm   true
Czfq3xZZ  2026-12-02  orca                    clmm           clmm    clmm   clmm   true
Czfq3xZZ  2026-12-04  orca                    clmm           clmm    clmm   clmm   true
DPAU7wDy  2026-12-04  meteora                 unknown        dlmm    cp     refuse n/a
FjuBy7jj  2026-12-04  raydium-clmm            clmm           clmm    clmm   clmm   true

snapshots total                                                        = 9
Standard-S family = clmm (promotable to verified-supported)            = 7
of those, binding leaves resultHash identical                          = 7
of those, binding moves resultHash                                     = 0
snapshot.type = unknown                                                = 2
of those, binding refuses (no DLMM model)                              = 2
```

**This looks like a free lunch and it is not.** M1 is hash-neutral on exactly the seven snapshots that
Standard S can promote, because there the resolution *agrees* with what `pool.type` already implies. It
says nothing about the two snapshots that actually carry the A5 defect. And it does not stop a
deliberately wrong request:

**Measured — adversarial request `params.model = "cp"` on the concentrated fixture pool:**

| mechanism | verdict | model actually run | `resultHash` | equals stored fixture? |
|---|---|---|---|---|
| **M1** resolved-mechanism | **ACCEPT** | **`cp`** | `sha256:2aa6806f…2f7261` | **no** |
| **M2** authorization outside hash | ACCEPT | `clmm` | `sha256:c7ade67e…bbd5b2` | yes |
| **M3** asserted | **REFUSE** — `engine chose "cp" but raydium:poolstate-clmm authorizes "clmm"` | — | — | — |
| **M4** authorization inside `params` | **REFUSE** under the adopted contract (rule A2, §3.4). The probe's own M4 variant *overrode* the request to `clmm` and reproduced `c7ade67e…`; the contract adds the refusal instead, because silently replacing a caller's request hides the defect rather than reporting it | — | — | — |

> **Measured, and this is a correction to Phase 3.7's framing:** resolving `pool.type` to the correct
> mechanism family does **not** stop the A5 defect. M1 accepted a request that asks for the naive curve on
> a concentrated pool and produced `sha256:2aa6806f…2f7261` — the same hash Phase 3.7 measured from a
> forged receipt that the verifier calls `MATCH`. Replacing one free field (`pool.type`) with a resolved
> value leaves the *other* free field (`params.model`) free. A binding that fixes only the first is a
> binding with a hole in it.

**Measured — M2 is hash-neutral and worthless as a commitment.** M2 runs the authorized model, so the
*output* is right, but the authorization is not in `params` and not in `result`. A receipt issued under M2
is byte-identical to one issued without any authorization at all (`sha256:c7ade67e…bbd5b2`, the stored
fixture). A reader cannot tell which classification authorized it, and a forger can strip the
authorization with no detectable change. M2 is *consistency only*, in the exact sense Phase 3.7 §6.3
defined.

**Measured — M3 cannot fix the `unknown` case.** M3 never rewrites an input, so `selectModel` still forces
`cp` when `snapshot.pool.type === "unknown"`. On SKHY/USDC (`DPAU7wDy…`, `type: "unknown"`):

```
registry says clmm, snapshot says unknown
as stored : model cp,   ilUsd -51.73951077203087
forced    : model clmm, ilUsd -806.6927118789368
assertive binding verdict = REFUSE
ratio of IL magnitudes    = 15.59x
```

M3 refuses the run, which is *safe* — but it refuses it **forever**, because nothing in M3 can ever make
the engine run `clmm` on that snapshot. That is Phase 3.7's X7 "reading 2", and it means the registry can
never rehabilitate the two pools it exists for. Refusing forever is not a fix; it is a permanent
`unresolved` with extra steps.

### 3.4 Decision: the authorization object lives inside `params`

**Adopted: M4, with M3's assertion retained as a post-condition.** The contract:

```
SimParams gains ONE optional field:

  readonly authorization?: {
    readonly mechanismId: string;
    readonly family: MechanismFamily;      // "clmm" | "cp" | "dlmm" | "other"
  }
```

and **one total function** in `core/`:

```
resolveEngineModel(family): "cp" | "clmm" | null
  clmm  -> "clmm"
  cp    -> "cp"
  dlmm  -> null        (no engine model exists)
  other -> null
```

The engine derives the model from `params.authorization.family`, **not** from `pool.type` and **not** from
`params.model`. `params.model` is demoted to a cross-check. `snapshot.pool.type` is demoted to a
cross-check. Three mandatory rules make the demotion enforceable:

- **A1.** If `authorization` is present and `resolveEngineModel(family)` is `null`, refuse — there is no
  model to run, so the classification is `verified-unsupported` and no simulation is authorized.
- **A2.** If `authorization` is present and `params.model !== resolveEngineModel(family)`, refuse — the
  params are internally inconsistent, which is a defect in the caller, not a preference to honour.
- **A3.** If `authorization` is present and `snapshot.pool.type` is `"clmm"` or `"cp"` and differs from
  `family`, refuse. If `snapshot.pool.type` is `"unknown"`, **there is no conflict** — absence is not
  disagreement, and this is precisely the case the design exists to fix.

If `authorization` is **absent**, the engine behaves exactly as it does today: `selectModel(pool.type,
params.model)`. That branch is the legacy path, and §7 measures it byte-identical.

**Why inside `params` and not a sibling input field.** `params` is the only place that is *both* hashed by
`buildReceipt` and *stored in the receipt*:

```
buildReceipt payload = { engineVersion, snapshotHash, params, result }     (measured: build-receipt.ts:61-66)
Receipt fields       = resultId, engineVersion, snapshotHash, pool, date, params, resultHash, createdAt
```

A sibling field on `SimulateInput` would be an input to the arithmetic that the hash does not cover, which
is the same category error as hashing `createdAt` in reverse — the hash would then claim *less* than the
computation used. Inside `params` it is carried, committed, and checkable.

**Measured — a registry-less verifier reproduces a receipt for the `unknown` pool.** This is the
measurement that closes X7, and it is the one Phase 3.7 said was impossible:

```
snapshot.pool.type       = unknown
receipt params.family    = clmm
issuance model           = clmm (authorized)
verifier model           = clmm
stored   sha256:dc10762bf0909c0a1423df6f3726df743516a877b639ca9ecd1b7c1927571180
computed sha256:dc10762bf0909c0a1423df6f3726df743516a877b639ca9ecd1b7c1927571180
MATCH                    = true
```

The verifier has no registry, no classification code, and no network. It replays the receipt's own
`params`, which carry the family, and gets the same bytes. **X7 is closed hash-neutrally with respect to
`snapshotHash`.**

**Measured — the authorization is tamper-detectable.**

```
edit params.mechanismFamily  clmm -> cp
verifier MATCH = false
```

Editing the family changes the recomputed hash, so the edit is **detected**. That is *reproducibility*
detecting tampering. It is not authenticity: someone who rewrites the family and recomputes the hash
produces a new self-consistent receipt, and only the on-chain memo (never written) could tell the two
apart. §6.3 keeps that distinction.

**Measured — what M4 costs, stated plainly.**

| artefact | effect |
|---|---|
| `snapshotHash` | **unchanged** — no snapshot file is edited |
| stored fixture `resultHash` | **unchanged** — `sha256:c7ade67e…bbd5b2`, because the fixture's `params` object has no `authorization` field *(measured: re-issuing with the old params object reproduces it exactly)* |
| new receipts issued with an authorization | **move** — `params` is hashed, so adding the field changes the payload *(measured: 0 of 7 identical, 7 of 7 changed across the promotable snapshots, even where the family agrees with `pool.type`)* |
| the verifier | **unchanged code path** — it replays `receipt.params` and needs no registry |
| the engine | **changes** — `selectModel` gains the family as its input; `clampParams` must carry the new field |

The last row is the one that must not be missed. **Measured trap:** `clampParams` returns a **fixed object
literal** listing all eight current `SimParams` fields (`core/engine/clamp-params.ts:38-51`). A new field
added to the `SimParams` type but not to that literal is **silently dropped before `simulate` reads it**,
and the run would then take the legacy branch while the receipt's `params` still carried the
authorization — producing a receipt that does not reproduce. Any implementation of P1 must add the field
to `clampParams` **and** have a test that fails when a `SimParams` field is not carried through.

### 3.5 The eight sub-requirements of the binding contract

The brief asks for a typed contract with eight sub-requirements. Each is stated as a testable claim.

| # | sub-requirement | how it is satisfied | how it is checked |
|---|---|---|---|
| **1** | The engine's model must come from the classification, not from the caller | `resolveEngineModel(authorization.family)` replaces `pool.type` as the model input | T6/T8 (§11) assert `output.model.model === resolveEngineModel(family)` through `runSimulation`, not by hand |
| **2** | A caller's disagreeing `params.model` must not be honoured | rule A2 refuses | T7 asserts a refusal, not a silent override |
| **3** | A snapshot with `type: "unknown"` must be bindable | rule A3 treats `unknown` as absence, not conflict | T8 — this is the assertion that fails on today's tree |
| **4** | The binding must be committed, not decorative | the authorization is inside `params`, which `resultHash` covers and the receipt stores | T15 asserts a receipt with no authorization is not `verified-supported`; T17 asserts an edited family is a mismatch |
| **5** | The binding must be reproducible without the registry | measured, §3.4 (`MATCH = true`) | T15 replays the fixture; a new test replays a bound receipt with no registry loaded |
| **6** | The binding must not invalidate stored receipts | absent authorization ⇒ legacy branch; measured byte-identical | T16 asserts all 9 snapshots replay byte-identically with no authorization |
| **7** | The family→model mapping must be total and single-valued | one function, four inputs, four outputs | T2 asserts totality; T1 asserts no capability may name a model the function would not return |
| **8** | The authorization must not be constructible by the UI from untrusted input | it is attached by `runSimulation` after classification, never parsed from the URL | T10 asserts `resultParams` cannot produce an authorization; `FIELD_ORDER` has no such key |

### 3.6 Why the other two candidates are rejected, in one line each

- **M1 resolved-mechanism alone** — **measured** to accept `params.model = "cp"` on a concentrated pool
  and produce the forged hash `sha256:2aa6806f…2f7261`. It closes half the hole.
- **M2 authorization outside the hash** — **measured** to produce a receipt byte-identical to one with no
  authorization at all. It commits nothing.
- **M3 asserted alone** — **measured** to refuse the two `unknown` pools permanently, which is the X7
  "reading 2" dead end. Retained as a **post-condition** of M4, not as the contract.

---

## 4. P2 — the canonical registry schema

### 4.1 The schema

Two files, both committed, both read offline:

```
data/registry/registry.json          the registry
data/evidence/<evidenceId>.json      one immutable artifact per observation
```

```
ClassificationRegistry {
  registryVersion: string                  // semver; OUTSIDE both hashes
  network: NetworkId                       // "solana-mainnet"
  programs:    Record<ProgramId, ProgramRecord>
  layouts:     Record<LayoutKey, LayoutRecord>        // LayoutKey = `${programId}:${space}:${discriminator}`
  mechanisms:  Record<MechanismId, MechanismRecord>
  capabilities: Record<MechanismId, CapabilityRecord>
  pools:       Record<PoolKey, PoolRecord>            // PoolKey = `${network}:${poolAddress}`
  evidence:    Record<EvidenceId, EvidenceRecord>
}

ProgramRecord {
  programId: string
  network: NetworkId
  venueLabel: string
  documentedMechanisms: MechanismId[]      // may be > 1; Orca and DAMM v1 require this
  programDataHash: string | null           // optional upgrade detector
  sources: EvidenceId[]
}

LayoutRecord {
  programId: string
  space: number
  discriminator: string                    // 8 bytes, hex
  accountType: string                      // "Whirlpool" | "PoolState" | "LbPair" | ...
  decodePredicateId: string                // id of a committed predicate in core/
  sources: EvidenceId[]
}

MechanismRecord {
  mechanismId: string
  family: "clmm" | "cp" | "dlmm" | "other" // the ONLY field the engine consumes
  label: string                            // user-facing, English
  sources: EvidenceId[]
}

CapabilityRecord {
  mechanismId: string
  modelAvailable: boolean
  engineModel: "cp" | "clmm" | null        // REQUIRED non-null iff modelAvailable
  formulaPath: string | null               // REQUIRED non-null iff modelAvailable; under core/engine/il/
  testPath: string | null                  // REQUIRED non-null iff modelAvailable
  economicallyValidated: boolean           // true requires economicValidationArtifactPath
  economicValidationArtifactPath: string | null
  sources: EvidenceId[]
}

PoolRecord {
  poolAddress: string
  network: NetworkId
  observedProgramId: string
  observedSpace: number
  observedDiscriminator: string
  layoutKey: string
  selectorReadings: { predicateId: string; value: string; artifactPath: string }[]
  mechanismId: string | null               // resolved, or null
  mechanismStatus: "verified" | "documented" | "inferred" | "unresolved"   // PROVENANCE ONLY
  unresolvedReasons: UnresolvedReason[]
  evidenceId: EvidenceId                   // the getAccountInfo artifact this entry rests on
  observedAt: string
  expiresAt: string | null
  supersedes: string | null
  lastRefresh: { status: AvailabilityState; observedAt: string; detail: string } | null
}

EvidenceRecord {
  id: string
  kind: "rpc-getAccountInfo" | "vendor-doc" | "source-code" | "coingecko-api"
  artifactPath: string | null              // null => not reproducible offline
  url: string | null
  observedAt: string
  verificationStatus: "verified-in-repo" | "measured-external" | "documented-external" | "inferred"
  externalEvidenceReproducible: boolean    // true only when artifactPath holds the bytes
}
```

### 4.2 The seven contradictions, each resolved by name

| # | contradiction | resolution |
|---|---|---|
| **X1** | §1.1 names `mechanisms[mechanismId].modelAvailable`; §2.3/§2.9 name `capabilities[mechanismId]` | **`capabilities` is the single name for model availability.** `mechanisms` exists and holds *identity* (`family`, `label`) only — a different question. A mechanism with no capability record is a meaningful state (rule R7). |
| **X2** | `capabilities` declared as an array, indexed as a map | `Record<MechanismId, CapabilityRecord>`. There is no array form anywhere in the schema. |
| **X3** | no `model` / `engineModel` field | `engineModel` added, required when `modelAvailable` is true, and constrained by rule R2 to equal `resolveEngineModel(family)`. |
| **X4** | `economicallyValidated: false` declared as a literal type | `economicallyValidated: boolean` plus `economicValidationArtifactPath: string \| null`, with rule R4: `true` requires a committed artifact. It is still `false` everywhere today, but the field can now record a future validation without a schema change. |
| **X5** | three overlapping sources of truth for support | `pools[].modelSupport` **deleted**. `mechanismStatus` retained as **provenance only** and explicitly not an input to classification. `capabilities[].modelAvailable` is the single source. Classification is **derived** by the pure function in §4.4, never read from a stored field. |
| **X6** | "fails 4" ambiguous between record-present-false and record-absent | rule R7: `verified-unsupported` requires a **present** `capabilities[mechanismId]` with `modelAvailable === false`. A missing record is `unresolved` with reason `capability-record-absent`. |
| **X7** | §3.4 step 6 covers only "`clmm` vs `cp`"; `unknown` is not covered | rule R9 + P1 rule A3: `snapshot.pool.type === "unknown"` is an **absence**, not a conflict. The resolved family supplies the model, and §3.4 measured that a receipt issued this way reproduces without the registry. |

### 4.3 The twelve mandatory rules

Each rule is stated so that a test can reject a violation. A rule that no test can reject is a comment.

| # | rule | why it exists | test |
|---|---|---|---|
| **R1** | `modelAvailable === true` ⟺ `formulaPath !== null` ⟺ `testPath !== null` | Phase 3.7 §5.2 — four combinations exist, two are coherent | T1 |
| **R2** | For every capability, `engineModel === resolveEngineModel(mechanisms[mechanismId].family)`. A capability may not name a model the family function would not return | closes X3; prevents a capability from authorizing the naive curve on a concentrated mechanism, which §3.3 measured as the surviving A5 hole | T1, T2 |
| **R3** | `formulaPath` must resolve to an existing file under `core/engine/il/`, and `testPath` must exist | Phase 3.7 §5.2 rules 2–3 | T2 |
| **R4** | `economicallyValidated === true` requires `economicValidationArtifactPath` to name a committed file | closes X4 | T1 |
| **R5** | The set of non-null `engineModel` values must be a **subset** of `RequestedModel` (`"cp"` / `"clmm"`). Equality is reported as a gap, not asserted | Phase 3.7 §5.2 rule 4 — subset prevents a false claim; equality would fail today because `cp` is unreachable from any capability | T2 |
| **R6** | `pools[].mechanismStatus` is provenance only. No code path may read it to produce a classification | closes X5 | T3 (grep + a type-level test that the derivation takes `pools` and `capabilities`, never `mechanismStatus`) |
| **R7** | `verified-unsupported` requires `capabilities[mechanismId]` to be **present** with `modelAvailable === false` | closes X6 and B5 | T3 |
| **R8** | A pool entry's `evidenceId` must resolve to an `EvidenceRecord` with `externalEvidenceReproducible === true` and `verificationStatus === "verified-in-repo"` before any `verified-*` state is possible | Standard S conditions 2 and 5 | T4, T5 |
| **R9** | `snapshot.pool.type === "unknown"` is an absence, not a conflict. A `verified-*` state is possible only when the resolved family is present in `params.authorization` | closes X7 | T8 |
| **R10** | Every `expiresAt` in the past yields `unresolved` with reason `stale-evidence`, regardless of every other field | Phase 3.6 §2.7 default-deny | T5 |
| **R11** | The registry file must be schema-valid at build time; an invalid registry fails the build, not the page | a malformed committed file is a repo defect | T1 |
| **R12** | The classification derivation must not call `fetch`, import `@solana/*`, or read the clock | Phase 3.6 §3.5's no-silent-failure rule, and the architecture fences | T17 |

### 4.4 The derivation, as one pure function

```
classify(pool, registry, snapshot, now) -> Classification

  1. entry = registry.pools[`${network}:${pool}`]
     if absent                         -> unresolved, reason "registry-entry-absent"
  2. if entry.expiresAt !== null && entry.expiresAt <= now
                                       -> unresolved, reason "stale-evidence"          (R10)
  3. evidence = registry.evidence[entry.evidenceId]
     if absent || !evidence.externalEvidenceReproducible
        || evidence.verificationStatus !== "verified-in-repo"
                                       -> unresolved, reason "evidence-not-committed"   (R8)
  4. if entry.mechanismId === null     -> unresolved, reason from entry.unresolvedReasons
  5. mechanism = registry.mechanisms[entry.mechanismId]
     capability = registry.capabilities[entry.mechanismId]
     if capability absent              -> unresolved, reason "capability-record-absent"  (R7)
  6. if snapshot.pool.type is "clmm" or "cp" and !== mechanism.family
                                       -> unresolved, reason "snapshot-type-conflict"
     if snapshot.pool.type is "unknown"
                                       -> NO conflict; continue                          (R9)
  7. if capability.modelAvailable === false
                                       -> verified-unsupported
  8. -> verified-supported
```

Step 6 is the whole of X7, and it is three lines. Phase 3.7 could not write it because its contract had no
way to carry the family past the check; P1 supplies that.

---

## 5. P3 — the three-axis, offline-first design

### 5.1 Three axes, not one

| axis | question | who evaluates it | where it runs | today |
|---|---|---|---|---|
| **H — historical snapshot availability** | can this build read the committed candle file for this pool and date? | the browser | static `fetch("/data/snapshots/…")` | **exists** — `app/src/state/snapshot-store.ts`, with `idle/loading/ready/empty/error` states and a reason per failure |
| **E — classification evidence availability** | is there a committed, non-expired, offline-reproducible registry entry for this pool? | the browser | static `fetch("/data/registry/registry.json")` (proposed) | **does not exist** |
| **R — live RPC availability** | can a fresh `getAccountInfo` be obtained right now? | the **maintainer** | `scripts/`, never the browser | **does not exist for this purpose** |

**Measured, re-confirmed this session:** the browser has no RPC path and no place to put one.

| check | result |
|---|---|
| `@solana/*` imports anywhere under `app/` | **0** |
| `import.meta.env` / `VITE_*` under `app/` | **0** |
| every `fetch` in `app/src` | **8 sites, all static `/data/*` paths** |
| `adapters/solana/rpc.ts` `readMemo` consumers | **3 grep hits total, none in `app/`** |
| `data/registry/` exists | **no** |
| `data/evidence/` exists | **no** |

### 5.2 The maintainer workflow

This is the whole of R, and it never runs at request time.

| step | what happens | where | committed? |
|---|---|---|---|
| 1 | maintainer runs a new `scripts/registry.mjs` for a target pool | maintainer workstation | — |
| 2 | script calls `getAccountInfo` **paced**, with one re-check on a null result | maintainer workstation | — |
| 3 | script writes `data/evidence/<evidenceId>.json` — the raw recorded response | repo | **yes** |
| 4 | script re-decodes the bytes with the committed predicate and writes the readings into the registry entry | repo | **yes** |
| 5 | maintainer reviews the diff and commits; the registry version increments | repo | **yes** |
| 6 | browser reads `data/registry/registry.json` as a static file | browser | — |

**Pacing is not optional.** Phase 3.4 measured that an unpaced sweep reported `4sC7TFsm`, `si9vpHXM` and
`u2i6HFT` as `NOT FOUND` when all three exist. A negative must be re-verified before it is written, or the
registry will record a false `invalid-absent`.

### 5.3 The evidence artifact format

One file per observation, immutable, never edited:

```
{
  "id": "rpc-DPAU7wDy-2026-12-06T01:00:00Z",
  "kind": "rpc-getAccountInfo",
  "network": "solana-mainnet",
  "poolAddress": "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi",
  "rpc": { "endpoint": "<host only, never a key>", "commitment": "confirmed" },
  "slot": 0,
  "observedAt": "2026-12-06T01:00:00Z",
  "accountInfo": {
    "owner": "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
    "lamports": 0,
    "space": 904,
    "dataBase64": "…",
    "executable": false,
    "rentEpoch": 0
  }
}
```

**Measured facts the format must accommodate:** discriminators are Anchor `sha256("account:<Name>")[:8]`
and are **not globally unique** — `PoolState` (`f7ede3f5d7c3de46`) appears on five programs and `Pool`
(`f19a6d0411b16dbc`) on three. So the artifact records `owner` **and** `space` **and** the raw bytes; a
discriminator alone is a layout selector, never a mechanism key.

**No API key, ever, in a committed artifact.** The `rpc.endpoint` field records the host only.

### 5.4 Refresh, expiry, and the update process

| situation | what happens | where it is decided |
|---|---|---|
| account bytes changed since the artifact | the decode predicate returns a different discriminator or space than `observedSpace`/`observedDiscriminator` → `unsupported-version` | build time, by the evidence re-decode test |
| program upgraded (`programDataHash` changed) | every entry for that program is re-verified before use; `verified-*` suspended until re-run | build time |
| entry past `expiresAt` | `unresolved`, reason `stale-evidence` | **read time**, by R10 — this is the only expiry rule the browser applies |
| maintainer could not reach the chain | `lastRefresh = { status: "retryable-unreachable", observedAt, detail }` is **recorded in the registry**; the browser shows `unresolved` with reason `evidence-refresh-failed` | commit time |
| new pool, no entry | `unresolved`, reason `registry-entry-absent` | read time, by default-deny |
| mechanism re-reads differently | new entry supersedes; old entry retained with `supersedes`; pool `unresolved` until committed | commit time |

**The one rule that matters most:** `retryable-unreachable` is a **maintainer-time** outcome recorded as
data. It never reaches the user as a chain error, because the user is not making a chain call. Phase 3.6
§3.5's rule — *no RPC failure becomes a classification result* — is preserved exactly; what changes is
that the failure is recorded at commit time instead of attempted at render time.

### 5.5 Why Phase 3.6 §3.4 step 3 had to be amended

Applied as written, step 3 ("if evidence is missing or expired, attempt a live read") does this today:

1. Load the committed snapshot → succeeds for all 9 files.
2. Resolve evidence → fails for all 9, because no registry exists and no snapshot records
   program/layout/selector (**measured**: 0 of 9 snapshots contain any of `programId`, `owner`,
   `tickSpacing`, or a selector field; snapshot `pool` keys are exactly `address, name, dex, type,
   reserveInUsd, poolCreatedAt, feeTier`).
3. Attempt a live read → in the browser, there is nothing to attempt.
4. Availability becomes `retryable-unreachable`.
5. §5.6 renders *"the chain could not be reached; try again"* with **no figure**.

**Inferred:** every pool, every screen, would render a chain-unreachable refusal. The offline demo — the
product's entire trust argument — would be destroyed by a policy step written for a maintainer's
workstation and placed in the browser's render path. The amendment moves *where* the state is decided; it
does not rename a single state.

### 5.6 What must never be built

A browser RPC client, a serverless proxy for one, an environment variable holding a key, or a "try again"
button that implies the user can trigger a chain read. Each adds a network dependency the trust story
exists to avoid, and each makes the judge's offline path conditional.

---

## 6. P4 — the receipt ↔ registry commitment

### 6.1 Field by field

| field | where it lives | inside `resultHash`? | inside `snapshotHash`? | what it establishes |
|---|---|---|---|---|
| `resultId` | receipt | **no** | no | identity only; a locator |
| `createdAt` | receipt | **no** | no | the clock; deliberately excluded so the hash does not move with time |
| `engineVersion` | receipt **and** `result` | **yes, twice** | no | the arithmetic label — **measured**: a bump moves `resultHash` (§6.2) |
| `snapshotHash` | receipt, in the payload | **yes** | — | which committed file |
| `pool`, `date` | receipt | **no** | no | locators for the verifier |
| `params` (incl. `authorization`) | receipt, in the payload | **yes** | no | the question asked, **and now the mechanism that answered it** |
| `result` | payload only | **yes** | no | the computation |
| `classificationRegistryVersion` | receipt, **outside** the hash | **no** | no | which registry gated the run — **consistency only** |
| `classificationRegistryHash` | receipt, **outside** the hash | **no** | no | drift between the file the UI used and the file in the repo — **consistency only** |
| `pool.type`, `dex` | snapshot | no | **yes** | the recorded venue claim; a cross-check |
| `programId`, layout, selector | **nowhere** | no | **no** | not recorded in any committed file |

**Measured — the receipt carries no classification today:**

```
receipt keys = resultId, engineVersion, snapshotHash, pool, date, params, resultHash, createdAt
contains pool.type?        = false
contains mechanism?        = false
contains classification?   = false
contains registry version? = false
```

### 6.2 Measured: the version string enters the hash twice

This is the measurement that makes P5 hard, and Phase 3.7 recorded only half of it.

```
config.version 1.0.0 resultHash = sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
config.version 1.0.1 resultHash = sha256:be78bae7ed74bf9137511de32c31a5a68bfe30aa9c38d07d8b0fe7ba3c8ecdbf
identical?                      = false
output.engineVersion 1.0.0      = 1.0.0
output.engineVersion 1.0.1      = 1.0.1
```

and through the verifier's own `recompute()` path:

```
=== replay with config.version bumped to 1.0.1 ===
computed resultHash = sha256:dbbdb64231369ee2555d7ece04118b961b3fd83344afd03660336e5ef06124c2
stored   resultHash = sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
match               = false
output.engineVersion= 1.0.1
receipt label used  = 1.0.0
verifier findings   = 2
  - receipt.engineVersion 1.0.0 differs from this verifier's 1.0.1.
  - resultHash differs: the engine output, the params, or the snapshot changed since the receipt was written.
```

**Measured:** a version bump breaks the fixture **twice** — once as a `compareReceipt` finding
(`scripts/lib/verify-report.mjs:50`), once as a `resultHash` mismatch, because `SimulateOutput.engineVersion`
is inside `result` and `result` is hashed. Phase 3.7 §4.3 said a bump "produces a finding"; it is worse
than that. **Inferred:** any bump requires the fixture to be re-recorded, which is forbidden in this phase.

### 6.3 Consistency, reproducibility, authenticity

| property | question | established by | held today |
|---|---|---|---|
| **Consistency** | do these artefacts agree with each other? | cross-checking a receipt field against the snapshot, or a registry digest against the registry file | **partially** — snapshot/receipt cross-check exists; registry cross-check does not |
| **Reproducibility** | can a third party re-derive the same bytes from committed inputs? | recomputing the hash from the committed snapshot, params and engine | **yes** for the fixture *(measured: MATCH)* |
| **Authenticity** | who produced this, and has it been altered since? | an external anchor the producer does not control — the on-chain memo | **no** — `scripts/stamp.mjs` has never been run |

**Measured — registry metadata on a receipt is accepted and undetected.** Five receipt variants, each fed
to `scripts/verify.mjs`:

| variant | `compareReceipt` findings | verifier exit | verdict |
|---|---|---|---|
| baseline | 0 | 0 | MATCH |
| `+classificationRegistryVersion` + `classificationRegistryHash` | 0 | 0 | MATCH |
| `+classification: "verified-supported"` + `mechanismId` | 0 | 0 | MATCH |
| `+poolType: "cp"` + a wrong `dex` | **0** | 0 | **MATCH** |
| `+classificationRegistryHash` of all zeros | **0** | 0 | **MATCH** |

`describeReceiptProblems` checks exactly eight fields (`resultId, engineVersion, snapshotHash, pool, date,
params, resultHash, createdAt`) and does not inspect extras. **Measured:** metadata outside `resultHash` is
editable without detection. Recording a registry digest is therefore **consistency**, and calling it
anything stronger would be false.

### 6.4 Decision

**Adopted, and stated as three separate commitments:**

1. **The mechanism authorization is inside `resultHash`**, because it is an input to the arithmetic. It
   travels in `params.authorization` (§3.4). This is the only field in the whole design that ties a receipt
   to the classification that authorized it, and it does so by *reproducibility*, not by assertion.
2. **The registry version and registry digest are outside `resultHash`**, as optional receipt fields. They
   answer "which registry was on screen", not "which arithmetic ran". Absence is tolerated for legacy
   receipts. **Measured:** they are editable without detection, so they are consistency fields and must be
   described as such in the UI copy and in `docs/methodology.md` when implemented.
3. **No per-pool `evidenceDigest` field.** Deferred: the registry hash already covers the artifact path, and
   each artifact is content-addressed by its own `dataBase64`. Adding a third digest buys nothing that the
   second does not, and each field is a new thing to get wrong.

### 6.5 What must never be said about the registry, ever

- It is **not** tamper-proof. It is a committed file outside both hashes.
- It is **not** receipt-bound in the cryptographic sense. The *authorization* is committed; the *registry
  entry* is not.
- It is **not** a second engine. Since P1, the engine consumes the authorization, but the authorization is
  an input, not a lookup the engine performs.
- A `MATCH` from `scripts/verify.mjs` **never** means the model was appropriate. **Measured:** a
  deliberately wrong-model receipt still prints `MATCH` (`sha256:2aa6806f…2f7261`, exit 0), and a receipt
  for an `unknown`-type pool still prints `MATCH` (`sha256:a1eb4b59…ae119f`, exit 0).

---

## 7. P5 — historical engine compatibility

### 7.1 The problem, restated with measurement

`scripts/verify.mjs` recomputes with **whatever engine is on disk** and copies the receipt's
`engineVersion` as a **label**:

```
const output = engine.simulate({ … params: receipt.params, config, … });
return engine.buildReceipt({ …, engineVersion: receipt.engineVersion, … }).resultHash;
```

*(measured: `scripts/verify.mjs:213-234`.)* There is no historical engine anywhere. **Measured:** `dist/`
is in `.gitignore` and `git ls-files dist` returns **0** files. The only receipt in the repo is
`tests/fixtures/receipt-sample.json`.

So "the fixture verifies" is a statement about **today's** engine, not a promise.

### 7.2 The four options

| option | mechanism | protects stored receipts? | protects the fixture? | cost |
|---|---|---|---|---|
| **A — retained engine artifacts** | commit `dist/engine-<version>.mjs` for each version; the verifier loads the one the receipt names | **yes**, exactly | yes | a bundle per version in the repo; `dist/` is gitignored today, so a new committed path is needed; every future version adds a file |
| **B — version acceptance window** | the verifier accepts a range of `engineVersion`s and still recomputes with the current engine | **no** — an arithmetic change still produces a mismatch; the window only silences the *label* finding | partially | small, but it fixes the wrong half: it hides the finding without making the bytes reproduce |
| **C — input-shape-scoped compatibility** | a receipt with no `authorization` takes the legacy derivation; a receipt with one takes the bound derivation. No version change is required for the legacy path | **yes**, and by construction | **yes** — measured byte-identical | the engine must keep both branches, forever, with a test pinning the legacy output |
| **D — re-record everything** | bump, re-record the fixture and every snapshot, regenerate every `resultHash` | **no** — old receipts are abandoned | yes, replaced | highest; also forbidden in this phase |

### 7.3 Recommendation: option C

**Adopted: C.** It is the only option that preserves both the fixture and stored receipts without
committing engine binaries, and it is the only one whose correctness is **measured rather than argued**:

```
=== M5 / M4 legacy replay, fixture ===
recomputed hash = sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
stored fixture  = sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
identical       = true
```

and across the committed set, a receipt issued under the legacy shape and replayed by the verifier's
own path reproduces for **all 9 snapshots, including the two whose `pool.type` is `"unknown"`**
*(measured: `p38-legacy-replay.mjs`, 9 of 9 identical)*. That 9 is deliberately distinguished from the
7-of-9 figure in §3.3: §3.3 counts snapshots the *binding* accepts, §7.3 counts snapshots the *legacy
replay* reproduces. They are different questions and the two `unknown` snapshots answer them differently —
the binding refuses them, the legacy branch replays them exactly.

**Why C is honest and not a fudge.** The version string is not being stretched to mean something new. It
is being read narrowly and explicitly: `engineVersion` names the arithmetic **for the input shape it was
issued under**. A receipt with no authorization was issued under the shape where `pool.type` selects the
model; replaying it under that shape is not a compatibility hack, it is the correct replay. The bound shape
is a **new input**, and new inputs get new receipts. §7.4 states the residual honestly.

**Why not A.** It is the strongest option and it is not needed *for this change*, because C costs nothing
here. A becomes necessary the moment a change alters the arithmetic for the **legacy** shape — for example
the A6b rename Phase 3.4 deferred, which moves `resultHash` `f593a614…`. Keep A on the table for that day;
do not pay for it now.

**Why not B.** Measured above: a bump produces **two** findings, one of which is a genuine `resultHash`
mismatch. A window that suppresses the label finding leaves the mismatch, which is the one that matters.

**Why not D.** It abandons every stored receipt and is forbidden in this phase.

### 7.4 The residual, stated rather than hidden

Option C does **not** answer "what happens when the legacy shape's arithmetic changes". That day is coming
— A6b is deferred precisely because it moves `resultHash`. The trigger and the decision are:

| trigger | required decision | when |
|---|---|---|
| any change to the arithmetic for the **legacy** shape | choose A (retain the old bundle) or D (re-record and abandon) | before that change is merged, not during it |
| the first bound receipt issued in production | decide whether `engineVersion` increments for the bound shape | at that commit |
| a DLMM model lands | it is a **new** family, so it is a new input shape, not a legacy change | out of scope here |

**Recommended for the first row: option A.** Retaining one committed bundle per legacy shape is cheap and
it is the only thing that makes an old receipt verifiable years later, which is the product's whole claim.
This document does not adopt it, because nothing in this phase changes legacy arithmetic.

### 7.5 Acceptance criteria for P5

| # | criterion | test |
|---|---|---|
| 1 | The fixture still returns `isMatch: true` with an unchanged `computedHash` and **zero** findings | T15 |
| 2 | All 9 committed snapshots replay byte-identically through the legacy branch | T16 |
| 3 | A receipt with no `authorization` produces one informational line, not a finding | T15 |
| 4 | A receipt with an `authorization` whose `family` disagrees with `params.model` produces exactly one finding naming both values | T17 |
| 5 | `config.version` is still `1.0.0` and no `resultHash` literal in the repo changed | §13 |
| 6 | The fixture file's bytes are pinned by digest, so a future refactor cannot quietly re-record it | T15 |

---

## 8. Seven independent safety control layers

Phase 3.7 §2.6 named three controls (C-a, C-b, C-c) and measured that **zero** exist. Seven are required,
because the A5 class of defect survived every previous layer: it passed the unit tests, it produced a
receipt the verifier called `MATCH`, and it rendered a `safe` band. Each layer below is independently
sufficient to prevent a specific artefact, and no layer depends on a later one.

| id | layer | where | what it prevents | independent of |
|---|---|---|---|---|
| **C-a** | `buildReceipt` refuses unless the classification is `verified-supported` | `application/build-receipt.ts` | **the receipt exists at all** for an unsupported or unresolved pool | the UI, the engine, the registry loader |
| **C-b** | `runSimulation` returns a **refusal value**, not a normal result, for non-supported states | `application/run-simulation.ts` | the output reaches the card shaped like a normal result | the render layer |
| **C-c** | a `check-guards` rule fails the build if an IL-derived `ResultFigure` is constructed without a classification input | `scripts/lib/guard-cases.mjs` | a **future** render path bypasses both | the current render code |
| **C-d** | the registry file is schema-validated at **build** time; an incoherent capability fails `check:arch` or a vitest | build | an incoherent `modelAvailable`/`engineModel`/`formulaPath` triple ever shipping | runtime |
| **C-e** | the registry loader is **default-deny**: absent, expired, malformed or non-reproducible ⇒ `unresolved` | `app/src/state/registry-store.ts` (proposed) | "we never looked" being reported as "we know it is unsupported" | the classification function |
| **C-f** | the **engine boundary** refuses when `params.authorization` and `params.model` and `snapshot.pool.type` disagree (rules A1–A3) | `core/engine/il/select-model.ts` + `core/engine/simulate.ts` | a caller bypassing the use case, e.g. `judge-lab`, `compare-venues`, `compute-resolution-gap` | the application layer |
| **C-g** | the verifier reports an **internal inconsistency** finding when a receipt carries an authorization and `params.model` disagrees with it | `scripts/lib/verify-report.mjs` + `application/verify-result.ts` | a receipt that is self-consistent in bytes but inconsistent in meaning | the registry, the UI, the app |

**Why C-a through C-c alone are not enough.** Phase 3.7 measured that `judge-lab`, `compare-venues`,
`compute-resolution-gap` and `verify-result` all call `simulate` directly with a caller-supplied
`SimParams`. A UI-only gate leaves four paths open. **C-f** closes them at the engine boundary, which is the
only layer all four share. **C-g** closes the case where a receipt was written before C-f existed.

**Why C-d and C-e are separate.** C-d is a **build-time** check on a committed file; C-e is a **read-time**
default-deny on data that may be absent. A build that passes C-d says nothing about a checkout where the
registry is missing, and a default-deny loader says nothing about whether the file it loaded is coherent.

**Why C-c must be a guard and not a test.** A test asserts today's figures are gated. A guard asserts that
the *next* figure cannot be added ungated. Phase 3.7's T4 is exactly this claim, and the existing
`check-guards` harness already has 13 guards and 5 positive controls, so the mechanism exists.

**Measured:** `check-guards` reports **13 guards held, 5 controls clean**, and **no classification guard
exists** — the 13 ids are `core-no-node-imports`, `core-no-upper-layers`, `core-no-god-files`,
`core-no-clock`, `core-no-randomness`, `core-no-io-globals`, `adapters-no-upward`, `app-no-coingecko`,
`app-no-node-apis`, `limit-max-params`, `limit-max-statements`, `limit-max-lines`, `limit-complexity`.
C-c would be the fourteenth.

---

## 9. The six-pool matrix: committed evidence vs external evidence

Nine snapshot files, six distinct pools, four DEX ids. **Measured this session:** snapshot `pool` keys are
exactly `address, name, dex, type, reserveInUsd, poolCreatedAt, feeTier`; types are `clmm` × 7 and
`unknown` × 2; no committed pool is `cp`; **no snapshot contains `programId`, `owner`, `tickSpacing` or any
selector field (0 of 9)**.

Program, layout and selector columns are **measured-external** (Phase 3.4 probes, not in the repo). They
are cited as provenance and are **not** promoted to `verified-in-repo`. Model capability is **measured**
from the repo. Final classification is under Standard S against the repo as it stands today.

| pool | snapshots | `dex` | `type` | program *(external)* | layout *(external)* | selector *(committed)* | model *(repo)* | evidence quality | **final today** | artifact still required |
|---|---|---|---|---|---|---|---|---|---|---|
| `13MEx6gj…YF5` MU/USDC | 12-04 | `meteora` | `unknown` | `LBUZKhRx…` | 904, `210b3162b565b10d` (`LbPair`) | **none** | none (DLMM) | program **measured-external**; mechanism **documented**; selector **absent** | **`unresolved`** | account bytes + DLMM decode predicate + Meteora citation + capability `dlmm: modelAvailable=false` → `verified-unsupported` |
| `DPAU7wDy…hgi` SKHY/USDC | 12-04 | `meteora` | `unknown` | `LBUZKhRx…` | 904, `210b3162b565b10d` (`LbPair`) | **none** | none (DLMM) | same | **`unresolved`** | same |
| `3ucNos4N…Uxv` SOL/USDC | 12-02, 12-04 | `raydium-clmm` | `clmm` | `CAMMCzo5…` | 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | program **measured-external**; mechanism **documented**; selector **absent** | **`unresolved`** | account bytes + concentrated decode predicate + Raydium citation + capability `clmm: modelAvailable=true` → `verified-supported` |
| `FjuBy7jj…Jza` SPCX/USDC | 12-04 | `raydium-clmm` | `clmm` | `CAMMCzo5…` | 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | same | **`unresolved`** | same |
| `4sC7TFsm…nQy` USDT/USDC | 12-02, 12-04 | `pancakeswap-v3-solana` | `clmm` | `HpNfyc2S…` | 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | program **measured-external**; mechanism **inferred** from layout identity; no public source | **`unresolved`** | account bytes + an **authoritative Pancake selector source**; without it, stays `unresolved` permanently |
| `Czfq3xZZ…4zE` SOL/USDC | 12-02, 12-04 | `orca` | `clmm` | `whirLbMi…` | 653, `3f95d10ce1806309` (`Whirlpool`) | **none** (`tickSpacing` absent) | `clmm` exists | program **measured-external**; mechanism **unverified** (Splash ambiguity) | **`unresolved`** | account bytes + decode `tickSpacing ≠ 32896` + capability → `verified-supported` |

**Summary — measured:** six `unresolved`, zero `verified-supported`, zero `verified-unsupported`. This is
unchanged from Phase 3.6 and is **not improved by this document**. A design cannot commit evidence; only a
recording run can, and this phase does not run one.

**The three facts that make the matrix hard, each measured:**

- **Program ID does not determine mechanism.** Orca `whir…` serves CLMM **and** Splash Pool with the same
  layout; DAMM v1 `Eo7WjKq…` serves constant-product **and** StableSwap via `curve_type`; the `PoolState`
  discriminator spans five programs including a constant-product one.
- **The `meteora` DEX id is not a mechanism key.** **Measured:** it spans 27 committed addresses, 26 owned
  by `LBUZ…` (DLMM) and 1 by `Eo7WjKq…` (DAMM v1).
- **A discriminator is a layout selector.** `PoolState` → `f7ede3f5d7c3de46` on five programs; `Pool` →
  `f19a6d0411b16dbc` on three.

---

## 10. Hash and migration impact, per decision

| decision | `snapshotHash` | stored fixture `resultHash` | new `resultHash` | `engineVersion` | what must be migrated | reversible? |
|---|---|---|---|---|---|---|
| **P1** authorization in `params` | **unchanged** *(measured: no snapshot edited)* | **unchanged** — `sha256:c7ade67e…bbd5b2` *(measured)* | **moves** when the field is present *(measured: 7 of 7 promotable snapshots)* | unchanged (legacy branch); bound branch decided in §7.4 | `clampParams` must carry the field; `selectModel` signature; `SimParams` type; receipt `params` now self-describing | **yes** — omit the field and the old bytes return |
| **P2** registry schema | none | none | none | none | a new `data/registry/` directory; a validator; twelve rules as tests | yes — delete the files |
| **P3** H/E/R offline | none | none | none | none | `data/evidence/`; a new store; a `scripts/registry.mjs`; amendment to Phase 3.6 §3.4/§3.5 | yes |
| **P4** registry fields outside the hash | none | none | none | none | two optional receipt fields; a verifier informational line | yes |
| **P5** option C | none | none | none for legacy | **no bump** | a test pinning legacy byte-identity for all 9 snapshots | yes |
| **C-a** receipt refusal | none | none | none | none | `buildReceipt` gains a required classification input | yes |
| **C-f** engine boundary | none | none | none | none | `selectModel` gains the family; three refusal rules | yes |
| **C-g** verifier finding | none | none | none | none | one new finding branch; must not fire on the fixture | yes |
| **A6b** `isConservative` → `mayUnderstateIl` | none | **moves** — `f593a614…` | moves | **bump required** | every `resultHash` literal; the fixture | no, unless option A |
| **Stage C** DLMM model | none | none if no snapshot edit | moves | bump | a new family, a new capability, a new formula and test | no |
| **re-recording a snapshot** | **moves** | moves | moves | bump | every `canonicalHash`, `data/index.json`, every dependent `resultHash` | no |

**The load-bearing rows.** P1 is the only decision that moves a hash, and it moves it **only for receipts
that carry the new field**. That is why §3.4 called it "the expensive blocker does not have to be paid":
the *stored* artefacts survive, and the cost is paid by *future* receipts, one at a time, as they are
issued.

**Measured — the alternative would have been much worse.** Changing `snapshot.pool.type` on MU/USDC from
`unknown` to `clmm` moves `snapshotHash` `sha256:edb4524b…8d32` → `sha256:4be7b60c…93f5`, which would
require re-recording that snapshot and every dependent hash. P1 does not touch it.

**Measured — an extra key on the snapshot moves `snapshotHash`; an extra key on `SimulateInput.pool` does
not move `resultHash`:**

```
extra keys on SimulateInput.pool:  resultHash unchanged? true
extra key on the snapshot file:    snapshotHash moves?    true
  stored   sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
  with key sha256:fe21aa3d1439d0781f420e8e53352a2b676eee94516bc426d79a17c1add17b7f
```

This is why the authorization goes in `params` and not in the snapshot: `params` is already hashed, so the
field is committed without a re-record.

---

## 11. The acceptance-test contract — seventeen areas

Each area is one claim, stated as setup / action / expected / defect prevented. The defect column is the
reason the test exists; a test whose defect is "none" is deleted.

### 11.1 Schema and registry integrity

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| **T1** | **Schema coherence** | a table of all eight `modelAvailable` × `formulaPath` × `testPath` combinations, plus two `economicallyValidated` cases | validate each against the schema | exactly the coherent combinations pass; incoherent ones fail naming the field | a capability that says "available" and names no formula, or names one and says unavailable |
| **T2** | **Capability totality and model authority** | every capability in the committed registry | resolve `resolveEngineModel(family)` and compare | every non-null `engineModel` is in `{"cp","clmm"}`; every `engineModel` equals `resolveEngineModel(family)`; `formulaPath`/`testPath` exist | a capability authorizing the naive curve on a concentrated mechanism — **measured** as the surviving A5 hole (§3.3) |
| **T3** | **`verified-unsupported` requires a present record** | two pools: one with `modelAvailable: false`, one with the capability record deleted | classify both | first is `verified-unsupported`; second is `unresolved` with reason `capability-record-absent` | "we never looked" reported as "we know it is unsupported" (B5, X6) |
| **T4** | **Default-deny on absence** | a registry with no entry for the pool | classify | `unresolved`, reason `registry-entry-absent`, no figure, no receipt | a pool being promoted by the absence of evidence |
| **T5** | **Default-deny on expiry** | an entry with `expiresAt` in the past and every other field valid | classify | `unresolved`, reason `stale-evidence`, regardless of `modelAvailable` | an expired entry still authorizing a receipt |

### 11.2 Binding

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| **T6** | **Binding wiring** | a `verified-supported` pool with `engineModel: "clmm"` | run through `runSimulation`, capture the `SimulateInput` the engine received | the input carried `params.authorization.family === "clmm"`; `output.model.model === "clmm"` | the binding being declared in a type and never executed (Phase 3.7 §2.7) |
| **T7** | **Adversarial disagreement** | the same pool, `params.model = "cp"` | run through `runSimulation` | a refusal naming both values; **not** a silent override, **not** a `cp` result | **measured today:** M1 accepts this and produces `sha256:2aa6806f…2f7261` |
| **T8** | **`unknown` snapshot type** | SKHY/USDC (`type: "unknown"`) with a capability `family: "clmm"` | run through `runSimulation` | `output.model.model === "clmm"` | **fails on today's tree**: `selectModel` forces `cp` before reading the request (`ilUsd −51.74` vs `−806.69`) |
| **T9** | **`clampParams` carries every field** | a `SimParams` with every field set to a distinguishable value | pass through `clampParams`, compare key sets | the output has exactly the input's keys; no field dropped | **measured trap:** `clampParams` returns a fixed literal and silently drops a new field (§3.4) |
| **T10** | **Authorization is not UI-constructible** | the result-page URL parser | parse a URL containing `authorization=…` and `model=cp` | neither reaches `SimParams`; `FIELD_ORDER` has no such key | a hand-edited link choosing its own model |

### 11.3 Output safety

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| **T11** | **Withheld IL-derived fields** | a `verified-unsupported` and an `unresolved` pool | build the result figure list | the eight fields `ilUsd, ilPct, netUsd, netPct, netVsHodlUsd, breakEvenDay, health.total, health.band` are absent or `withheld`; the set is enumerated from one derivation | a ninth IL-derived field shipping ungated |
| **T12** | **Withheld indirect surfaces** | same | render the result screen | the risk money rules, the cost-threshold line, the resolution Net line, the diagnosis panel and the venue Net clause are all withheld | a net figure reaching the screen through a panel that was not on the list |
| **T13** | **Band withheld unconditionally** | SKHY/USDC at width 5%, CP `borderline` 43.13 vs CLMM `out` 39.66 | render a non-supported result | no band renders at any width | a `safe` band over an unsupported IL — **measured** to flip at width 5% |
| **T14** | **Withheld ≠ missing ≠ zero** | a withheld figure and a genuinely unmeasurable figure | render both | two distinguishable states; neither renders `0`; each carries a reason | a withheld value presented as a measurement, or as `0` |
| **T15** | **Receipt refusal (C-a)** | `verified-unsupported` and `unresolved` classifications | call `buildReceipt` | throws, naming the classification and its reason | the receipt existing at all (T2 of Phase 3.7) |

### 11.4 Use case, legacy, and fences

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| **T16** | **Use-case refusal (C-b)** | a non-supported classification | call `runSimulation` | a refusal value with a reason; **not** an `{output, receipt}` pair | the output reaching the card shaped like a normal result |
| **T17** | **Legacy reproduction + offline fence** | the committed fixture, and all 9 snapshots replayed with **no** authorization | `verifyResult` and `simulate` | fixture `isMatch: true`, `computedHash` `sha256:c7ade67e…bbd5b2`, zero findings; all 9 replay byte-identically; the derivation imports no `@solana/*` and calls no `fetch`; the C-c guard rejects an ungated IL figure | a legacy receipt breaking on the binding change; and a classification path acquiring a network dependency |

**Why T17 combines three claims.** They share one setup (the committed tree, no registry, no network) and
one failure mode: the design ceasing to be offline-reproducible. Splitting them would produce three tests
that each half-cover the same guarantee.

**The render kind the withholding tests require.** `FigureValue` is today
`{kind:"text"} | {kind:"band"} | {kind:"missing"}` *(measured: `app/src/pages/result/result-figures.ts:47-50`)*.
**Proposed:** add `{ readonly kind: "withheld"; readonly value: MissingValue }`, distinct from `missing`.
The distinction is load-bearing: `missing` means *the data could not be measured*; `withheld` means *the
data exists and policy declines to show it*. Reusing `missing` for both would tell a reader the snapshot
lacks a value it contains, which is the same class of dishonesty as rendering `0`.

---

## 12. Verdict

> ## **READY FOR IMPLEMENTATION DESIGN**

The five questions that blocked Phase 3.7 are answered, each with a measurement rather than an argument:
**P1** (§3.4, with the `unknown`-pool reproduction measured), **P2** (§4, X1–X7 resolved by name and by
twelve executable rules), **P3** (§5, three axes, R removed from the render path), **P4** (§6, field by
field, with the tamper measurement), **P5** (§7, option C, with byte-identity measured). The seven
blockers B1–B7 each map to a section, and the seven contradictions X1–X7 each map to a rule. A later
implementation plan can be written from §3–§11 without choosing a contract.

**Three preconditions are attached, and they are execution conditions, not design gaps.** They are stated
so that "ready for implementation design" is not read as "ready to ship".

1. **No evidence artifact is committed.** Six pools are `unresolved` under Standard S and will stay so
   until a maintainer records `getAccountInfo` for each and commits it under `data/evidence/`. Until then
   **no pool can issue a receipt**, including the fixture pool. This is D7, unchanged.
2. **No DLMM model exists.** The two Meteora pools can reach `verified-unsupported`, never
   `verified-supported`, until a bin-crossing IL formula and its test exist. §3.4's measured reproduction
   for an `unknown` pool used a *hypothetical* DLMM capability mapped to the concentrated curve **to
   measure hash reproduction only**; it is not a DLMM result and must never be presented as one.
3. **The legacy-arithmetic compatibility policy is deferred, not decided.** §7.4 names the trigger (any
   change to the legacy shape's arithmetic, such as A6b) and recommends option A at that point. Nothing in
   this phase triggers it.

**What this verdict is not.** It is not a ratification of anything in this document. It is not
"ready for implementation". It is not a claim that the engineering is complete: no classification code, no
registry, no binding and no receipt compatibility exists — **measured: 0 matches** for every classification
identifier across `core/`, `adapters/`, `application/`, `app/` and `scripts/`.

**What changed from Phase 3.7's NOT READY, stated plainly.** Two things. First, P1 was answered with a
contract that Phase 3.7 did not consider, and that contract is cheaper: it leaves `snapshotHash` and the
stored fixture untouched, where Phase 3.7's option B would have invalidated every receipt. Second, the
measurement in §3.3 showed that Phase 3.7's option A (resolved-mechanism) does **not** stop the A5 defect,
which means the cheaper contract had to be found rather than assumed.

---

## 13. Verification

### 13.1 What this task did

| check | result |
|---|---|
| files created by this task | **exactly one inside the repo:** `docs/decision-package-phase3-8-architecture-closure.md`. Outside the repo, under `D:\Hackathon Project\`, this task wrote **twelve** files: ten `p38-*.mjs` probes (nine cited, one superseded — §1.4) and two structural audit scripts, `p38-doc-audit.mjs` and `p38-table-audit.mjs`, which check this document's own section coverage, identifier counts and Markdown table column consistency |
| files modified by this task | **none inside the repo** — the only repo write is this document; corrections to *this document's own* text before delivery are disclosed in Appendix C |
| `HEAD` | `78600d8967594238add50a3a92d3796c5d6064ac` — **unchanged** |
| commit created | **no** |
| source / config / snapshot / fixture / receipt / baseline / formula changed | **no** |
| `config.version` | still `1.0.0` |
| `resultHash` / `snapshotHash` / `engineVersion` changed | **no** |
| Phase 3.3 / 3.4 / 3.5 / 3.6 / 3.7 documents | **unmodified** |
| `gate-facts.ts` | not touched |
| G2 / G3 | not touched |
| A24a | not reopened |
| `scripts/stamp.mjs` | not run |
| `LICENSE` | skipped |
| `D:\Hackathon Project\Sandiwara\` | untouched |
| classification / registry / binding / receipt compatibility / DLMM | **not implemented** |
| `data/registry/`, `data/evidence/` | **still absent** *(measured: `Test-Path` false for both)* |

### 13.2 Engineering battery — run twice this session

Run 1 was taken **before** the document was written; run 2 was taken **after** the document's own
corrections (S8–S10) and re-ran every check, because a document that edits itself should re-verify rather
than rest on a stale green. Both runs are reported, not just the flattering one.

| check | run 1 (before authoring) | run 2 (after self-corrections) |
|---|---|---|
| `vitest run` | **3,089 tests / 211 files — pass** (81.65 s) | **3,089 tests / 211 files — pass** (60.83 s) |
| `tsc --noEmit` | **exit 0** | **exit 0** |
| `eslint .` | **exit 0** | **exit 0** |
| `check:arch` | **219 / 521 / 121 source (104 tested, 17 exempt) — pass** | **219 / 521 / 121 source (104 tested, 17 exempt) — pass** |
| `check:guards` | **13 guards held, 5 controls clean** | **13 guards held, 5 controls clean** — C-c is not among them (§8) |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH, EXIT=0**; `snapshotHash` `sha256:cf751e6a…e88fc`, `resultHash` `sha256:c7ade67e…bbd5b2` | **MATCH, EXIT=0**, same two digests |

The duration differs between runs (81.65 s vs 60.83 s) and neither is a quality signal; the pass counts are
identical, which is the part that matters. **The Markdown file itself is not covered by any of these
checks** — vitest, `tsc`, eslint, `check:arch` and `check:guards` read source, not docs — so run 2 confirms
that the repository is still green, not that the document is correct. The document's correctness rests on
the probes in §13.3 and the structural audit recorded in Appendix C, not on this battery.

### 13.3 Probes and their results

| probe | key measurements |
|---|---|
| `p38-bind.mjs` | `now`/`resultId` outside the hash; version bump moves `resultHash` `c7ade67e…`→`be78bae7…`; extra key on `SimulateInput.pool` does not move `resultHash`; extra key on the snapshot moves `snapshotHash` `cf751e6a…`→`fe21aa3d…`; SKHY `cp` `−51.73951077203087` vs `clmm` `−806.6927118789368`, ratio 15.59× |
| `p38-verify-replay.mjs` | baseline MATCH; bump to `1.0.1` produces **2** findings and `resultHash` `dbbdb642…`; `dist/` contains **0** tracked files; the only committed receipt is the fixture |
| `p38-matrix.mjs` | 9 snapshots: 7 hash-identical under resolved-mechanism, 0 moved, 2 refused |
| `p38-mechanisms.mjs` | M1 accepts `params.model = "cp"` on a concentrated pool (`sha256:2aa6806f…2f7261`); M2 produces the fixture hash; M3 refuses; all three refuse the `unknown` pool |
| `p38-m4.mjs` | M4 and M3 both keep the fixture MATCH; M4 stores the resolved model so a registry-less verifier reproduces it |
| `p38-m5.mjs` | authorization **outside** `params` breaks reproduction on the `unknown` pool: issuance `sha256:e00ac232…`, verifier `sha256:a1eb4b59…`, MATCH **false**, because `model.reason` is hashed and differs |
| `p38-params-auth.mjs` | authorization **inside** `params`: fixture unaffected (`c7ade67e…` identical), new receipt `636a35b4…`, registry-less reproduction **MATCH true** on the `unknown` pool (`dc10762b…`), tamper detection **MATCH false**, 0 of 7 promotable snapshots hash-identical once the field is present |
| `p38-receipt-meta.mjs` | five receipt variants, all **0 findings**, all **exit 0 / MATCH** — registry metadata outside the hash is undetectable |
| `p38-legacy-replay.mjs` | legacy replay identical for **9 of 9** committed snapshots, including both `type: "unknown"` pools |

### 13.4 Engineering result vs data-quality result, reported separately

**Engineering:** clean. No code, config, snapshot, fixture, receipt, baseline or formula was changed, so no
engineering regression is possible. The fixture still verifies MATCH.

**Data quality (G1–G5):** unchanged from Phase 0 and **not re-measured here**. G2 (`pool_fee_percentage`
populated) and G3 (OHLCV depth ≥ 730 days) remain **FAIL** as published. The known divergence between a
live run (G2 `0 of 10`, G3 best depth `220`) and `gate-facts.ts` (`0/12`, `625`, `183`) remains
**deferred** and is neither fixed nor worsened.

The separation is load-bearing: a green engineering battery says nothing about whether the data supports the
product's claims, and a failing gate says nothing about whether the code is correct.

---

## Appendix A — evidence ledger

| claim | label |
|---|---|
| `SimulateInput` has exactly six fields and no classification field | **measured** (`core/types/simulate-io.ts:19-28`) |
| `selectModel(input.pool.type, params.model)` is the only model input | **measured** (`core/engine/simulate.ts:64`) |
| `params.model` is read in exactly 2 non-test places, neither validating | **measured** (repo grep) |
| zero classification code exists in `core/`, `adapters/`, `application/`, `app/`, `scripts/` | **measured** (repo grep, 0 matches) |
| resolved-mechanism binding is hash-neutral on 7 of 9 snapshots and refuses 2 | **measured** (`p38-matrix.mjs`) |
| resolved-mechanism binding **accepts** `params.model = "cp"` on a concentrated pool | **measured** (`p38-mechanisms.mjs`, `sha256:2aa6806f…2f7261`) |
| authorization outside `params` is not reproducible on an `unknown`-type pool | **measured** (`p38-m5.mjs`, MATCH false) |
| authorization inside `params` **is** reproducible without the registry | **measured** (`p38-params-auth.mjs`, MATCH true, `sha256:dc10762b…`) |
| editing the authorization is detected by the verifier | **measured** (`p38-params-auth.mjs`, MATCH false) |
| adding the authorization moves `resultHash` for new receipts, even when the family agrees | **measured** (`p38-params-auth.mjs`, 0 of 7 identical) |
| the stored fixture's `resultHash` is unchanged by the design | **measured** (`c7ade67e…` reproduced exactly) |
| the legacy branch reproduces all 9 committed snapshots, including both `unknown` pools | **measured** (`p38-legacy-replay.mjs`, 9 of 9) |
| `clampParams` returns a fixed literal and would drop a new field | **measured** (`core/engine/clamp-params.ts:38-51`) |
| a version bump moves `resultHash` twice (label + `result.engineVersion`) | **measured** (`p38-verify-replay.mjs`, 2 findings) |
| `dist/` is gitignored; no historical engine is committed | **measured** (`.gitignore`; `git ls-files dist` → 0) |
| registry metadata on a receipt is accepted with 0 findings and exit 0 | **measured** (`p38-receipt-meta.mjs`, 5 variants) |
| `FigureValue` has no `withheld` kind | **measured** (`app/src/pages/result/result-figures.ts:47-50`) |
| 0 of 9 snapshots record program, owner, tickSpacing or a selector | **measured** (snapshot read) |
| the `meteora` DEX id spans 26 DLMM + 1 DAMM v1 addresses | **measured** (Phase 3.4; cited, not re-run) |
| discriminators are Anchor `sha256("account:<Name>")[:8]` and are not globally unique | **measured** (Phase 3.4; cited, not re-run) |
| the browser has no RPC path (0 `@solana`, 0 env, 8 static fetches) | **measured** (repo grep) |
| applying Phase 3.6 §3.4 step 3 literally would blackout all 9 snapshots | **inferred** from the 0-of-9 measurement and the zero-RPC measurement |
| the authorization-inside-`params` contract is the right one | **proposed** — it is measured to satisfy every stated requirement, but "right" is a design judgement |
| option C is the right compatibility policy | **proposed** — measured to preserve the fixture and stored receipts; the choice over A is a cost judgement |
| the `withheld` render kind should be distinct from `missing` | **proposed** |
| the seven control layers are independently sufficient | **proposed** — none is implemented, so none can be measured |

## Appendix B — reproduction commands

```
# engineering battery (read-only)
cd "D:\Hackathon Project\ambang"
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js .
node scripts/check-arch.mjs
node scripts/check-guards.mjs
node scripts/verify.mjs tests/fixtures/receipt-sample.json

# probes used by this document (outside the repo, write nothing inside it)
cd "D:\Hackathon Project"
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-bind.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-verify-replay.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-matrix.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-mechanisms.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-m4.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-m5.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-params-auth.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-receipt-meta.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p38-legacy-replay.mjs
```

## Appendix C — self-corrections made to this document before delivery

Recorded so the document's own accuracy is auditable rather than asserted.

| # | defect | how it was caught | correction |
|---|---|---|---|
| **S1** | the first assertive-binding probe printed `snapshot.date` as `undefined` for every snapshot, because snapshots carry no top-level `date` field | the probe output was read and the column was obviously blank | the date was taken from the filename; the probe was re-run and the tally reproduced |
| **S2** | the same probe printed `verifier would print = MISMATCH` for the forged receipt, contradicting Phase 3.7's measured `MATCH` | the probe's own logic was read: it compared a hash computed with `date: undefined` against the stored fixture | the probe was rewritten to pass the real date; the corrected measurement matches Phase 3.7 (`sha256:2aa6806f…2f7261`, MATCH, verified independently with `scripts/verify.mjs` exit 0) |
| **S3** | an early draft treated Phase 3.7's "option A vs option B" as an exhaustive fork | `p38-mechanisms.mjs` was written to test M1 directly, and M1 accepted a naive-model request | §3.4 records the third contract and §3.3 states that M1 does not stop A5; the fork is shown to be incomplete rather than adopted |
| **S4** | an early draft said the authorization design is "hash-neutral" without qualification | the 7-of-7 measurement showed `resultHash` moves once the field is present, even when the family agrees | the claim was narrowed to what was measured: `snapshotHash` unchanged, stored fixture unchanged, **new** receipts move |
| **S5** | an early draft cited Phase 3.7 §4.3 as saying a version bump "produces a finding" | `p38-verify-replay.mjs` measured **two** findings, one of them a `resultHash` mismatch | §6.2 states both, and notes that Phase 3.7 understated it |
| **S6** | an early draft proposed a per-pool `evidenceDigest` receipt field | the field-by-field table showed the registry hash already covers the artifact path and the artifact is content-addressed | §6.4 defers it, with the reason stated |
| **S7** | an early draft's §11 listed 18 test areas | the brief requires 17, and the count was checked against the list | two areas were merged where they shared one setup and one failure mode, and the merge is explained under T17 |
| **S8** | §1.4 said "six read-only probes" while eight were listed, and after `p38-legacy-replay.mjs` was added the count was nine | the probe table was counted against the sentence above it | §1.4 now states **ten written / nine cited**, and names `p38-assert.mjs` as the superseded one |
| **S9** | §7.3 claimed the legacy replay was verified for "the 7 promotable" snapshots, implying the two `unknown` snapshots do not replay | the probe was written to ask the two questions separately, and the legacy branch replayed **9 of 9** | §7.3 now states 9 of 9 and explains why §3.3's 7-of-9 (binding accepts) and §7.3's 9-of-9 (legacy replay reproduces) are different questions |
| **S10** | the §3.3 table listed M4 as "REFUSE", but the M4 *probe* accepted the adversarial request by overriding it to `clmm` and reproducing `c7ade67e…` | the probe output was compared against the adopted contract's rule A2 | the row now states that the probe overrode and the contract refuses, and why the refusal is the adopted behaviour |
| **S11** | §13.1 said "ten probes plus one structural audit script" while twelve `p38-*.mjs` files exist on disk | the directory was counted rather than the sentence trusted | §13.1 now states twelve: ten probes (nine cited) plus two audit scripts, and names the audit scripts |

S1 and S2 were defects in a probe, not in the design; both would have put a wrong number in the document if
the output had not been read back. S3 is substantive: it changes the package's central conclusion from
"choose between A and B" to "there is a third contract, and A does not work". S4 and S5 are overclaims
narrowed to the measurement. S6 and S7 are scope corrections. S8 is a count that did not match its own
table. S9 and S10 are the two that mattered most after S3: S9 understated a measurement (7 when the answer
was 9) and S10 described the probe's behaviour instead of the contract's. S11 is the same class of error as
S8 — a stated file count that the directory contradicts — and it is recorded rather than quietly fixed,
because a document that miscounts its own artifacts is exactly the document a reader should not take on
trust.

**Nothing in this document is approved. The verdict is READY FOR IMPLEMENTATION DESIGN. Every
recommendation is pending explicit review, and no implementation may begin from this document alone.**
