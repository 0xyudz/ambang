# Decision package — Phase 3.12: design repair of the Phase 3.10 authorization and evidence contract

**Status:** READ-ONLY DESIGN REPAIR. This task adds exactly **one file** — this document. No application
source, configuration, snapshot, fixture, receipt, formula, baseline, `engineVersion` or `config.version` was
changed. No commit was created. `scripts/stamp.mjs` was not run. Nothing was deployed and no video was
produced. Phase 3.10 and Phase 3.11 are preserved unchanged. **No decision is marked approved**; only the
user can ratify a design.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac` — unchanged. **`config.version`:**
`1.0.0`. **Fixture:** 580 bytes, `sha256:bc8c43a6…33ebb`, `resultHash sha256:c7ade67e…bbd5b2`.

**What this document is.** Phase 3.11 reviewed Phase 3.10 and returned **NOT READY FOR RATIFICATION** with four
Critical, six High, seven Medium and six Low findings, and twenty ratification conditions. This document is a
**targeted repair**: it resolves every one of those findings, states the corrections as a single coherent
contract, and maps each finding and each condition to an explicit resolution. It is a **proposal** — nothing
here is implemented. Where it reports behaviour of the current tree, that behaviour was measured this session
and labelled `measured`.

**What this document is not.** It is not another audit, and it is not an implementation. It does not claim any
real pool is supported, any artifact is authentic, or any figure is economically right. It does not claim the
day counts are right — it deliberately leaves them unratified (§5.6).

---

## 1. Executive summary and revised verdict

### 1.1 Method, and the one thing Phase 3.10 did that this phase had to repeat

Phase 3.11 could attack Phase 3.10's contract at all only because Phase 3.10 shipped a **reference
implementation** of it (`p310-5-classify.mjs`) rather than prose. Phase 3.11's central finding — nine
guarantees asserted in prose with no rule in the control flow — was found *against that implementation*.

A repair that only asserts "this is fixed" would repeat the exact defect the package exists to name. So this
phase again ships a reference implementation, outside the repository, and runs it against:

| probe | what it does | outcome |
|---|---|---|
| `p312-1-verify-cited-facts.mjs` | re-derives every figure this document cites | one Phase 3.11 claim corrected (§1.4) |
| `p312-2-classify-repair.mjs` | reference implementation of the corrected contract: **41 rules**, run against 111 cases | **111 passed, 0 failed** |
| `p312-3-callsites-and-migration.mjs` | the four call sites, the fixture, the migration order, the engine boundary | **all checks pass** |
| `p312-4-doc-audit.mjs` | audits *this document* for rule-id closure, refusal-id uniqueness, dangling refs, duplicate test ids, unmapped findings | see §12.4 |

The 111 cases are not a happy path. They are Phase 3.9's 30 classification cases, every attack Phase 3.11
measured, nine rule-**interaction** combinations, the receipt-shape cases, the JSON round-trip, and the engine
boundary. Five of the 111 are **expected to pass and are residual, not solved**; they are named in §2.4 rather
than buried.

**Labels.** `measured` — reproduced this session by a read-only probe or read directly from source.
`proposed` — a design choice with no implementation, so no behaviour of it can be measured. `unresolved` —
the brief asks for it and this phase could not establish it. A proposal is never labelled measured.

### 1.2 The four Critical findings, and what closed them

Phase 3.10's two headline mechanisms did not compose with the codebase. Each is now closed by a structural
change, not by a promise.

| # | Phase 3.10's defect | the structural closure |
|---|---|---|
| **C1** | One `buildReceipt` was required both to refuse an absent authorization (amendment A2) and to recompute a legacy receipt without one (policy H2). T-A1 and T-A2 could not both pass. | **Two functions with disjoint signatures.** `buildIssuanceReceipt` requires an authorization; `recomputeReceipt` dispatches to `recomputeLegacyReceipt` or `recomputeIssuedReceipt` and returns `{kind, shape, resultHash}` — a value with **no `resultId`, no `createdAt` and no `pool`**, so there is nowhere to put a minted receipt. |
| **C2** | The v2 payload was fixed in the hash but the return literal (`build-receipt.ts:68-77`) was a **fixed eight-field literal**, so `schema` and `authorization` were silently dropped. A v2 receipt was unverifiable, not merely unauthenticated. | The return object is **derived from the payload** rather than re-listed, and `readReceiptShape` enforces an **exact key set** per shape. A dropped field is `malformed/v2-missing-authorization`, and a JSON round-trip test re-derives the hash from the serialised receipt alone. |
| **C3** | `entry.evidenceKind` was unconstrained and **keyed the age limit**, so pointing it at a kind with a `null` limit made six-year-old evidence permanently fresh. | The field is **deleted**. The age limit is read from `evidence.kind`, the record that owns the bytes. R07 additionally refuses **any unknown key on a pool entry**, so the field cannot be reintroduced. |
| **C4** | `entry.observedAt` was never compared to `evidence.observedAt`, so freshness was computed from an unchecked restatement. | The field is **deleted**. The evidence record's timestamp is the only source of truth. The artifact may carry its own timestamp, and if it does it must agree — disagreement is its own refusal id, `timestamp-disagreement` (R18), never confused with staleness. |

**The C1/C2 repair is one change, not two.** Phase 3.11 measured that a single builder emitting v2 would move
the committed fixture from `MATCH` to `MISMATCH` (`sha256:900b8b2a…920106` instead of `sha256:c7ade67e…bbd5b2`).
Splitting the function is what makes the v2 path and the legacy path *physically* different payloads rather
than one payload with a flag. Measured again this session (`p312-3` §3): the v2 payload does **not** reproduce
the fixture, and the legacy payload does.

### 1.3 The six High findings

| # | Phase 3.10's defect | the structural closure |
|---|---|---|
| **H1** | The 28 rules compared registry fields to other registry fields, so a fabricated artifact passed. §9.2 listed X1–X13 as "refused" while §7.2 admitted it. | §9.2 is **replaced by a two-column table**: attacks a caller *who cannot write the registry* can mount, and attacks a caller who *can*. The second column says plainly that a self-consistent fabricated artifact **passes**, and that no hash can prevent it. Provenance is deferred to an out-of-registry signature or memo (U9), which is **not implemented**. |
| **H2** | `verified-unsupported` still carried an `Authorization`, and T-A5 gated only `unresolved`. | The `verified-unsupported` variant **has no `authorization` field at all**. There is no value to forget to check. `authorizeRun` refuses anything whose state is not exactly `verified-supported`. |
| **H3** | `family` was declared as a union but never validated, so `family: "unknown"` reached `verified-supported` — the A5 condition expressed as an authorization. | R25 enforces the union **at runtime** against `["clmm","cp","dlmm"]`. `unknown`, `banana`, `""`, `null`, `1` and absent are all `unresolved`. Measured: seven variants, seven refusals. |
| **H4** | Absent `modelAvailable` defaulted to *supported* — fail-open. | R30 requires `modelAvailable` to be a **boolean**. `=== true` may authorize, `=== false` means unsupported, and absent/`null`/`"true"`/`1`/`0`/`{}`/`[]` are **unresolved**. Measured: seven variants, seven refusals. |
| **H5** | `asOf` was an unbound parameter, so a new issuance could be authorized on stale evidence by supplying a historical instant. | R03 refuses an `asOf` older than the newest artifact the classification relies on. Issuance passes `deps.now()` — an injected clock — and `classifiedAsOf` is that value. Replay passes `receipt.authorization.classifiedAsOf`, which is inside `resultHash`. |
| **H6** | `simulate()` had no refusal channel, and §11 step 3 called the change "hash effect: none". | The binding lives in **`runSimulation`, before `simulate()` is called**. `simulate()` keeps its single return type, so all **ten** production call sites are untouched. Measured: `simulate.ts` contains no refusal token and reads neither `input.now` nor `input.resultId`. |

### 1.4 One Phase 3.11 claim this phase corrects

Phase 3.11 states that `VerifyDeps.engineVersion` "is declared but never consulted". **Measured** (`p312-1` §3):
it is read twice, at `application/verify-result.ts:109` and `:112`, where it compares the receipt's
`engineVersion` to the verifier's. The accurate statement is narrower and is the one this document relies on:
it is **not used as hash input**, because `buildReceipt` receives `receipt.engineVersion` at `:76`, not
`deps.engineVersion`. The distinction matters for the migration: adding a field to the payload is a hash
change, adding a *check* is not.

Phase 3.11 also under-counts the app-file denominator. **Measured:** `app/src` holds **163 files**, 150 of them
`.ts`/`.tsx`. The conclusion (no RPC path in the browser) is unaffected; the denominator was wrong. This
document does not repeat either figure.

### 1.5 Revised verdict

> ## **READY FOR RATIFICATION**

**This is a verdict about the design, not about the implementation. Nothing here is approved.**

**Why READY FOR RATIFICATION.** Every ratification-blocking finding has a structural closure with an
enforcement point and a test that fails if the closure is removed:

- **All four Critical findings are closed** by changes to the *shape* of the contract — two functions instead
  of one, a derived return object instead of a literal, two deleted fields instead of two bindings, and a
  key-set check that makes the deleted fields unrepresentable.
- **All six High findings are closed**, and the two that were fail-open (`modelAvailable`, `family`) are now
  fail-closed with a measured refusal for every malformed variant.
- **All seven Medium and all six Low findings are addressed**, each with a specific disposition in §2.
- **All twenty Phase 3.11 ratification conditions are mapped** in §2.3.
- **The reference implementation refuses 111 of 111 adversarial cases**, including nine combinations where two
  attacks are applied at once.
- **Legacy replay and new issuance cannot share a payload path** — not by convention, but because the replay
  function's return type has no receipt fields and its signature has no authorization parameter.

**What "READY FOR RATIFICATION" does not mean.** It does not mean the product can issue a receipt today. Six
named preconditions block **implementation**, not ratification, and they are all in §11: no registry exists, no
evidence artifact exists, no memo exists, no evidence-refresh owner is named, the age-limit numbers are
deliberately unratified, and no signature exists. Under the contract as written, with no registry and no age
limit configured, **every committed pool is `unresolved`** — which is the correct outcome, and the same outcome
Phase 3.6's Standard S already reached.

**Why not NOT READY.** Phase 3.11's verdict was NOT READY because the contract could not be *built* — two
requirements contradicted each other and a payload was unverifiable. Those are gone. The remaining gaps are
missing inputs, not unsound rules, and a design cannot supply a registry.

### 1.6 What Phase 3.10 got right and this document preserves

Stated first, because a repair that rewrote the good parts would be a worse document.

| preserved claim | status |
|---|---|
| `clampParams` silently drops new `SimParams` fields (`core/engine/clamp-params.ts:38-51`) | **confirmed**, and it is why the authorization is a sibling of `params`, not a member |
| the authorization must not live inside `SimParams` | **confirmed**; `SimParams` documents itself as "a choice, not a measurement" |
| rejecting evidence needs **no decoder** — owner, space and discriminator are byte operations | **confirmed**, and it is still the strongest idea in the package |
| the composite layout key, and the discriminator's ambiguity across programs | **confirmed** (`PoolState f7ede3f5d7c3de46`, `Whirlpool 3f95d10ce1806309`, `Pool f19a6d0411b16dbc`, `LbPair 210b3162b565b10d`) |
| a **full-receipt** pin differs where a `resultHash` pin does not | **confirmed** — `sha256:2ab9f65e…5983074` vs `a4e37686…d6811d` |
| refusing the A5 pools is the correct outcome | **confirmed as a judgement**, and this document refuses them at two layers |
| the four-link authenticity analysis (§7.1–§7.2 of Phase 3.10) | **preserved verbatim in substance** in §4.7 |
| the self-correction ledger | **continued** in §12.5 |

**One thing Phase 3.10 got wrong that is worth naming.** It discovered the drop-trap in `clampParams` and then
walked into the same trap one layer later in `buildReceipt`'s return literal. The lesson is not that the author
was careless; it is that **a fixed object literal is a place where a new field silently dies**, and this
document removes both instances of the pattern rather than one.

---

## 2. Phase 3.11 findings traceability matrix

Every finding from Phase 3.11 §1 appears below exactly once. Nothing is dropped, and nothing is marked
"resolved" without naming where it is enforced and which test fails if the enforcement is removed.

### 2.1 Critical and High

| # | Phase 3.11 measurement | resolution | enforced at | test |
|---|---|---|---|---|
| **C1** | A2 and H2 are mutually exclusive; T-A1 and T-A2 cannot both pass | two functions with disjoint signatures; the replay return type has no receipt fields | `application/build-receipt.ts` (split), `application/verify-result.ts:74`, `scripts/verify.mjs:223` | `T-RCPT-1`, `T-RCPT-2`, `T-RCPT-3` |
| **C2** | the return literal drops `schema` and `authorization`; v2 receipt unverifiable | return object derived from the payload; exact key set per shape; JSON round-trip re-derives the hash | `application/build-receipt.ts`, `readReceiptShape` in both verifiers | `T-RCPT-4`, `T-RCPT-5` |
| **C3** | `entry.evidenceKind` keys the age limit; a `null`-limit kind makes 2020 evidence fresh | field **deleted**; limit read from `evidence.kind`; R07 refuses any unknown entry key | `classify` R07 + R38 | `T-EVID-1`, `T-EVID-2` |
| **C4** | `entry.observedAt` is never compared to the artifact's timestamp | field **deleted**; the evidence record is the only source; artifact timestamp must agree (R18) | `classify` R07 + R18 | `T-EVID-3`, `T-EVID-4` |
| **H1** | three of five attacks reached `verified-supported`; §9.2 overclaimed "refused" | §9.2 replaced by a two-column threat table; the writable-registry column says the attack **passes** | §4.7, §9.2 | `T-EVID-7`, `T-EVID-8` |
| **H2** | `verified-unsupported` carried an `Authorization`; T-A5 gated only `unresolved` | the unsupported variant has **no** authorization field; `authorizeRun` requires exactly `verified-supported` | `classify` return union, `authorizeRun` | `T-CLASS-1`, `T-ENG-2` |
| **H3** | `family: "unknown"` reached `verified-supported` | R25 whitelists `["clmm","cp","dlmm"]` at runtime; seven malformed variants measured | `classify` R25 | `T-CLASS-2` |
| **H4** | absent `modelAvailable` defaulted to supported | R30 requires a boolean; only `=== true` may authorize; seven variants measured | `classify` R30 | `T-CLASS-3` |
| **H5** | `asOf` unbound; issuance could authorize on stale evidence | R03 refuses an `asOf` behind the newest artifact; issuance uses `deps.now()`; replay uses the receipt's recorded instant | `runSimulation`, `classify` R03 | `T-FRESH-1`, `T-FRESH-2` |
| **H6** | `simulate()` has no refusal channel; §11 step 3 is not "none" | the gate lives in `runSimulation` before `simulate()`; `simulate()` stays pure and total; ten call sites untouched | `application/run-simulation.ts:50-62` | `T-ENG-1`, `T-ENG-3` |

### 2.2 Medium and Low

| # | Phase 3.11 measurement | resolution | enforced at | test |
|---|---|---|---|---|
| **M1** | policy P5 does not stop a downgrade; only the pin whitelist does, and the pin file is unprotected | P5 restated as preventing an **accidental** strip only; the pin file gets its own digest recorded in the release manifest | §8.3, §8.4 | `T-LEGACY-3` |
| **M2** | the pin set is bypassable by construction (X15) | stated plainly: a pin set **limits replay blast radius** and does not close Audit A; the type split is the closure | §8.4 | `T-LEGACY-4` |
| **M3** | `programDataHash`'s value is not read by any rule; R17c checked non-null only | R34/R35 read a **program-deployment artifact** and compare the digest of the observed program bytes to the registry value | `classify` R33–R35 | `T-EVID-5`, `T-EVID-6` |
| **M4** | supersession cycle detection was asserted and absent | `supersessionHead` walks the chain to a head and refuses a cycle; the classifier **calls** it (R11) | `classify` R10, R11 | `T-EVID-9` |
| **M5** | R15 made the layout key globally unique per program, so two pools on one program collided | layout identity and mechanism identity are separated; shared layouts are **legal**; R26 requires the mechanism to name its own layout | `classify` R26 | `T-CLASS-4` |
| **M6** | three refusal ids were shared by multiple rules; one id equalled a state name | every refusal is `{rule, reason}`; rule ids are unique; no rule id equals a state name | `classify` (41 rules) | `T-CLASS-5` |
| **M7** | `digestOf(artifact)` throws on malformed input, contradicting "never throws" | every read and every digest is wrapped; a throw becomes `unresolved/artifact-unreadable` | `readArtifact`, `digestOrNull` | `T-EVID-10`, `T-EVID-11` |
| **L1** | the "12 call sites" figure is stale; measured 10 | restated as **ten sites across nine files**, two of which mint receipts | §7.6 | `T-ENG-4` |
| **L2** | §4.8's schema example put `artifactDigest` inside the artifact, contradicting its own prose | the field is **removed from the example** and recorded only in the registry's evidence record | §4.4 | `T-EVID-12` |
| **L3** | T-A4 meant two different things in two sections | split into `T-RCPT-2` (published `resultId`, different result) and `T-RCPT-6` (schema without authorization) | §9.2 | `T-RCPT-6` |
| **L4** | two dangling cross-references | this document is self-contained; `p312-4` re-checks every `§` reference on every run | §12.4 | `p312-4` §7 |
| **L5** | the expiry boundary (`<=` vs `<`) was unspecified | both intervals are stated as **half-open**: `expiresAt == asOf` is expired, and `age == limit` is stale | `classify` R38, R39 | `T-FRESH-3`, `T-FRESH-4` |
| **L6** | §7.4's UI-safety claim holds only *because* of the relocation, and did not say so | stated as a **consequence** of the relocation, not an independent finding | §7.5 | `T-ENG-5` |

### 2.3 The twenty Phase 3.11 ratification conditions, mapped

| # | condition (Phase 3.11 §5) | resolution |
|---|---|---|
| **1** | resolve C1: split the builder, map the four sites, restate T-A1/T-A2 | §3.1–§3.3; four sites mapped in §3.2; tests `T-RCPT-1..3` |
| **2** | resolve C2: four artefacts, plus a JSON round-trip test | §3.4 names all four; round-trip is `T-RCPT-5` |
| **3** | resolve C3: bind `evidenceKind` or derive the limit from the owning record | §4.2: the field is deleted and the limit comes from `evidence.kind` |
| **4** | resolve C4: bind `observedAt`, with its own refusal id | §4.3: deleted; `timestamp-disagreement` (R18) is its own id |
| **5** | resolve H1: restate §9.2 as conditional, add the writable-registry row | §4.7 and §9.2, both columns |
| **6** | resolve H2: unsupported must not yield an authorization | §6.2: the variant has no such field |
| **7** | resolve H3: whitelist the family union at runtime | §6.3, R25 |
| **8** | resolve H4: fail-closed capability | §6.4, R30 |
| **9** | resolve H5: the issuance clock, and a stale-`asOf` refusal | §5.1–§5.3, R03 |
| **10** | resolve H6: scope the binding to `runSimulation` | §7.1–§7.3 |
| **11** | M1/M2: restate H5 honestly; protect the pin file; state the pin's limit | §8.3, §8.4 |
| **12** | M3: a program-deployment artifact whose value is read, or label F4 a reminder | §4.5: the artifact exists and R35 reads the value |
| **13** | M4: give the cycle validator a location and a test | §5.7, R11, `T-EVID-9` |
| **14** | M5: separate layout from mechanism; fix the uniqueness rule | §6.5, R26 |
| **15** | M6: unique ids, or `{rule, reason}` | §6.6: both |
| **16** | M7: wrap read and digest; add file-level tests | §4.6, `T-EVID-10..11` |
| **17** | L1–L6 | §2.2, one row each, all six |
| **18** | a named owner and procedure for evidence refresh | **§11 U7 — unresolved.** The browser cannot reach an RPC and no script does it. Not claimed. |
| **19** | a decision on U5 (the day counts) after consumers are settled | **§11 U5 — deliberately not ratified.** §5.6 states why. |
| **20** | a decision on U9 (signing) | **§11 U9 — unresolved.** §4.8 defines the role without claiming it exists. |

**Conditions 1–17 are resolved.** Conditions 18–20 are **decisions this document deliberately does not make**,
because they require inputs (a refresh owner, an operational cadence, a signing key) that a design document
cannot supply. They are recorded in §11 with the exact reason, and none of them is silently dropped.

### 2.4 What is residual, and must not be read as solved

Five of the 111 reference cases are **expected to pass** and are not fixes. Listing them here, before the
reader meets them in a table, is the difference between a threat model and a sales document.

| residual | what still happens | why it cannot be closed here |
|---|---|---|
| a fabricated artifact with a self-consistent digest, against a **writable** registry | `verified-supported` | the registry is the only authority on the pool's family. A hash proves integrity, not authorship. Closing it needs U9. |
| a fresh issuance reusing the fixture's own `resultId` **and** `createdAt` (X15) | lands in the pin set | the bytes are identical by construction, so no pin can separate them |
| deleting **both** `schema` and `authorization` (M1) | structurally indistinguishable from legacy | only the pin whitelist rejects it, and only for receipts that are pinned |
| two mechanisms sharing one layout | `verified-supported` — **this is now correct**, not a defect | R26 replaced the over-broad R15 |
| two pools on one program | `verified-supported` — **this is now correct** | the layout key is a shape, not a mechanism |

The first three are **limits of a committed-file design**, not defects in it. The last two were Phase 3.11
findings **against Phase 3.10's model**, and the repair changes the model rather than adding a check.

---

## 3. Corrected receipt lifecycle architecture

### 3.1 Two functions, not one function with a flag

**Proposed.** The lifecycle is defined by **which function owns which payload**, and the function name decides
the payload. A caller cannot choose a shape at runtime, so the C1 contradiction cannot be reintroduced by a
flag that defaults the wrong way.

```
buildIssuanceReceipt(input: IssuanceReceiptInput): IssuedReceipt
    authorization: REQUIRED          →  v2 payload  →  a new receipt

recomputeReceipt(input: ReplayInput): ReplayOutcome
    authorization: N/A               →  dispatches on the receipt's shape
      ├── recomputeLegacyReceipt     →  legacy payload  →  { kind, shape, resultHash }
      └── recomputeIssuedReceipt     →  v2 payload      →  { kind, shape, resultHash }
```

**The three structural guarantees that make the split real:**

1. **The replay return type has no receipt fields.** `ReplayOutcome` is
   `{ kind: "recomputed"; shape; resultHash } | { kind: "malformed"; problems }`. There is no `resultId`, no
   `createdAt`, no `pool`, no `params` — so there is **nowhere to put a minted receipt**. Measured
   (`p312-2` section 13): the key set of the return value is exactly `kind,resultHash,shape`.
2. **Neither replay function accepts an authorization.** Measured: both have arity 1. There is no parameter
   through which a fresher authorization could be substituted, so replay cannot be *upgraded* to issuance.
3. **Each replay function refuses the other's shape.** `recomputeLegacyReceipt` returns
   `malformed/not-a-legacy-receipt:v2` for a v2 receipt, and vice versa. Measured (`p312-2` section 13).

`recomputeReceipt` **dispatches; it never builds.** It exists so the two verifiers cannot disagree about which
shape a receipt is — the failure mode Phase 3.11 found when it noticed that `verifyResult` and `scripts/verify.mjs`
each had their own copy of the same logic.

### 3.2 The four call sites, mapped

**Measured** (`p312-1` §1, `p312-3` §1): `buildReceipt` has **four** production call sites. Phase 3.10 said
two, then a dozen `simulate()` sites; both figures were wrong. The measured inventory:

| site | role today | after the repair | must supply |
|---|---|---|---|
| `application/run-simulation.ts:64` | issuance | `buildIssuanceReceipt` | an `Authorization` from `classify(pool, deps.now())` |
| `app/src/pages/judge-lab/check-hash.ts:88` | **issuance** — Phase 3.10 missed that judge-lab mints a receipt | `buildIssuanceReceipt` | a classification for the judge-lab target |
| `application/verify-result.ts:74` | legacy recompute | `recomputeReceipt` | the receipt itself; it carries its own authorization if v2 |
| `scripts/verify.mjs:223` | legacy recompute | `recomputeReceipt` (through the bundle) | the same |

**Why judge-lab matters.** It is the second issuer, and Phase 3.10's §2.3 argued that "the gate must be in the
two functions that mint receipts" — then listed `run-simulation.ts` and `check-hash.ts` as those two while its
migration table only gated `runSimulation`. Under the repair, **both** issuers call `buildIssuanceReceipt`, and
that function refuses an absent authorization, so a judge-lab receipt cannot be minted without a classification
either.

**The bundle surface changes.** `application/engine-entry.ts:30` exports `buildReceipt`. It must export
`recomputeReceipt` instead, and **must not** export `buildIssuanceReceipt`: the offline verifier has no business
minting anything, and a smaller surface is fewer ways for the verifier to disagree with the app.

### 3.3 The v2 migration touches exactly four artefacts

Phase 3.11's C2 said four coordinated changes were needed and Phase 3.10 named none of them. Stated exactly:

| # | artefact | change | why it cannot be skipped |
|---|---|---|---|
| **1** | `BuildReceiptInput` (`application/build-receipt.ts:48-58`) | becomes `IssuanceReceiptInput` with a **required** `authorization`, and `ReplayInput` with none | a field that is not on the input cannot reach the payload |
| **2** | the **return object** (`:68-77`) | derived from the payload, not re-listed as a literal | this is C2: a literal drops new fields silently |
| **3** | the `Receipt` type (`:34-46`) | becomes a discriminated union `LegacyReceipt \| IssuedReceipt` keyed on `schema` | a union makes "v2 without authorization" **unrepresentable**, not merely invalid |
| **4** | `describeReceiptProblems` (`scripts/verify.mjs:267-284`) | becomes `readReceiptShape`, shared by both verifiers, returning `{kind, problems}` | today it validates eight fixed fields and would accept an authorization-less receipt without comment |

**Why the discriminator must be `schema`, not `engineVersion`.** **Measured** (Phase 3.9, restated):
`config.version` `1.0.0` → `1.0.1` alone produces **two** findings against the fixture, because
`SimulateOutput.engineVersion` is inside `result`. A version bump therefore cannot be the v2 marker. `schema`
is a payload key that no engine output contains.

### 3.4 JSON serialisation round-trip

**Proposed, and measured against the reference implementation** (`p312-2` section 14).

The requirement is not "the object survives `JSON.parse(JSON.stringify(x))`" — that is trivially true. The
requirement is that **the payload is reconstructible from the serialised receipt alone**:

```
1. buildIssuanceReceipt(...)            → receipt R
2. JSON.stringify(R) → JSON.parse(...)  → R'
3. recomputeReceipt({ receipt: R', result }) → hash H'
4. require H' === R.resultHash
```

Measured: **true**. Two properties make it work and both are design choices, not accidents:

- every payload key is also a key on the returned receipt, so nothing is lost on serialisation;
- `authorization` is stored as a **plain object of five primitives**, not a class instance, so it does not
  lose its prototype in transit.

The negative half matters as much: if the return literal omitted `authorization`, step 3 would rebuild the
**legacy** payload and produce a different hash. Measured: a receipt with `schema` and no `authorization` is
`malformed/v2-missing-authorization`, not legacy.

### 3.5 The historical fixture keeps its MATCH

**Measured** (`p312-3` §2, and `node scripts/verify.mjs tests/fixtures/receipt-sample.json`):

```
fixture file bytes sha256  sha256:bc8c43a6bd8a725d3b04c99d7af8cd3891edf8b49392bd5c7520574291833ebb
bytes                      580
stored resultHash          sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
recomputed legacy payload  sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
equal?                     true
```

And the reason the split is load-bearing rather than cosmetic:

```
v2 payload hash            sha256:900b8b2a47d5f25aa3672c588c43f2c99bbe1d5280428ebcfbebd1161a920106
equal to the fixture?      false
```

A single builder emitting v2 would move the fixture from `MATCH` to `MISMATCH`. **The split is what keeps the
fixture verifiable**, which is the opposite of the Phase 3.10 ordering that Phase 3.11's G4 called infeasible.

### 3.6 A diagram of the boundary

```
                        ┌───────────────────────────────┐
   classify(pool, clock)│  verified-supported           │──▶ Authorization
                        │  verified-unsupported         │──▶ finding, NO authorization
                        │  unresolved {rule, reason}    │──▶ refusal
                        └───────────────────────────────┘
                                     │
                    ┌────────────────┴─────────────────┐
                    ▼                                  ▼
        buildIssuanceReceipt                  recomputeReceipt
        (authorization required)              (no authorization parameter)
                    │                                  │
              v2 payload                        ┌──────┴──────┐
                    │                       legacy          v2
                    ▼                           │            │
             IssuedReceipt                      └─────┬──────┘
        {…, schema, authorization}                    ▼
                                              {kind, shape, resultHash}
                                              ↑ no receipt fields exist here
```

The asymmetry in the last line is the whole of C1's closure: **one side can produce a receipt, the other
cannot, and the type says so.**

---

## 4. Corrected evidence contract

### 4.1 The principle, unchanged

Phase 3.10's inversion is correct and survives: **a record is a claim; only bytes are evidence.** Every rule
either reads a committed artifact or refuses. What changes is *which record owns which fact*, and what the
contract is honest about.

### 4.2 C3 — the age limit is read from the record that owns the bytes

**Phase 3.10's defect, measured by Phase 3.11:** `classify()` read `entry.evidenceKind` and looked up
`maxEvidenceAgeDays[entry.evidenceKind]`, while `evidence.kind` was never compared. Pointing the entry field at
a kind with a `null` limit made 2020 evidence permanently fresh.

**The repair deletes the field.** `evidence.kind` is the only kind, and the age limit is looked up from it.
There is no second field to disagree with, so "bind the two" is not needed — the second one does not exist.

**And the deletion is enforced structurally, not by convention.** R07 refuses **any key on a pool entry that is
not in the allowed set**, so reintroducing `evidenceKind` — or `observedAt`, or `ageDays`, or a typo — is an
`unresolved/entry-unknown-key` refusal rather than a silently ignored field. Measured (`p312-2` §9):

```
C3 entry.evidenceKind swap is IMPOSSIBLE (unknown key refused)   -> unresolved/R07
C3b evidence.kind drives the limit, not the entry                -> unresolved/R38
```

The allowed key set is exactly:

```
network, poolAddress, evidenceId, programEvidenceId,
mechanismId, layoutKey, observedProgramId, expiresAt, lastRefresh
```

**Two evidence kinds are deleted from the contract entirely.** Phase 3.11 measured that `pool-metadata` had no
consumer in R0–R18 and `account-layout` relied on a hash no rule read. The repair keeps only the kinds that
something consumes:

| kind | consumed by | age limit |
|---|---|---|
| `pool-selector` | R13–R23, R38 (the account exists, is owned by X, at space S, with discriminator D) | **required**, read from `maxEvidenceAgeDays["pool-selector"]`; unset ⇒ `unresolved/evidence-age-limit-unset` (R36) |
| `program-deployment` | R33–R35 (the program's deployed bytes) | none; governed by the digest comparison in R35, whose value **is** read |

Deleting `pool-metadata` removes a rule that governed a value nothing consumed. Deleting `account-layout`
removes the `null`-limit kind that made C3 possible in the first place — the attack is not "refused", it is
**unrepresentable**.

### 4.3 C4 — one timestamp, and a distinct refusal for disagreement

**Phase 3.10's defect, measured by Phase 3.11:** `entry.observedAt = 2026-12-05` with an artifact from
`2020-01-01` produced `verified-supported`, because age was computed from the entry's restatement.

**The repair deletes `entry.observedAt`.** The evidence record's `observedAt` is the only source of truth for
age, and it is the record that names the artifact.

**The artifact may carry its own timestamp, and if it does it must agree.** This is the third copy Phase 3.11
did not name but which Phase 3.10's own §4.8 schema created: the artifact example carried `observedAt` *and*
the evidence record carried one. The repair allows the field for human auditability and refuses disagreement:

```
R18: artifact.observedAt, if present, === evidence.observedAt
     otherwise -> unresolved { rule: "R18", reason: "timestamp-disagreement" }
```

**Why a distinct id matters.** Phase 3.11 measured three shared refusal ids, and `stale-evidence` was one of
them. A reader who sees "stale" looks for newer evidence; a reader who sees "timestamp-disagreement" looks for
a corrupt record. Conflating them sends the reader to the wrong remedy. Measured (`p312-2` §9):

```
C4 entry.observedAt is IMPOSSIBLE (unknown key refused)          -> unresolved/R07
C4b the evidence record's timestamp is the only one that counts  -> unresolved/R38
C4c artifact timestamp disagreeing with the record               -> unresolved/R18
C4d artifact timestamp agreeing is accepted                      -> verified-supported
```

### 4.4 L2 — the artifact schema, with the self-referential field removed

**Proposed.** One artifact per observation, stored at `data/evidence/<id>.json`. **`artifactDigest` is not a
field of the artifact** — Phase 3.11's L2 measured that Phase 3.10's example put it inside while its own prose
said outside, which is unfindable by construction (a digest of a file containing its own digest).

```
{
  "schema": "evidence/v1",
  "id": "ev-raydium-clmm-3ucNos4N-2026-12-01",
  "kind": "pool-selector",
  "network": "solana",
  "request":  { "address": "<pool address>", "commitment": "confirmed" },
  "response": { "result": { "value": { "owner": "<program id>", "data": "<base64>", "space": 1544 } } },
  "observedAt": "2026-12-01T00:00:00Z",
  "rpcEndpointClass": "mainnet-beta"
}
```

The digest lives in the **registry's** evidence record (`evidence.artifactDigest`), so editing the artifact
breaks R15 and editing the digest breaks R15 too. `request` is mandatory because a `getAccountInfo` response
does not contain its own request (R16). `rpcEndpointClass` is recorded so a devnet artifact cannot silently
satisfy a mainnet entry — it is **auditable, not enforced**, and U6 says so.

### 4.5 M3 — `programDataHash` becomes a value that is actually read

**Phase 3.11's measurement:** R17c checked that `programDataHash` was non-null and **the value was not read by
any rule**. F4 therefore detected only a human remembering to null the field after an upgrade — the exact
defect it claimed to fix.

**The repair adds the artifact the claim needed.** A `program-deployment` evidence artifact records a
`getAccountInfo` response for the **programdata account**, and R35 compares:

```
sha256(artifact.response.result.value.data)  ===  registry.programs[programId].programDataHash
```

**No ELF offset and no decoder.** The whole programdata payload is hashed. That is coarser than hashing the
executable bytes at a known offset, and it is *better* for this purpose: any change to the account — an
upgrade, a redeployment, a different loader — moves the digest. Measured (`p312-2` §9):

```
M3 program upgraded, registry not updated   -> unresolved/R35
M3b no program-deployment artifact          -> unresolved/R34
```

**What this does not establish.** It establishes that the bytes the registry names are the bytes the artifact
records. It does **not** establish that the artifact is a real chain observation — that is H1, and it is not
solvable by a hash (§4.7).

### 4.6 M7 — malformed input is a refusal, never an exception

**Phase 3.11's measurement:** `core/hash/canonicalize.ts` throws on `undefined` fields and non-finite numbers,
and R7 called `digestWith` on a file read from disk. The "never throws" claim held for the 30 synthetic cases
and was not established for real files. `artifact-missing` had been tested by pointing at a missing **map key**,
not a missing file.

**The repair wraps both boundaries:**

```
readArtifact(store, path) -> { ok: true, value } | { ok: false, why }
    why ∈ { no-path, missing, is-a-directory, empty-file, not-json }

digestOrNull(value) -> string | null      // a throw becomes null
```

A `null` digest is `unresolved/artifact-unreadable:not-canonicalisable`. Measured (`p312-2` §9): a directory,
a zero-byte file, invalid JSON, and an object containing `undefined` each produce `unresolved/R13` rather than
a throw. **This probe hit the defect in its own author's code first** — the first draft of `recomputeReceipt`
called `canonicalize` unguarded and crashed on `result: undefined`. That is recorded in §12.5, because it is
the same class of defect as C2 and it is the reason the guard is at *every* digest call rather than one.

### 4.7 H1 — what the contract proves, and what it does not

This section replaces Phase 3.10's §9.2, which listed X1–X13 as "refused" while its own §7.2 admitted a
fabricated artifact passes. The replacement has **two columns**, because the answer depends on one question
Phase 3.10 never asked: **can the caller write the registry?**

| attack | caller **cannot** write the registry | caller **can** write the registry |
|---|---|---|
| invent a `mechanismId` | refused, `R24` | **passes** — the registry says it exists |
| invent a `family` for a real mechanism | refused, `R25` if outside the union; `R29` if it contradicts the capability | **passes** if self-consistent |
| present pool A's artifact for pool B | refused, `R16` | refused, `R16` — the artifact's own `request` still names A |
| edit artifact bytes after recording | refused, `R15` | **passes** — the attacker updates `artifactDigest` too |
| fabricate the entire artifact, self-consistent | refused, `R15` (digest does not match the committed value) | **passes** — measured, `verified-supported` |
| correct `request.address`, invented `response` | refused, `R15`/`R19` | **passes** — measured, `verified-supported` |
| use a devnet artifact for a mainnet entry | refused, `R05` | **passes** — the attacker sets `network` |
| delete a capability to force "unsupported" | refused, `R27` | **passes**, but it produces `verified-unsupported`, which yields **no authorization** |
| set `expiresAt: null` and use 2020 evidence | refused, `R38` | **passes** if the attacker also moves `observedAt` — and then the *claim* is only "observed then" |
| malformed `expiresAt` | refused, `R39` | **passes** — the attacker writes a valid one |
| record a refresh failure but keep `verified` | refused, `R40` | **passes** |
| supersede an artifact and keep using it | refused, `R10` | **passes** |
| set `programDataHash: null` | refused, `R33`/`R35` | **passes** |
| strip the authorization and claim legacy | refused, `malformed/v2-missing-authorization` | refused for a pinned receipt; **passes** for an unpinned one (§8.4) |
| re-issue with a forged registry | **not caught offline** | **not caught offline** — only L4 catches it, and L4 does not exist |

**The sentence the docs must carry.** The contract establishes **consistency with a committed registry**. It
does not establish that the registry is correct about the chain, that the artifact on disk is the artifact the
chain holds, or that the model is economically sound. The UI and the methodology page must say
**"consistent with the committed registry"** and never **"authentic"**.

**Why the second column cannot be closed by a hash.** A hash proves integrity, not authorship. If the attacker
can rewrite the registry, they can rewrite the digest, and the result is self-consistent. The only thing that
breaks the symmetry is a fact the attacker **cannot** write — a signature by a key they do not hold, or a memo
already on chain.

### 4.8 The role of an external signature or on-chain memo — defined, not claimed

**Proposed as a role. Not implemented. Not claimed to exist.**

| link | binds | mechanism | status today |
|---|---|---|---|
| L1 | receipt authorization → the run | `resultHash` over the authorization | **absent** — no field exists |
| L2 | authorization → registry content | `registryHash` over the canonical registry | **absent** — no field exists |
| L3 | registry file → a reviewed revision | git commit — **social, not cryptographic** | present implicitly |
| L4 | `resultHash` → public publication | a Solana memo transaction | **absent** — `stamp.mjs` was never run |
| L5 | registry → an author | an external signature over `registryHash` | **absent** — nothing in the repo signs |

**What L4 would buy, precisely.** It would make the *first column* of §4.7 enforceable against a committer:
a forged receipt has a different `resultHash` from the published one, and the memo is on chain. It would not
make any artifact authentic. **What L5 would buy:** it would move the registry from "a file we committed" to
"a file someone we can name signed", which is the only thing that closes the second column of §4.7 — and even
then only against attackers who lack the key.

**Neither is claimed.** §11 records U3 (no memo) and U9 (no signing) as unresolved. The design says what role
they would play so that a later phase does not have to guess, and it does not pretend the role is filled.

---

## 5. Corrected freshness and clock contract

### 5.1 Two computations, one of them constrained

Phase 3.10 correctly identified that classification must not read the verifier's clock, and then constrained
only one of the two computations. The repair constrains both, and names them separately:

| computation | instant | hashed? | who supplies it |
|---|---|---|---|
| **Replay classification** | `receipt.authorization.classifiedAsOf` | **yes**, inside `resultHash` | the receipt. Byte-deterministic forever. |
| **Issuance classification** | `deps.now()` — an **injected trusted clock** | yes, because it becomes `classifiedAsOf` | `RunSimulationDeps.now`, which already exists (`application/run-simulation.ts:27`) and is already called once per run at `:53` |

**The clock dependency already exists in the codebase.** `runSimulation` already takes `now: () => string` and
calls it exactly once. The repair does not add a dependency; it uses the existing one for a second purpose and
**removes the ability to pass a historical instant**, because the caller cannot supply `asOf` at all — the
request type (`RunSimulationRequest`) has no such field.

### 5.2 H5 — a stale `asOf` is refused, with its own rule

```
R03: Date.parse(asOf) >= max(evidence.observedAt, programEvidence.observedAt)
     otherwise -> unresolved { rule: "R03", reason: "clock-behind-evidence" }
```

This is the rule Phase 3.11 asked for by name (`stale-asof`). It is numbered R03 and its reason string is
`clock-behind-evidence`, because the condition it describes is more precise than "stale": **the clock is behind
the evidence it is being asked to judge**, which is a category error rather than an old observation.

Measured (`p312-2` §9): `asOf = 2026-10-01` with evidence observed `2026-12-01` is `unresolved/R03`.

**Why this closes the Phase 3.11 attack.** Phase 3.11 measured that `asOf = "2020-01-02"` authorized 2020
evidence. Under R03 that call is refused before any freshness rule runs, because the clock is behind the
*newest* artifact the classification relies on — including the program-deployment artifact, which is the one an
attacker would forget.

### 5.3 Strict timestamps

Unchanged from Phase 3.10, because Phase 3.11 confirmed it: a strict parser
(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$` plus a round-trip check) rejects `2026-02-30`, which
`Date.parse` silently turns into **March 2**. Measured in the reference implementation: every malformed form is
`unresolved`, and `2026-02-30T00:00:00Z` is `unresolved/R37` rather than a fresh observation.

### 5.4 L5 — the boundaries, stated as half-open intervals

Phase 3.11 measured that Phase 3.10 used `<=` in R4a but never said so, leaving two implementers to differ by
one instant. Both intervals are now stated:

| rule | condition | boundary behaviour |
|---|---|---|
| **R37** timestamp | `observedAt` is a strict ISO8601 instant | a malformed instant is refused before any comparison |
| **R38** age | fresh iff `asOf < observedAt + limit` | `age == limit` is **stale** |
| **R39** expiry | fresh iff `asOf < expiresAt` | `expiresAt == asOf` is **expired** |

The two intervals are half-open on the right: `[observedAt, observedAt + limit)`. Measured (`p312-2` §9):
evidence observed exactly 30 days before `asOf` is `unresolved/R38`; `expiresAt` equal to `asOf` is
`unresolved/R39`.

**Why half-open rather than closed.** A limit of "30 days" that includes the 30th day is a limit of 30 days and
one instant, and the difference is invisible until someone writes a test at the boundary. Choosing the open
interval makes the boundary a refusal, which is the fail-closed direction.

### 5.5 Three negative states that must not collapse

Preserved from Phase 3.10, because Phase 3.11 confirmed the distinction is real and the remedies differ:

| state | cause | does retry help? | rule |
|---|---|---|---|
| **expired** | the artifact is readable; `observedAt` is older than the limit | **no** — only new evidence helps | `R38` `stale-evidence` |
| **refresh-unreachable** | the refresh attempt itself failed; no new bytes were obtained | **yes** — the old evidence may still be inside its limit | `R40` `evidence-refresh-failed` |
| **never-recorded** | no artifact was ever recorded for this pool | **yes** — recording is possible, it was not done | `R08` `evidence-not-recorded` |

Collapsing these would tell a reader to retry a permanently stale entry, or to give up on a transient outage.

### 5.6 The age limits are **not** ratified, and here is why

The Phase 3.12 brief says plainly: do not ratify evidence age limits until their actual consumers and refresh
procedures are defined. Phase 3.11 measured that they are not:

| proposed limit | consumer | Phase 3.11's measurement | disposition |
|---|---|---|---|
| `pool-selector` = 30 days | R38 | the risk is real, but **any finite limit is a policy choice, not a safety property** — an account can be closed one second after observation | **mechanism ratified, number not.** The number is a required configuration value with **no default**; unset ⇒ `R36` refuses everything |
| `pool-metadata` = 7 days | **none** | no rule in R0–R18 read it | **kind deleted** (§4.2) |
| `account-layout` = `null` | none | relied on a hash no rule read | **kind deleted**; the attack is unrepresentable |
| `program-deployment` = `null` | R35 | "governed by the hash" was a chain with a missing link | **no age limit, but the digest is now read** (§4.5) |

**What this means concretely.** With no `maxEvidenceAgeDays["pool-selector"]` configured, **every pool is
`unresolved`** and no receipt can be issued. That is not a gap in the contract; it is the contract working.
The *value* is U5 in §11, and choosing it requires the refresh cadence that U7 says does not exist.

**Why the mechanism can be ratified while the number cannot.** The rule is falsifiable and tested: change the
number and the boundary moves by exactly that many days (measured at the boundary). The number is an
operational input. Ratifying a mechanism is a claim about control flow; ratifying a day count is a claim about
an operations team that does not exist yet.

### 5.7 M4 — the supersession chain, with a location and a test

Phase 3.11 measured that Phase 3.10 asserted a build-time cycle failure that **existed nowhere** — the
reference classifier read one record's `supersededBy` and never followed it.

**The repair puts the walk in the classifier**, not in a build step:

```
supersessionHead(evidence, startId) -> { ok, headId, hops } | { ok: false, cycle }
    walks supersededBy until null, refusing a repeated id
```

and R11 calls it on every classification. Measured (`p312-2` §9): a two-record cycle, a self-cycle, and a
three-record cycle behind a non-head start are all `unresolved`.

**Correction (Stage B repair), because the paragraph above was self-contradictory as first written.** It
originally said the first two cycles "are caught by R10 before the walk" and the third "is caught **only** by
R11". Those two sentences cannot both be true against the reference implementation: `p312-2` emits R10 at
line 211 and calls the walk at line 213, and its own §9 measurement records **all three** cycle shapes as
`unresolved/R10`. The prose described an intent the code did not implement.

The correction is one ordering change and no semantic change:

```
before:  R10 (supersededBy !== null) -> R11 (walk)     R11 unreachable for every cycle
after:   R11 (walk)                  -> R10 (supersededBy !== null)
```

**Why the order is forced rather than chosen.** A supersession cycle exists only if *every* record in it
points somewhere, so the starting record of any cycle has `supersededBy !== null`. An R10-first order
therefore refuses every cycle as `superseded-evidence` and R11 can never run — the check this section
requires would be dead code, which is the same defect Phase 3.11 M4 measured in Phase 3.10 one level up.

**Why the numbering is unchanged.** A rule number is an identifier, not a position. `R03` already executes
after `R12` because it needs a record `R08` produces, and the 41-rule table in §6.6 keeps its order because
that order is what a reader cites. Nothing in the table moves; only the two statements in `checkRecordFields`
swap.

**What each refusal still means, unchanged:** a superseded record whose chain reaches a head is `R10`
(`superseded-evidence` — use the newer record); a record in a self-, two- or three-record cycle, or whose
chain names an absent record or a malformed link, is `R11` (`supersession-cycle` — the registry is corrupt).
Both remain refusals and neither authorizes a run. This is a strictly better diagnostic than R10-first, since
this section already says a `supersession-cycle` reader should treat the registry as corrupt, and a corrupt
registry is not remedied by "use the newer record" when there is no newer record to use.

**A renewal never edits an artifact in place.** The old artifact stays, so a receipt that referenced it remains
checkable against the bytes it actually used.

---

## 6. Corrected classification and capability contract

### 6.1 Three states, and only one of them authorizes

**Proposed.** `classify` returns a discriminated union whose variants differ in **what they carry**, so a
caller cannot bypass a state check by forgetting it:

```
type Classification =
  | { state: "verified-supported";   authorization: Authorization }
  | { state: "verified-unsupported"; mechanismId: string; family: string;
                                     refusal: { rule: string; reason: string } }
  | { state: "unresolved";           refusal: { rule: string; reason: string } }
```

The `verified-unsupported` variant **has no `authorization` field**. This is H2's closure: Phase 3.10's variant
carried one, so an unsupported pool could be issued a receipt, and T-A5 gated only `unresolved`. There is now
no value to pass to `buildIssuanceReceipt` — and `buildIssuanceReceipt` refuses an absent authorization anyway,
so the gate is doubled by construction.

**Measured** (`p312-2` §9): `verified-unsupported authorization=false`.

### 6.2 H2 — the state that cannot authorize

| state | carries an authorization? | may reach `simulate`? | may produce a receipt? |
|---|---|---|---|
| `verified-supported` | **yes** | yes, after `authorizeRun` | yes |
| `verified-unsupported` | **no** | **no** | **no** |
| `unresolved` | **no** | **no** | **no** |

`authorizeRun` requires `classification.state === "verified-supported"` as its **first** statement. Anything
else returns `{ kind: "refused", refusal }`. There is no `modelAvailable` check in `authorizeRun` because there
is nothing to check: an unsupported classification never reaches it with an authorization.

**One measured consequence worth stating.** `PoolType` is `"clmm" | "cp" | "unknown"`
(`core/types/pool-meta.ts:16`) — there is **no `dlmm`**. So a DLMM pool's snapshot says `unknown`, and R31
refuses it as `unresolved` **before** capability is consulted. A DLMM mechanism therefore cannot reach
`verified-unsupported` at all; it reaches `unresolved`. Measured: `H2c a dlmm pool is unresolved, never
verified-unsupported`. This is a stronger outcome than Phase 3.10 proposed, and it falls out of the existing
type rather than from a new rule.

### 6.3 H3 — the family union, enforced at runtime

Phase 3.11 measured that `family: "banana"`, `family: ""` and `family: "unknown"` all reached
`verified-supported`. R25 whitelists the union:

```
MECHANISM_FAMILIES = ["clmm", "cp", "dlmm"]
R25: MECHANISM_FAMILIES.includes(mechanism.family)
     otherwise -> unresolved { rule: "R25", reason: "mechanism-record-malformed:family=<value>" }
```

**`"unknown"` is deliberately not a member.** Phase 3.10's union included it, which let the A5 condition —
"the venue's curve is unknown" — be expressed as an *authorization*. A family is a claim about what the pool
**is**; `unknown` is a statement that no such claim can be made, so it belongs to `unresolved`, not to a
mechanism record.

Measured: seven variants (`"banana"`, `""`, `"unknown"`, `"CLMM"`, `null`, `1`, absent), seven
`unresolved/R25`.

### 6.4 H4 — capability is fail-closed

```
R30: typeof capability.modelAvailable === "boolean"
     otherwise -> unresolved { rule: "R30", reason: "model-availability-not-boolean" }
```

| value | state | why |
|---|---|---|
| `true` | may be `verified-supported` | the only value that may authorize |
| `false` | `verified-unsupported` | an explicit, positive claim that no model exists |
| absent | **`unresolved`** | "never looked" is not "know it is absent" |
| `null`, `"true"`, `1`, `0`, `{}`, `[]` | **`unresolved`** | malformed, so no claim can be read |

Phase 3.11 measured that absent defaulted to supported. Measured now: seven malformed variants, seven refusals,
and `false` reaching `verified-unsupported` rather than `unresolved`.

**Why `false` must stay distinct from absent.** They have different remedies: `false` says "this mechanism has
no model, and adding one is an engine task"; absent says "nobody recorded a capability, and adding one is a
registry task". Collapsing them would send a reader to the wrong file — the same argument Phase 3.10 made for
the three freshness states, applied to capability.

### 6.5 M5 — layout identity and mechanism identity are different things

Phase 3.11 measured that R15 required **exactly one** mechanism to claim `entry.layoutKey`, and that the key is
`programId:space:discriminator` — so two Raydium CLMM pools collided **by construction**, and registering a
second pool on one program made both `unresolved`.

**The repair separates the two concepts:**

| concept | identity | how many may share it |
|---|---|---|
| **account layout** | `layoutKey = programId:space:discriminator` | **many** mechanisms, and many pools |
| **mechanism** | `mechanismId` | one layout, named by `mechanism.layoutKey` |

R15 is **deleted** and replaced by R26:

```
R26: mechanism.layoutKey === entry.layoutKey
     otherwise -> unresolved { rule: "R26", reason: "mechanism-layout-mismatch" }
```

R26 asks the question R15 should have asked: not "is this layout unique?" but **"does the mechanism the entry
names actually live on the layout the entry names?"** A registry with two mechanisms on one layout is now
legal, and an entry that names a mechanism living elsewhere is refused.

Measured (`p312-2` §9): two mechanisms sharing a layout resolve; two pools on one program both resolve; an
entry naming a mechanism whose `layoutKey` differs is `unresolved/R26`.

### 6.6 M6 — refusals are `{rule, reason}`, and no two rules share a rule id

Phase 3.11 measured three shared ids (`invalid-timestamp` ← R3a/R3b, `stale-evidence` ← R4a/R4b,
`artifact-integrity` ← R7/R9), one id (`unresolved`) that was not in the table at all, and 30 emitted ids for
28 rules.

**The repair makes the rule id the testable discriminator and the reason the human string:**

```
{ rule: "R38", reason: "stale-evidence" }
```

- **41 rules, 41 distinct rule ids.** No two rules share one. Measured by `p312-4` §4 against this document's
  own table.
- **No rule id equals a state name.** `unresolved` is a state, never a rule.
- **A reason string may repeat in principle, but in this table it does not** — the 41 rules carry 41 distinct
  reasons (measured by `p312-4` §4). The rule id is still the discriminator a test uses, because it stays
  stable even if a reason is reworded. Phase 3.11's complaint was that a reader could not tell which rule
  fired; the rule id answers that exactly.

**The table below is the complete contract.** Order is deliberate: structural checks before byte checks, and
freshness before the bytes are trusted.

| rule | check | refusal reason |
|---|---|---|
| **R01** | `registry` is a record, and `mechanisms`/`capabilities`/`pools`/`evidence`/`layouts`/`programs`/`maxEvidenceAgeDays` are records | `registry-malformed` |
| **R02** | `asOf` is a strict ISO8601 instant | `invalid-asof` |
| **R03** | `asOf` is not older than the newest evidence the classification relies on | `clock-behind-evidence` |
| **R04** | `registry.pools["<network>:<pool>"]` exists | `registry-entry-absent` |
| **R05** | `entry.network === registry.network` | `network-mismatch` |
| **R06** | `entry.poolAddress === pool` | `pool-address-mismatch` |
| **R07** | the entry carries only known keys | `entry-unknown-key` |
| **R08** | the evidence record exists | `evidence-not-recorded` |
| **R09** | `evidence.verificationStatus === "verified-in-repo"` | `evidence-not-committed` |
| **R10** | `evidence.supersededBy === null` | `superseded-evidence` |
| **R11** | the supersession chain terminates at a head | `supersession-cycle` |
| **R12** | `evidence.kind` is a kind this contract consumes | `evidence-kind-unrecognised` |
| **R13** | the artifact is readable and parseable | `artifact-unreadable` |
| **R14** | `evidence.artifactDigest` is `sha256:<64 hex>` | `artifact-digest-malformed` |
| **R15** | the artifact bytes hash to `evidence.artifactDigest` | `artifact-digest-mismatch` |
| **R16** | `artifact.request.address === entry.poolAddress` | `evidence-pool-mismatch` |
| **R17** | `artifact.response.result.value` has `owner` and `data` | `artifact-response-malformed` |
| **R18** | the artifact's own timestamp, if present, agrees with the evidence record | `timestamp-disagreement` |
| **R19** | `account.owner === entry.observedProgramId` | `program-mismatch` |
| **R20** | `registry.layouts[entry.layoutKey]` exists | `layout-absent` |
| **R21** | `layout.programId === entry.observedProgramId` | `layout-program-mismatch` |
| **R22** | `base64len(account.data) === layout.space` | `space-mismatch` |
| **R23** | `account.data[0..8] === layout.discriminator` | `discriminator-mismatch` |
| **R24** | `mechanisms[entry.mechanismId]` exists | `mechanism-record-absent` |
| **R25** | `mechanism.family` is in the mechanism family union | `mechanism-record-malformed` |
| **R26** | `mechanism.layoutKey === entry.layoutKey` | `mechanism-layout-mismatch` |
| **R27** | `capabilities[entry.mechanismId]` exists | `capability-record-absent` |
| **R28** | `capability.mechanismId` matches its key | `capability-record-malformed` |
| **R29** | `capability.engineModel` is `null` or equals the family | `capability-contradicts-family` |
| **R30** | `capability.modelAvailable` is a boolean | `model-availability-not-boolean` |
| **R31** | `snapshot.pool.type` is `clmm` or `cp` | `pool-type-unrecorded` |
| **R32** | `snapshot.pool.type` equals the mechanism family | `snapshot-type-conflict` |
| **R33** | `registry.programs[entry.observedProgramId]` exists | `program-record-absent` |
| **R34** | a program-deployment artifact is recorded and well-formed | `program-deployment-unrecorded` |
| **R35** | the recorded `programDataHash` matches the observed program bytes | `program-deployment-mismatch` |
| **R36** | the evidence kind has a configured age limit | `evidence-age-limit-unset` |
| **R37** | every timestamp the classification parses is a strict ISO8601 instant | `invalid-timestamp` |
| **R38** | the evidence is within its age limit | `stale-evidence` |
| **R39** | the evidence is within its hard expiry | `expired-evidence` |
| **R40** | the last refresh did not fail | `evidence-refresh-failed` |
| **R41** | an engine model exists for the mechanism family | `model-not-implemented` |

**R41 has two branches, and only one of them is reachable through `classify`.** The reachable branch is the
rule doing its job: `capability.modelAvailable === false` yields `verified-unsupported` with
`{ rule: "R41", reason: "model-not-implemented" }` — an identified mechanism the engine cannot calculate.

The second branch — `{ rule: "R41", reason: "capability-contradicts-engine" }`, emitted when a capability
claims availability for a family outside `ENGINE_MODELS` — is **unreachable through `classify`**, and that is a
theorem rather than an oversight:

```
R31 requires snapshotType in {clmm, cp}
R32 requires snapshotType === family
=>        family in {clmm, cp} = ENGINE_MODELS before R41 runs
=>        !isEngineModel(family) is always false there
```

It is kept as a **defensive invariant** because `decideOutcome` is exported and takes a `ProgramContext`,
which a caller can construct without running R31/R32 — a future engine, a repair script, a test. In that
situation it must fail closed rather than mint an authorization for a family the engine has no model for. This
is the same argument §7.2 makes for comparison 3 in `authorizeRun`: a second line that is never exercised is
still a line that must be correct, and deleting it would leave the decision resting on rules in another file.
`tests/unit/registry/rules-program.test.ts` proves both halves — the reachable half by exact `{rule, reason}`,
and the invariant by sweeping all four families against all four snapshot types and asserting
`capability-contradicts-engine` is never emitted.

This does **not** weaken the `MECHANISM_FAMILIES` / `ENGINE_MODELS` distinction. They remain two separate
unions: R25 whitelists the first (`clmm`, `cp`, `dlmm`), R41 and `Authorization.family` use the second
(`clmm`, `cp`). A `dlmm` mechanism is recognizable — it passes R25 — and is refused by R31 or R32 because
`PoolType` has no `dlmm` member, so it reaches `unresolved`, never `verified-supported` and never
`verified-unsupported`. That is §6.2's H2c outcome, and U8 remains open (how a model joins `ENGINE_MODELS`).

**One rule was missing from the reference implementation's first draft, again.** R07 — the unknown-key check —
was added after the probe's own C3 and C4 attacks **passed**: the entry's `evidenceKind` was being silently
ignored rather than refused. The attack failed only because the age limit had moved to `evidence.kind`, not
because the entry field was rejected. Adding R07 turns "ignored" into "refused". Recorded in §12.5 as S2,
because it is the second time in this package that a rule was needed to make an absence **loud**.

### 6.7 Classification is pure, total, and never throws

**Measured** (`p312-2`, 111 cases): no input throws, including `registry = null`, `mechanisms = []`,
`maxEvidenceAgeDays` absent, `evidence` absent, an artifact that is a directory, a zero-byte artifact, and an
artifact containing `undefined`.

Every map access is guarded and every digest is wrapped. This matters more than it looks: Phase 3.9 measured
that a `TypeError` was reachable from a single bad edit to a committed JSON file, and a caller that catches
broadly would read the crash as "no answer" and continue. A refusal cannot be mistaken for a crash.

---

## 7. Corrected engine authorization boundary

### 7.1 H6 — the gate is in `runSimulation`, before `simulate()`

Phase 3.11 offered two options: change the engine's return type (a wide, non-local change across ten call
sites), or scope the binding to `runSimulation`. **This document takes the second**, and the reason is
measured rather than aesthetic.

**Measured** (`p312-3` §8):

```
simulate.ts mentions refused/unresolved: false
simulate.ts reads input.now:              false
simulate.ts reads input.resultId:         false
```

`simulate()` is documented as "pure by construction: no clock, no randomness, no I/O"
(`core/engine/simulate.ts:3-6`). Adding a refusal channel would either make it partial (a throw) or make every
caller handle a union — and **neither improves the guarantee**, because the authorization is a *precondition*
on the run, not a property of the arithmetic.

**The gate:**

```
runSimulation(deps, request)
  1. read the snapshot, assert its hash          (unchanged)
  2. classification = classify(pool, deps.now())  ← the injected trusted clock
  3. verdict = authorizeRun({ classification, snapshotType, params: request.params })
  4. if verdict.kind === "refused" → return the refusal; simulate() is NEVER called
  5. simulate(...)                                (unchanged)
  6. buildIssuanceReceipt({..., authorization: classification.authorization})
```

**Step 4 is the whole of the boundary.** A refused run produces no `SimulateOutput`, so there is no output that
could be mistaken for a result, and no receipt can be built because there is no authorization to pass.

### 7.2 How the authorized mechanism is compared to the engine's selected model

Three comparisons, in order, and each catches a different disagreement:

| # | comparison | catches |
|---|---|---|
| 1 | `authorization.family ∈ ENGINE_MODELS = ["clmm","cp"]` | a family with no model (R41) |
| 2 | `params.model === authorization.family` | the caller asking for a different model than was authorized |
| 3 | `snapshotType === authorization.family` | the engine's own selection disagreeing, because `selectModel` forces `cp` on an `unknown` pool |

**Comparison 3 is the A5 catch.** `selectModel` (`core/engine/il/select-model.ts:67-70`) returns
`{ model: "cp", isConservative: true }` for `poolType === "unknown"`. Under the repair an `unknown` snapshot is
already `unresolved/R31`, so comparison 3 is a **second line**, not the first. Both are stated because a
design that relies on one check is one edit away from relying on none.

**Measured** (`p312-2` §11):

```
E-authorized clmm on a clmm pool runs                -> authorized
E-A5 authorized clmm on an unknown pool is refused   -> refused
E-unsupported pool is refused                        -> refused
E-unresolved pool is refused                         -> refused
E-requested model differs from authorized family     -> refused
```

### 7.3 What the comparison can and cannot establish

**What it establishes.** That the family the registry authorized, the model the caller requested, and the model
the engine would select **agree**. It therefore catches a contradiction between claims — which is exactly the
A5 defect, where the user requested `clmm`, the pool said `unknown`, and the engine silently ran `cp`.

**What it cannot establish.** That the registry is *right* about the pool. The only authority on a pool's true
family is the registry itself, so a registry that says `clmm` about a DLMM pool cannot be contradicted by
comparing the registry to the engine. Phase 3.10 was right that this is out of scope (U7) and this document
keeps it out of scope.

**Therefore the sentence Phase 3.10's §8.4 overstated is corrected.** It said "the engine runs the authorized
family". The accurate claim is: **the engine runs the model that agrees with the authorized family, or it does
not run.** A two-claim comparison establishes agreement, not truth.

### 7.4 All eight IL-derived fields are withheld for any non-supported pool

**Measured** (`p312-2` section 15, and `p312-3` §10): the eight fields exist in the real types, and the two lists are
disjoint.

| # | field | where |
|---|---|---|
| 1 | `summary.ilUsd` | `core/types/simulate-io.ts:55` |
| 2 | `summary.ilPct` | `:56` |
| 3 | `summary.netUsd` | `:65` |
| 4 | `summary.netPct` | `:67` |
| 5 | `summary.netVsHodlUsd` | `:68` |
| 6 | `summary.breakEvenDay` | `:72` |
| 7 | `health.total` | `core/engine/score/position-health.ts` |
| 8 | `health.band` | same |

**The other fourteen are model-independent at the measured parameters** and may remain, each with its
assumption line: the three fee-band values, `timeInRange`, `entryCost`, `exitCost`, `rebalanceCount`,
`rebalanceCost`, `exitCount`, `daysSimulated`, `interval`, `entryPrice`, `bounds.lower`, `bounds.upper`.

**How withholding is enforced.** Not by a UI filter — by the boundary in §7.1: a refused run produces **no
output at all**, so there is no `summary` to filter. The eight fields are absent because the object that would
carry them was never built. This is stronger than Phase 3.10's proposal, which gated the *rendering*.

**Five indirect surfaces consume those fields and inherit the gate**, because each reads a `SimulateOutput` that
can no longer exist for a non-supported pool: the risk sentence (`core/verdict/risks.ts`), the cost-threshold
assumption line (`core/format/summary-lines.ts`), the resolution panel
(`core/engine/resolution/resolution-gap.ts`), the diagnosis/score-audit panel
(`core/engine/diagnosis/score-audit.ts`), and the venue-comparison panel (`application/compare-venues.ts`).

### 7.5 L6 — the UI claim, qualified

Phase 3.11's L6: Phase 3.10's §7.4 claimed "the UI cannot inject an authorization" as if it were an independent
finding, when it holds **only because** the authorization is a sibling of `params` rather than a member of
`SimParams`.

**Stated correctly:** every UI path that spreads `params` — `compare-venues`, `compute-resolution-gap`,
Stability's `input.base`, Rolling's `base` — spreads **only** `SimParams`. A sibling key is not reachable
through a spread of `params`, so the claim is a **consequence of the relocation**, not a separate property of
the screens. If the authorization had stayed inside `SimParams`, every one of those spreads would carry it and
the claim would be false.

**Measured, and unchanged by this document:** 0 `@solana/*` imports and 0 RPC endpoint references in
`app/src`. The browser cannot mint an authorization from the chain because the browser never talks to the
chain.

### 7.6 L1 — the call-site inventory, restated

Phase 3.11 measured **10** production `simulate()` call sites across **9** files, not the 12 Phase 3.10
inherited. Restated, with how each inherits the gate:

| site | role | how it inherits |
|---|---|---|
| `application/run-simulation.ts:55` | issuance | `authorizeRun` in the same function |
| `app/src/pages/judge-lab/check-hash.ts:79` | issuance | `authorizeRun` before the run |
| `application/verify-result.ts:65` | replay | the receipt's own recorded authorization |
| `scripts/verify.mjs:214` | replay | the same, through the bundle |
| `application/compare-venues.ts:155` | panel | the caller's classification |
| `application/compute-resolution-gap.ts:109` | panel | the caller's classification |
| `app/src/pages/judge-lab/check-fee.ts:108` | judge-lab | its target's classification |
| `app/src/pages/judge-lab/check-fee.ts:111` | judge-lab | the same |
| `core/engine/rolling/outcomes.ts:99` | Rolling | gated before `computeOutcomes` is called |
| `core/engine/stability/stability-row.ts:63` | Stability | gated before the grid is built |

**Two of the ten mint receipts** (`run-simulation.ts`, `check-hash.ts`); the other eight consume results and
inherit the restriction by never being reached. Phase 3.10 said "12 sites, two of which mint" — the "two" was
right and the "12" was wrong.

### 7.7 How Stability, Rolling, judge-lab and issuance inherit the same restriction

The requirement is that no unsupported or unresolved pool can obtain IL-derived results through a **side
door**. Each surface is closed by where the gate sits, not by a copy of the check:

| surface | entry point | why it cannot bypass |
|---|---|---|
| **Stability** | `computeStabilityGrid(request)` → `stabilityRowAt` → `simulate` at `stability-row.ts:63` | the grid's `base` is a `SimulateInput`; the page builds it from a classification, and a refused classification never produces a `base` |
| **Rolling** | `rollingRun(input)` → `computeOutcomes` → `simulate` at `outcomes.ts:99` | `rollingRun` takes a `pool` and `candles`; under the repair it takes the classification too and returns `{ ok: false, reason }` — the shape it **already has** for a short series |
| **judge-lab** | `fixedReceipt` at `check-hash.ts:88`, `checkFee` at `check-fee.ts:108/111` | both issuers route through `buildIssuanceReceipt`; the non-issuing checks read `summary.netUsd` from a run that must be authorized |
| **receipt issuance** | `buildIssuanceReceipt` | refuses an absent authorization; the only producer of an authorization is `classify` |

**Rolling already has the refusal shape.** `RollingRun` is
`{ ok: false; reason } | { ok: true; ... }` (`app/src/pages/rolling-entry/rolling-run.ts:39-47`), and
`rollingReadiness` already returns the failure variant for a short series. Adding an authorization refusal
reuses that shape rather than inventing one — which is why this is a small change and not a redesign.

**Stability needs one addition.** `StabilityRequest.base` is a `SimulateInput`; the page builds it at
`app/src/pages/stability/StabilityPage.tsx:91`. The repair adds the classification to that construction and
refuses before the grid is built, so a refused pool shows a refusal instead of a grid of refusals.

**The invariant this produces.** For every one of the ten `simulate()` sites, reaching `simulate` requires an
`authorization` that came from `classify` and a `snapshotType` that agrees with it. A site that skips the gate
does not compile, because the object it would have to build is missing a required field.

---

## 8. Historical receipt compatibility and migration

### 8.1 The policy

| # | rule |
|---|---|
| **P1** | A receipt is **legacy** iff its key set is exactly the eight legacy keys and it carries neither `schema` nor `authorization`. |
| **P2** | A legacy receipt verifies **only** against the legacy payload (`{engineVersion, snapshotHash, params, result}`), recomputed by `recomputeLegacyReceipt`. |
| **P3** | A legacy receipt is accepted **only** if its full-receipt pin is in `data/receipts/legacy-pins.json`. Otherwise `legacy-receipt-unpinned`, and **not** `MATCH`. |
| **P4** | The pin file is append-only and frozen; adding an entry is a reviewed amendment. |
| **P5** | A receipt with `schema: "receipt/v2"` and no well-formed authorization is **malformed**, never legacy. |
| **P6** | Legacy verification output is labelled `legacy`, and the UI must not render a legacy receipt as a current result. |
| **P7** | No legacy receipt may be used as an `IssuanceAuthorization`. The types do not unify, and `recomputeLegacyReceipt` has no authorization parameter. |

> These are the **policy** rules for historical receipts. They are labelled `P1–P7`, not `H1–H7`, so
> they cannot be confused with the Phase 3.11 **findings** `H1–H6` that §2 traces. The two use different
> letters for exactly this reason.

### 8.2 What is preserved, and what is not

| preserved | not preserved |
|---|---|
| the fixture verifies `isMatch: true`, 0 findings, `sha256:c7ade67e…bbd5b2` | a legacy receipt is not treated as currently authorized |
| the legacy payload is recomputable byte for byte | legacy receipts do not gain classification evidence they never had |
| the engine reproduces `c7ade67e…` from the committed snapshot (**measured**) | a new issuance cannot take the legacy path |
| the fixture's file bytes are unchanged (`sha256:bc8c43a6…33ebb`, 580 B) | a legacy receipt cannot be upgraded to v2 without re-issuing |

### 8.3 M1 — P5 prevents an accidental strip, not a deliberate one

Phase 3.11 measured the attack precisely: an attacker deletes **both** `schema` and `authorization`. P5's
precondition (`schema` present) is then false, P1 classifies the receipt as legacy, and only P3's whitelist
rejects it.

**Restated honestly:**

- **P5 stops an accidental strip.** A tool that drops one field but not the other produces a receipt that is
  `malformed`, not one that silently verifies under the weaker shape. Measured: `legacy-with-authorization` and
  `v2-missing-authorization` are both `malformed`.
- **P5 does not stop a deliberate strip.** Deleting both fields produces a receipt that is **structurally
  indistinguishable from a genuine legacy receipt**. Measured: `readReceiptShape` returns `legacy`.

**What actually rejects it:** the pin whitelist (P3), and only for receipts that are pinned. For an unpinned
receipt the downgrade succeeds structurally.

### 8.4 M2 — the pin set limits blast radius; it does not close Audit A

**Measured** (`p312-3` §7), and the number is worth stating exactly:

```
fixture full-receipt pin   sha256:2ab9f65e1f833d8b495c94c535f45c6affe54de80358f2c53b03f279d5983074
pin covers                 createdAt,date,engineVersion,params,pool,resultId,snapshotHash
a re-minted receipt with the same resultId and createdAt has the SAME pin
```

That is X15, and no pin can separate those two receipts, because their bytes are identical by construction.

**The sentence Phase 3.10 was missing:** *a pin set cannot close Audit A on its own. The type split is the
closure; the pin set only limits the blast radius of replays.* A reader who took "the pin set closes Audit A"
away from Phase 3.10 would believe a fence existed where there is a fence with a gate in it.

**Protecting the pin file.** Phase 3.11 measured that nothing protects `legacy-pins.json` — unlike the registry,
which has `registryHash`. The repair records the pin file's own digest in the **release manifest**, so a
reviewer can check that the pins they are reading are the pins that were reviewed:

```
release manifest (proposed)
  legacyPinsDigest: sha256:…   ← sha256 over the canonical legacy-pins.json
  registryHash:     sha256:…   ← the same value a receipt's authorization carries
```

**The limitation of that protection, stated plainly.** It detects a pin file edited *after* the manifest was
reviewed. It does not detect a manifest edited along with the pin file, because both live in the same
repository. It raises the cost of an undetected edit from "one file" to "two files and a reviewed manifest",
and that is all it does.

### 8.5 The migration order, and why Phase 3.11's G4 does not apply to it

Phase 3.11's G4 measured that Phase 3.10's order was infeasible: step 4 broke the two legacy recompute sites
before step 6 introduced the pin file. **That objection is correct about Phase 3.10's order and does not apply
to this one**, because the split is what *keeps* the recompute sites working rather than what breaks them.

| step | change | fixture effect | depends on |
|---|---|---|---|
| **1** | evidence kinds (`pool-selector`, `program-deployment`), artifact schema, registry schema — **data only, not wired** | none | — |
| **2** | `classify()` pure, 41 rules, three-state union | none | 1 |
| **3** | `Authorization` type; capability fail-closed (R30); family union (R25) | none | 2 |
| **4** | **split** `buildReceipt` into `buildIssuanceReceipt` + `recomputeReceipt` (+ the two shape-specific replays) | **none** — the fixture is legacy and takes the legacy branch | 3 |
| **5** | `readReceiptShape` in both verifiers; legacy pin file; `describeReceiptProblems` retired | none — the fixture's pin is in the file | 4 |
| **6** | `runSimulation`: `classify(deps.now())` → `authorizeRun` → `buildIssuanceReceipt` | none | 3, 4 |
| **7** | judge-lab issuance path gets a classification | none | 6 |
| **8** | verifier re-derives the registry digest and compares the receipt's authorization | none | 5 |
| **9** | Stability / Rolling / compare-venues / resolution-gap inherit the gate | none | 6 |

**Why step 4 is safe in a way Phase 3.10's step 4 was not.** The split lands **both** functions in one commit,
and both recompute call sites change to the dispatcher in that same commit. There is no window in which a
legacy recompute site calls an issuance function. Phase 3.10's order changed the builder's behaviour first and
its call sites later, which is why the window existed.

**Why the fixture is unaffected at every step.** Steps 1–3 add modules nothing calls. Step 4 adds functions
and changes two call sites to dispatch — and the fixture **is** legacy, so it takes the legacy branch and
hashes exactly as before. Steps 5–9 add checks that a legacy receipt passes or does not reach.

**Measured:** `sha256:c7ade67e…bbd5b2` reproduces from the committed snapshot under the split design, and the
v2 payload would produce `sha256:900b8b2a…920106` instead. The split is not cosmetic.

### 8.6 What "legacy" will mean after this phase

A legacy receipt is a **historical artefact with a verified computation and no classification**. Its
verification says: the engine reproduces this hash from this committed snapshot and these params. It does not
say, and must never be rendered as saying: this pool was classified, this mechanism was authorized, or this
result may be produced again today.

---

## 9. Updated acceptance tests

Every test names what it enforces and what breaks if the guarantee is removed. `proposed`. The rule each test
targets is named so a failure points at a rule rather than at a screen.

### 9.1 Receipt lifecycle (C1, C2, L3)

| # | test | expected | fails if |
|---|---|---|---|
| **T-RCPT-1** | call `buildIssuanceReceipt` with no authorization | throws, naming the absent authorization | a new unclassified receipt can be minted |
| **T-RCPT-2** | verify the committed fixture through `recomputeReceipt` | `isMatch: true`, 0 findings, `c7ade67e…` | legacy replay breaks |
| **T-RCPT-3** | `recomputeLegacyReceipt` given a v2 receipt | `malformed/not-a-legacy-receipt:v2` | legacy recomputation becomes an issuance path |
| **T-RCPT-4** | build a v2 receipt, serialise, re-read, re-derive the payload | hash matches | the return literal drops a hashed field (C2) |
| **T-RCPT-5** | `JSON.parse(JSON.stringify(v2Receipt))` then recompute | identical `resultHash` | the payload is not reconstructible from the receipt |
| **T-RCPT-6** | a v2 receipt with `schema` and no `authorization` | `malformed/v2-missing-authorization`, **not** legacy | stripping one field downgrades the shape (L3's second meaning) |
| **T-RCPT-7** | a receipt with `authorization` and no `schema` | `malformed/legacy-with-authorization` | a hybrid verifies under either shape |
| **T-RCPT-8** | a legacy receipt with an unexpected extra key | `malformed/legacy-key-set` | an extra key is silently ignored |
| **T-RCPT-9** | the replay return value's key set | exactly `kind,resultHash,shape` | a receipt field appears in a replay result |
| **T-RCPT-10** | arity of both replay functions | 1 each | an authorization can be passed to a replay |

### 9.2 Evidence contract (C3, C4, H1, M3, M4, M7, L2)

| # | test | expected | fails if |
|---|---|---|---|
| **T-EVID-1** | add `entry.evidenceKind` to a pool entry | `unresolved/R07` | the deleted field can be reintroduced |
| **T-EVID-2** | 2020 evidence with `maxEvidenceAgeDays["program-deployment"] = null` | `unresolved/R38` | the age limit is keyed off anything but `evidence.kind` |
| **T-EVID-3** | add `entry.observedAt` to a pool entry | `unresolved/R07` | a second timestamp source can be reintroduced |
| **T-EVID-4** | artifact `observedAt` disagrees with the evidence record | `unresolved/R18`, reason `timestamp-disagreement` | disagreement is reported as staleness |
| **T-EVID-5** | the program is upgraded, the registry is not | `unresolved/R35` | `programDataHash`'s value is not read (M3) |
| **T-EVID-6** | no program-deployment artifact | `unresolved/R34` | F4 is a reminder rather than a check |
| **T-EVID-7** | a fully fabricated artifact, registry **not** writable | `unresolved/R15` | a fabricated artifact passes |
| **T-EVID-8** | a fully fabricated artifact, registry **writable** | `verified-supported` — **asserted as the documented residual** | the residual is hidden instead of stated (H1) |
| **T-EVID-9** | a three-record supersession cycle behind a non-head start | `unresolved/R11` | the cycle walk is absent (M4) |
| **T-EVID-10** | an artifact that is a directory / zero bytes / invalid JSON | `unresolved/R13`, no throw | a malformed file crashes the classifier (M7) |
| **T-EVID-11** | an artifact containing `undefined` | `unresolved/R13`, no throw | `canonicalize`'s throw escapes (M7) |
| **T-EVID-12** | the artifact schema has no `artifactDigest` field | present in the registry record only | a self-referential digest reappears (L2) |
| **T-EVID-13** | `mechanism.family` absent, `capability` present | `unresolved/R25`, **not** a `TypeError` | a malformed registry crashes |
| **T-EVID-14** | `registry = null`, `mechanisms = []`, `maxEvidenceAgeDays` absent | `unresolved/R01` for each | structural damage is unhandled |
| **T-EVID-15** | `observedAt = "2026-02-30T00:00:00Z"` | `unresolved/R37` | `Date.parse` normalisation is trusted |
### 9.3 Freshness and clock (H5, L5)

| # | test | expected | fails if |
|---|---|---|---|
| **T-FRESH-1** | issuance with an `asOf` older than the newest artifact | `unresolved/R03` | a new issuance can be authorized on stale evidence |
| **T-FRESH-2** | replay the same receipt twice, years apart | identical verdict | classification is clock-dependent |
| **T-FRESH-3** | evidence observed exactly `limit` days before `asOf` | `unresolved/R38` (half-open) | two implementers differ by one instant |
| **T-FRESH-4** | `expiresAt === asOf` | `unresolved/R39` (half-open) | the expiry boundary is unspecified |
| **T-FRESH-5** | `expiresAt = "2026-13-45T99:99:99Z"` | `unresolved/R39` | a malformed expiry never expires |
| **T-FRESH-6** | `lastRefresh.status = "retryable-unreachable"` | `unresolved/R40` | a recorded outage is ignored |
| **T-FRESH-7** | `supersededBy` set | `unresolved/R10` | supersession is unenforced |
| **T-FRESH-8** | `maxEvidenceAgeDays["pool-selector"]` absent | `unresolved/R36` for every pool | an unratified number gets a silent default |

### 9.4 Classification and capability (H2, H3, H4, M5, M6)

| # | test | expected | fails if |
|---|---|---|---|
| **T-CLASS-1** | `modelAvailable: false` | `verified-unsupported`, and **no `authorization` key** | an unsupported pool can be issued |
| **T-CLASS-2** | `family` ∈ {`"banana"`,`""`,`"unknown"`,`"CLMM"`,`null`,`1`,absent} | `unresolved/R25` for all seven | the family union is not enforced (H3) |
| **T-CLASS-3** | `modelAvailable` ∈ {absent,`null`,`"true"`,`1`,`0`,`{}`,`[]`} | `unresolved/R30` for all seven | capability is fail-open (H4) |
| **T-CLASS-4** | two mechanisms share one `layoutKey`; two pools on one program | both resolve | the layout key is treated as a mechanism identity (M5) |
| **T-CLASS-5** | the rule table | 41 rules, 41 distinct ids, 0 equal to a state name | two rules share a refusal id (M6) |
| **T-CLASS-6** | an entry naming a mechanism whose `layoutKey` differs | `unresolved/R26` | a mechanism can claim a layout it does not own |
| **T-CLASS-7** | `snapshot.pool.type = "unknown"` | `unresolved/R31` | the A5 condition reaches a classification |
| **T-CLASS-8** | `snapshot.pool.type` contradicts the family | `unresolved/R32` | a contradictory snapshot is classified |

### 9.5 Engine boundary (H6, L1)

| # | test | expected | fails if |
|---|---|---|---|
| **T-ENG-1** | authorized `clmm` on an `unknown`-type pool | refusal; `simulate()` never called | A5 silently substitutes the curve |
| **T-ENG-2** | `authorizeRun` with a `verified-unsupported` classification | refusal | an unsupported pool reaches the engine |
| **T-ENG-3** | `authorizeRun` with an `unresolved` classification | refusal | an unclassified pool reaches the engine |
| **T-ENG-4** | the production `simulate()` call-site count | 10 sites across 9 files, 2 minting | the inventory drifts from the document (L1) |
| **T-ENG-5** | a UI path that spreads `params` | cannot carry a sibling key | the relocation's consequence is claimed as independent (L6) |
| **T-ENG-6** | `family: "dlmm"` with `modelAvailable: true` | `unresolved/R31` (no `dlmm` in `PoolType`) | a family with no model is authorized |
| **T-ENG-7** | a refused run | no `summary`, so none of the 8 IL-derived fields exists | a withheld field is merely hidden |
| **T-ENG-8** | the 8 withheld and 14 model-independent lists | disjoint, and all 8 exist in the real types | a withheld field name is wrong |

### 9.6 Legacy and downgrade (M1, M2)

| # | test | expected | fails if |
|---|---|---|---|
| **T-LEGACY-1** | the fixture's full-receipt pin | `sha256:2ab9f65e…5983074` | the pin convention changes silently |
| **T-LEGACY-2** | a fresh issuance's full pin | not in the pin set | a new issuance is laundered as legacy |
| **T-LEGACY-3** | delete **both** `schema` and `authorization` | structurally `legacy`; rejected only by the pin whitelist — **asserted as the documented residual** | the downgrade is claimed to be closed (M1) |
| **T-LEGACY-4** | re-mint with the fixture's own `resultId` + `createdAt` | same pin — **asserted as the documented residual** | X15 is claimed to be solved (M2) |
| **T-LEGACY-5** | the release manifest's `legacyPinsDigest` | matches the committed pin file | the pin file is unprotected |

### 9.7 Rule-interaction tests

Phase 3.11's most important methodological finding was that **a 28-rule table validated case-by-case does not
test rule interactions**. These apply two adversarial inputs at once and assert which rule wins, so the
precedence is pinned rather than emergent.

| # | combined input | expected | why this pair |
|---|---|---|---|
| **T-INT-1** | `family: "unknown"` + `modelAvailable: true` + `pool.type: "clmm"` | `unresolved/R25` | the A5 condition plus a capability claim that would otherwise authorize |
| **T-INT-2** | `family: "dlmm"` + `modelAvailable: true` + `pool.type: "unknown"` | `unresolved/R31` | a family with no model plus a snapshot that cannot support it |
| **T-INT-3** | `capability.mechanismId` ≠ its key + a valid family | `unresolved/R28` | a capability record filed under the wrong mechanism |
| **T-INT-4** | stale evidence + a supersession cycle | `unresolved/R10` | the cheaper structural refusal must win over freshness |
| **T-INT-5** | an unknown entry key + stale evidence | `unresolved/R07` | R07 must fire before freshness, so a reintroduced field is always loud |
| **T-INT-6** | `pool.type: "cp"` + `family: "clmm"` + `modelAvailable: true` | `unresolved/R32` | a capability claim cannot override a snapshot contradiction |
| **T-INT-7** | two mechanisms on one layout + the entry's mechanism has no capability | `unresolved/R27` | a legal shared layout does not imply a legal entry |
| **T-INT-8** | a fabricated self-consistent artifact + a stale `asOf` | `unresolved/R03` | the clock rule fires even when the bytes are self-consistent |
| **T-INT-9** | an expired entry + superseded evidence | `unresolved/R10` | supersession precedes expiry |

### 9.8 What these tests prove, and what they do not

**They prove:** the control flow refuses each attack, the refusals are distinguishable, and the interactions
have a pinned precedence.

**They do not prove:** that any real pool is supported, that any artifact is authentic, or that the numbers are
economically right. **A green suite is not economic validation.** The tests run against synthetic fixtures
built by the probe; there is no registry and no evidence artifact in the repository to run them against.

---

## 10. Implementation dependency sequence

§8.5 states the order. This section states the **graph** behind it: what depends on what, what may run in
parallel, what must never be reordered, and which decisions gate *implementation* rather than ratification.
The order is a safety property, not a project plan — a step that lands out of order does not merely delay the
next one, it reopens a Critical finding.

### 10.1 The graph

```
1  schemas (data only)
      │
      ▼
2  classify(): 41 rules, three-state union
      │
      ▼
3  Authorization type; capability fail-closed (R30); family union (R25)
      │
      ├──────────────────────────────┐
      ▼                              ▼
4  split builders                6  runSimulation gate
   buildIssuanceReceipt             classify(deps.now()) → authorizeRun → buildIssuanceReceipt
   recomputeReceipt                   │
      │                              ├──▶ 7  judge-lab issuance
      ▼                              └──▶ 9  Stability / Rolling / compare / gap
5  verifiers + legacy pin file
      │
      ▼
8  verifier re-derives registry digest, compares the receipt's authorization
```

The two edges that carry the repair are **3 → 4** (the issuance builder needs the authorization *type* to
exist before it can require one) and **4 → 6** (the runtime gate calls the issuance builder, so the builder
must already be split). Everything else is additive.

### 10.2 What each step unblocks, and what blocks it

| step | unblocks | blocked until |
|---|---|---|
| **1** schemas | nothing at runtime; gives 2 and 4 their shapes | — |
| **2** `classify()` | 3 (capability rules), 6 (the gate) | 1 |
| **3** `Authorization` | 4 (the issuance signature), 6 (the gate) | 2 |
| **4** split builders | 5 (verifier dispatch), 6 (issuance) | 3 |
| **5** verifiers + pins | 8 (the digest comparison) | 4 |
| **6** runtime gate | 7, 9 | 3, 4 |
| **7** judge-lab | — | 6 |
| **8** verifier digest | — | 5 |
| **9** inheritance | — | 6 |

### 10.3 The critical path, and what may run in parallel

The longest chain is **1 → 2 → 3 → 4 → 5 → 8**, six steps. Step **6** branches off at 4, and steps **7** and
**9** branch off at 6. Therefore:

- **After 5:** step 8 may proceed in parallel with 6, 7 and 9. It touches only the verifier and the pin file,
  and shares no file with the runtime gate.
- **After 6:** steps 7 and 9 may proceed in parallel. They consume the same gate but do not touch each other.
- **Nothing else parallelises.** Steps 2, 3 and 4 each introduce the type the next consumes; there is no
  smaller cut that keeps the tree compiling.

### 10.4 What must never be reordered

| pair | why |
|---|---|
| **3 before 4** | `buildIssuanceReceipt` takes an `Authorization`; the type must exist first. |
| **4 before 5** | the verifier dispatches to `recomputeReceipt`, which the split introduces. |
| **4 before 6** | `runSimulation` calls `buildIssuanceReceipt`. Landing the gate first recreates C1/C2: an issuance path with a single builder. |
| **2 before 3** | the capability rules (`R30`, `R25`) live inside `classify`; there is nothing for `Authorization` to carry before they exist. |
| **1 before 2** | `classify` reads the registry and artifact schemas. |
| **5 before 8** | step 8 reads the pin file that step 5 writes. |

**The one ordering error Phase 3.10 made** was changing the builder's behaviour (step 4 in its numbering)
before its call sites (step 6), which left the two legacy recompute sites calling an issuance function for one
commit. This order is safe because step 4 lands **both** functions and moves **both** recompute sites to the
dispatcher in the same commit. There is no window.

### 10.5 The six implementation preconditions

These block **implementation**, not ratification. The contract is fail-closed while they are absent, so a
ratified design can wait for them without issuing anything wrong.

| # | precondition | why it blocks implementation | tracked as | what the contract does meanwhile |
|---|---|---|---|---|
| **P-1** | no registry exists (`data/registry/` absent) | there is no entry to classify | U1, U2 | `R04` refuses every pool as `unresolved` |
| **P-2** | no evidence artifact exists (`data/evidence/` absent) | there are no bytes to digest | U2 | `R08` refuses every entry as `unresolved` |
| **P-3** | no on-chain memo exists (`scripts/stamp.mjs` never run) | there is no out-of-registry provenance anchor | U3 | no provenance is claimed; registry hashes are **consistency only** |
| **P-4** | no evidence-refresh owner is named | `lastRefresh` cannot be recorded honestly, and stale evidence cannot be renewed | U7 | `R40` refuses a recorded failure; `R03` refuses a clock behind the evidence |
| **P-5** | the age-limit numbers are unratified | `maxEvidenceAgeDays` has no value | U5 | `R36` refuses **everything** — there is deliberately no default |
| **P-6** | no signature exists | a fabricated artifact cannot be distinguished from a real one | U9 | the H1 residual is stated, not hidden |

**Why this is not a reason to withhold ratification.** A design that required U1–U10 to be decided before it
could be reviewed would be deciding them by fiat. The contract's value is that it refuses correctly in their
absence; that refusal is what §9 tests.

### 10.6 Rollback, and why the fixture is invariant at every step

Each step is independently revertible, and the fixture is `MATCH` at every step:

- Steps 1–3 add modules nothing calls.
- Step 4 adds two functions and moves two call sites to the dispatcher. The fixture **is** legacy, so it takes
  the legacy branch and hashes exactly as before (`sha256:c7ade67e…bbd5b2`).
- Steps 5–9 add checks a legacy receipt passes or never reaches.

**If any step moves the fixture, that step is defective — the order is not.** No step changes the legacy
payload, so no step needs a `config.version` bump. This is measured, not assumed: the v2 payload would produce
`sha256:900b8b2a…920106`, and the legacy payload reproduces `sha256:c7ade67e…bbd5b2` (`p312-3` §3).

---

## 11. Remaining unresolved decisions

These are the decisions this design **deliberately does not make**. None is silently dropped: each names why
it is open, who owns it, what the contract does while it is open, and whether it blocks ratification or only
implementation. A repair that quietly decided them would be claiming authority it does not have.

### 11.1 The ten decisions

| # | decision | why it is open | owner | contract behaviour while open | blocks |
|---|---|---|---|---|---|
| **U1** | who may author a registry entry, and what review makes `verified-in-repo` mean anything | the repository has no registry and no review process | user | `R04` refuses every pool | implementation |
| **U2** | the exact evidence-artifact envelope (`{request, response}`) and where it is committed | no artifact has ever been recorded | user | `R08`/`R13` refuse every entry | implementation |
| **U3** | the on-chain memo that anchors provenance | `scripts/stamp.mjs` has never run; no memo exists | user | no provenance claim; registry hashes are consistency only | authenticity, not the contract |
| **U4** | which historical receipts are in the legacy pin set | the pin file is proposed, not populated | user | `P3` refuses any unpinned legacy receipt | implementation of legacy verification |
| **U5** | the `maxEvidenceAgeDays` numbers | any finite limit is a policy choice, not a safety property | user | `R36` refuses everything; there is no default | implementation |
| **U6** | per-pool hard expiry and refresh cadence | depends on U7 and on how volatile each pool is | user | `expiresAt: null` is allowed; `R39`/`R40` apply when set | implementation of expiry policy |
| **U7** | who refreshes evidence, and by what procedure | the browser has no RPC path and no owner is named | user | `R40` refuses a recorded failure; stale evidence stays refused | implementation |
| **U8** | how a new engine model joins `ENGINE_MODELS` | only `clmm` and `cp` exist today | engineering | `R41` refuses any family with no model | nothing today |
| **U9** | the external signature: algorithm, key custody, what is signed | no signing key or scheme exists | user | no signature is checked; the H1 residual stands | authenticity claims |
| **U10** | whether the economic numbers are right | outside the contract; no benchmark exists | user | nothing in the contract claims it | product claims, not the contract |

### 11.2 U3 — there is no memo, so there is no authenticity link

Phase 3.11's link **L4** was "the receipt is anchored on chain". It is absent: `scripts/stamp.mjs` has never
been run, so no transaction carries the receipt's hash. **This document does not claim the link exists.** What
a registry digest proves is that the bytes a verifier read match the bytes a reviewer recorded — **consistency,
not authenticity**. A caller who can rewrite both the artifact and the registry produces a self-consistent
pair that passes every rule (H1 residual, §9.2). Only an out-of-registry anchor (U3) or a signature (U9)
raises that cost. Neither is implemented, and the design says so in the same table where it says the attack
succeeds.

### 11.3 U5 — the age-limit mechanism is ratified; the numbers are not

The design ratifies **that** an age limit is required, that it is keyed off `evidence.kind`, and that an
unset limit refuses everything (`R36`). It does **not** ratify `30 days`, or any other number. The reason is
that the number is a policy trade-off, not a correctness property: a pool account can be closed one second
after a valid observation, so no finite limit makes stale evidence *safe* — it only bounds how stale it may
be. Choosing the number is the user's call, and until it is chosen the contract refuses. This is why §5.6
lists the number as unratified rather than proposing one.

### 11.4 U7 — no one is named to refresh evidence

Freshness rules are only as good as the refresh procedure behind them. Today the browser has no RPC path
(measured: zero `@solana` imports, zero RPC endpoints in `app/`), so evidence is captured out of band, and
**no owner is named**. The contract can refuse stale evidence, but it cannot make fresh evidence appear. Until
U7 is decided, `lastRefresh` is a claim nobody is accountable for and `R40` is the only check on it. This is
the one unresolved item that most directly limits the product, and it is recorded here rather than implied.

### 11.5 U9 — no signature exists, so provenance is not claimed

The H1 residual is closed only by an anchor outside the registry's writable surface. The two candidates are a
memo (U3) and a signature (U9). Neither exists. The design therefore distinguishes, in every place it matters,
**registry consistency** (what the rules check) from **authenticity** (what they cannot). A signature would
let a verifier check that a holder of a key attested to the registry digest; without one, a self-consistent
fabrication passes. The design does not simulate a signature, and does not describe one as implemented.

### 11.6 What ratification decides, and what it does not

Ratifying this design accepts **the rules and their fail-closed behaviour**. It does **not** supply U1–U10,
and it does not make the product able to issue a receipt. Under the contract as written, with no registry and
no age limit configured, **every committed pool is `unresolved`** — the correct outcome, and the same outcome
Phase 3.6's Standard S already reached.

---

## 12. Change log and read-only verification

### 12.1 The boundary: what was inspected, what was changed

| category | files | status |
|---|---|---|
| **changed by this phase** | `docs/decision-package-phase3-12-design-repair.md` | **new — the only file this phase added** |
| inspected read-only | `application/build-receipt.ts`, `application/verify-result.ts`, `application/run-simulation.ts`, `scripts/verify.mjs`, `app/src/pages/judge-lab/check-hash.ts`, `core/engine/simulate.ts`, `core/engine/il/select-model.ts`, `core/types/simulate-io.ts`, `core/engine/clamp-params.ts`, `core/hash/canonicalize.ts`, `core/hash/digest.ts`, `core/types/pool-meta.ts`, `core/types/sim-params.ts`, `config/load-config.ts`, `adapters/solana/rpc.ts`, `adapters/solana/memo.ts`, `scripts/stamp.mjs`, `scripts/check-arch.mjs`, `scripts/check-guards.mjs` | unchanged |
| not changed | application source, configuration, snapshots, fixtures, receipts, formulas, baselines, `engineVersion`, `config.version`, Phase 3.10, Phase 3.11 | unchanged |
| not performed | commit, deploy, `scripts/stamp.mjs`, video | not performed |

**Measured:** `git status --porcelain` reports **61** entries; the working tree carried 60 before this phase,
and the single new entry is this document. `HEAD` is `78600d8967594238add50a3a92d3796c5d6064ac` — unchanged.
Phase 3.10 is 66,849 bytes and Phase 3.11 is 51,687 bytes, both byte-for-byte as delivered.

### 12.2 Fixture integrity

| property | value | status |
|---|---|---|
| bytes | **580** | unchanged |
| file digest | `sha256:bc8c43a6…33ebb` | unchanged |
| `resultHash` | `sha256:c7ade67e…bbd5b2` | unchanged |
| full-receipt pin | `sha256:2ab9f65e…5983074` | unchanged |
| verifier verdict | **MATCH** | unchanged |

The fixture is the one artifact that would move if the split were wrong. It does not move, which is the
strongest single piece of evidence that legacy replay and new issuance are physically separate paths.

### 12.3 Verification battery

Run this session, from `ambang/`:

| check | command | result |
|---|---|---|
| unit/integration | `node node_modules/vitest/vitest.mjs run` | **211 files, 3,089 tests passed**, 49.08 s, exit 0 |
| types | `node node_modules/typescript/bin/tsc --noEmit` | exit 0 |
| lint | `node node_modules/eslint/bin/eslint.js .` | exit 0 |
| architecture | `node scripts/check-arch.mjs` | layer purity **219 files**; file size **521 files**, largest `tests/integration/build-snapshot.test.ts` (322); coverage **121 source, 104 tested, 17 exempt**; exit 0 |
| guards | `node scripts/check-guards.mjs` | **13 guards held, 5 controls clean**; exit 0 |
| fixture | `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH**, `resultHash c7ade67e…`, `snapshotHash cf751e6a…`; exit 0 |

**These are the same counts Phase 3.11 measured** (3,089 tests, 211 files; 121/104/17; 13/5). This phase
changed no source, so an unchanged battery is the expected result, and a changed one would have been the
finding.

### 12.4 Probes and the document audit

| probe | what it establishes | outcome |
|---|---|---|
| `p312-1-verify-cited-facts.mjs` | every figure this document cites is re-derived from source | two Phase 3.11 claims corrected (§1.4) |
| `p312-2-classify-repair.mjs` | the corrected contract, as executable rules | **41 rules, 111 cases, 111 passed, 0 failed** |
| `p312-3-callsites-and-migration.mjs` | the four call sites, the fixture reproduction, the migration order, the engine boundary | **all checks pass** |
| `p312-4-doc-audit.mjs` | this document: 12 sections, rule-id closure, `{rule, reason}` pair uniqueness, enforcement paths, test-id definitions, cross-references, 23 finding rows, 20 condition rows, forbidden claims, verdict | **exit 0, no structural problems** |

The audit is the check that matters most, because Phase 3.11's central finding was prose that no control flow
enforced. It reads **this document's own table**, not the probe's, and fails if a cited rule is not defined, a
cited path does not exist, a test id is defined twice, or a finding has no row. A green audit means the
document is internally closed; it does not mean the design is implemented.

### 12.5 Self-corrections made during this phase

| # | what was wrong | correction |
|---|---|---|
| **S1** | Phase 3.11 states `VerifyDeps.engineVersion` is never consulted. | **Measured:** it is read at `application/verify-result.ts:109` and `:112`. The accurate claim is narrower — it is **not used as hash input**. Corrected in §1.4. |
| **S2** | Phase 3.11 reports an app-file denominator of 201. | **Measured:** `app/src` holds **163 files**, 150 of them `.ts`/`.tsx`. The conclusion (no RPC in the browser) stands; the denominator was wrong. Corrected in §1.4. |
| **S3** | Inserting `R37` (strict timestamps) shifted the age, expiry, refresh and model rules by one, and the first draft left them misaligned. The doc audit also treated a repeated *reason* as a shared *id*. | Renumbered to **41 rules** (`R37` timestamp, `R38` age, `R39` expiry, `R40` refresh, `R41` model), re-ran the probe to **111/111**, and changed the audit to check **`{rule, reason}` pairs** — a reason may repeat (`invalid-timestamp` on `R37` and `R39`) because the rule id is the discriminator. |
| **S4** | §5.7 asserted that a three-record supersession cycle "is caught **only** by R11", while `p312-2` emits R10 at line 211 *before* calling the walk at line 213 and its own §9 measurement records all three cycle shapes as `unresolved/R10`. The prose and the reference code contradicted each other, and the code made R11 dead for every cycle. | **Stage B repair:** R11's walk now runs before R10 in `checkRecordFields`. This is forced rather than chosen — a cycle exists only if every record in it points somewhere, so the start record of any cycle has `supersededBy !== null`, and an R10-first order refuses every cycle before the walk can see it. Contract numbering is unchanged, because a rule number is an identifier and not a position (`R03` already runs after `R12`). No input becomes authorized: a valid supersession chain is still `R10`, a cycle is now `R11`, and both are refusals. §5.7 records the correction in place. |
| **S5** | R41's `capability-contradicts-engine` branch was reported as a plain unreachable rule, without distinguishing it from R41's reachable half. | R41 **is** reachable through `classify` via `modelAvailable === false` → `verified-unsupported`. Only the contradiction *branch* is unreachable, and it is now documented in §6.6 as a defensive invariant with its proof (`R31 ∧ R32 ⇒ family ∈ ENGINE_MODELS`) and a sweep test that fails if a future edit widens R31 or relaxes R32. |

### 12.6 What the checks prove, and what they do not

**They prove:** the document is structurally closed (every rule defined and cited, every path real, every test
defined once, every finding and condition mapped); the reference implementation refuses 111 of 111 adversarial
cases, including nine two-attack combinations; the committed fixture still verifies as `MATCH`; the source tree
is unchanged and its battery is green.

**They do not prove:** that the design is implemented, that any real pool is supported, that any artifact is
authentic, that the age limits are right, or that the numbers are economically right. **A green suite is not
economic validation.** There is no registry and no evidence artifact in the repository to run against, so the
111 cases exercise the *rules*, not the *world*.

### 12.7 Read-only statement

This phase added exactly **one** file — this document. No application source, configuration, snapshot,
fixture, receipt, formula, baseline, `engineVersion` or `config.version` was changed. No commit was created,
nothing was deployed, `scripts/stamp.mjs` was not run, and no video was produced. Phase 3.10 and Phase 3.11
are preserved unchanged. **No decision is marked approved**; only the user can ratify a design.

**Revised verdict, restated:** **READY FOR RATIFICATION** — a verdict about the design, not the
implementation. Six implementation preconditions (§10.5) and ten open decisions (§11) remain, all recorded
rather than hidden.

---
