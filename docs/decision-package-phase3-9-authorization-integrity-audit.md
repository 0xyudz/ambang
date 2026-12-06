# Decision package — Phase 3.9: authorization integrity and evidence enforcement audit

**Status:** STRICT READ-ONLY AUDIT. Nothing in this document is approved. This task adds exactly **one
file** — this document. No application source, configuration, snapshot, fixture, receipt, baseline, formula,
version or hash was changed. `config.version` is still `1.0.0`, `HEAD` is still `78600d8`, no commit was
created, and `tests/fixtures/receipt-sample.json` still verifies **MATCH** (`sha256:c7ade67e…bbd5b2`). A24a
is closed and is not reopened. G2/G3 and `gate-facts.ts` are not touched. `scripts/stamp.mjs` was not run.
Classification, registry, authorization and DLMM remain **unimplemented**.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`.

**What this audit is.** Phase 3.8 answered P1–P5 and produced a verdict of READY FOR IMPLEMENTATION DESIGN.
It was not approved, and the brief asks whether four specific guarantees actually hold. This document tests
them against the source and against probes, and it does **not** take Phase 3.8's own claims as evidence.
Every finding below is a measurement of the tree or of a transcription of the Phase 3.8 contract, labelled.

**The short answer: two of the four guarantees hold, and two do not.**

| # | guarantee | verdict | severity |
|---|---|---|---|
| **A** | New simulations cannot bypass classification authorization through the legacy path | **FAILS** | **Critical** |
| **B** | A receipt's authorization can be distinguished from a caller-invented one | **FAILS** as designed; **closable** by a small amendment | **High** |
| **C** | `verified-*` requires deterministic verification of the committed evidence artifact | **FAILS** — 8 of 10 adversarial cases return `verified-supported` | **Critical** |
| **D** | Freshness cannot silently become permanent | **FAILS** — `expiresAt: null` authorizes forever | **Critical** |

---

## 0. Findings in one page

1. **Audit A is a real hole, and Phase 3.8's "legacy branch" does not close it.** `params.authorization` is
   optional, so a *new* caller omits it and takes the legacy path. **Measured:** a brand-new
   `runSimulation` call with no authorization produced a receipt whose `resultHash` is
   `sha256:c7ade67e…bbd5b2` — **byte-identical to the historical fixture** — and `scripts/verify.mjs`
   returned `MATCH`, exit 0. **Measured:** 0 of 4 layers (`runSimulation`, `buildReceipt`, `simulate`,
   `verifyResult`) can tell a new unclassified issuance from a legacy replay.

2. **A pin-set of known-good hashes does not fix it — measured.** Because `resultHash` covers
   `{engineVersion, snapshotHash, params, result}` and **not** `resultId`/`createdAt`, any re-run of the same
   pool+date+params reproduces the pinned hash. **Measured:** a new run using the fixture's own params
   reproduced `c7ade67e…` exactly. The discriminator cannot live in the hashed payload; it must be a
   property of the **call**, which means the issuance path and the replay path need **different types**.

3. **Audit B: an invented `mechanismId` verifies MATCH.** **Measured:** `authorization =
   {mechanismId: "totally-made-up:mechanism-xyz", family: "clmm"}` produced a receipt that
   `scripts/verify.mjs` accepts with **0 findings, exit 0**. A wrong-venue authorization
   (`raydium:poolstate-clmm`) on a Meteora **DLMM** pool also verifies MATCH. The verifier cannot check
   provenance because it never loads the registry.

4. **Audit B has a cheap fix that costs zero hash.** **Measured:** a verifier that (K2) re-derives the
   registry digest from the committed file and (K3) compares `registry.pools[pool].mechanismId` to
   `params.authorization.mechanismId` catches **all seven** forgeries tested, including the invented
   mechanism, the invented family, the wrong venue, the forged digest and the missing authorization. The
   registry digest is stored **outside** `resultHash`, so this costs no hash movement and cannot invalidate
   the fixture. What it still does **not** establish is authenticity, and §3.5 says so in those words.

5. **Audit C is the most serious finding: Phase 3.8's `classify()` performs 0 of the 11 checks the brief
   names.** Transcribed literally from §4.4 and tested against 10 adversarial registries, **8 returned
   `verified-supported`**, including: evidence belonging to another pool, artifact bytes that disagree with
   the claimed space, a discriminator on the wrong program, two mechanisms sharing a layout, a capability
   whose `engineModel` contradicts the mechanism family, an artifact path that does not exist on disk, a
   devnet entry matched by a mainnet lookup, and a null `programDataHash`.

6. **Audit C also has a crash.** **Measured:** if `mechanisms[id]` is absent but `capabilities[id]` is
   present, `classify()` throws `TypeError: Cannot read properties of undefined (reading 'family')` instead
   of refusing. Phase 3.8's rule R11 ("an invalid registry fails the build") is the intended defence, but
   R11 is a build-time validator that **does not exist** and is not part of the `classify()` contract.

7. **Audit D: `expiresAt: null` authorizes forever.** **Measured:** an entry whose evidence was observed on
   `2020-01-01` and whose `expiresAt` is `null` returns `verified-supported` at 2026, 2031, 2040 and 2099.
   `observedAt` is recorded and never compared to `now`. There is **no maximum evidence age**.

8. **Audit D: three more freshness holes.** **Measured:** (a) `expiresAt` is compared as a **string**, so a
   malformed value such as `"2026-13-45T99:99:99Z"` silently never expires; (b) `classify()` never reads
   `registry.programs`, so a program upgrade cannot affect classification **even when `programDataHash` is
   present**; (c) `lastRefresh` and `supersededBy` are recorded in the schema and **never enforced**, so a
   recorded RPC failure or a superseded artifact still authorizes `verified-supported`.

9. **Phase 3.8's own P5 acceptance criterion 6 is not satisfied.** It required "the fixture file's bytes are
   pinned by digest, so a future refactor cannot quietly re-record it". **Measured: 0 tests assert the
   literal `c7ade67e…` hash.** `tests/integration/verify-result.test.ts:163-164` compares
   `computedHash` to `receipt.resultHash` — the receipt's own field — so re-recording the fixture and the
   test would pass together.

10. **Verdict: NOT READY FOR RATIFICATION.** Three of the four guarantees fail, and the two most serious
    (A and C) fail in ways that produce a `verified-supported` state or a `MATCH` receipt for data that is
    not supported. §6 gives the minimal contract amendments and §7 the revised acceptance tests.

---

## 1. Method, labels, and what was read

### 1.1 Evidence labels

| label | means |
|---|---|
| **measured** | reproduced this session by a read-only probe, a recomputation with the repo's own engine, or a direct read of committed source |
| **documented** | stated by an external source, cited, not reproduced here |
| **inferred** | a conclusion drawn from measured facts that does not uniquely determine it |
| **proposed** | a design choice; no implementation exists, so no behaviour of it can be measured |
| **unresolved** | the brief asks for it and this audit could not establish it |

A proposal is never labelled measured. Where a probe tested a *transcription* of Phase 3.8's contract rather
than shipped code, the finding is labelled measured **about the transcription**, and the document says so
explicitly at the point of use.

### 1.2 Source read in full for this task

`core/engine/simulate.ts`, `core/engine/il/select-model.ts`, `core/engine/clamp-params.ts`,
`core/engine/stability/stability-row.ts`, `core/engine/stability/stability-grid.ts`,
`core/engine/rolling/outcomes.ts`, `core/types/sim-params.ts`, `core/types/simulate-io.ts`,
`core/types/snapshot.ts`, `core/types/config.ts`, `core/hash/snapshot-payload.ts`, `core/hash/digest.ts`,
`application/build-receipt.ts`, `application/run-simulation.ts`, `application/verify-result.ts`,
`application/compare-venues.ts`, `application/compute-resolution-gap.ts`, `adapters/solana/rpc.ts`,
`adapters/coingecko/mappers/pool.ts`, `app/src/pages/result/useRunSimulation.ts`,
`app/src/pages/result/result-params.ts`, `app/src/pages/position/position-params.ts`,
`app/src/pages/stability/StabilityPage.tsx`, `app/src/pages/judge-lab/check-fee.ts`,
`app/src/pages/judge-lab/check-hash.ts`, `scripts/verify.mjs`, `scripts/lib/verify-report.mjs`,
`bin/ambang.mjs`, `config/config.json`, `package.json`, `tests/integration/verify-result.test.ts`,
`tests/unit/app/verify-command.test.ts`, `tests/fixtures/receipt-sample.json`, and all 9 committed
snapshots.

Phase 3.8's `docs/decision-package-phase3-8-architecture-closure.md` was read in full as the **subject** of
this audit, not as evidence for it.

### 1.3 Probes run this session, all outside the repository

Eight read-only probes under `D:\Hackathon Project\p39-*.mjs`. None writes inside the repo; every receipt
they create goes to the OS temp directory so `scripts/verify.mjs` can be run on it end to end.

| probe | what it measures |
|---|---|
| `p39-a-legacy.mjs` | whether a new issuance can omit authorization and still verify; the 4-layer count |
| `p39-a2-pins.mjs` | whether a pin-set of known-good hashes separates replay from new issuance |
| `p39-b-provenance.mjs` | invented mechanismId, wrong venue, contradictory family, tamper vs re-hash |
| `p39-b2-contract.mjs` | three candidate verifier contracts K1/K2/K3 against seven forgeries |
| `p39-c-evidence.mjs` | Phase 3.8 `classify()` transcribed, against 10 adversarial registries |
| `p39-c2-edges.mjs` | malformed-registry edge cases: crash vs refusal, misleading reasons |
| `p39-d-freshness.mjs` | `expiresAt: null`, malformed expiry, program upgrades, refresh failure, supersession |
| `p39-doc-audit.mjs` | structural self-audit of this document: section coverage, test-row and amended-mark counts against the prose, table column integrity, cited paths, line-citation range and content, label vocabulary, verdict uniqueness |

---

## 2. Audit A — legacy replay isolation

### 2.1 The question, and why "optional field" is not an answer

Phase 3.8 §3.4 defines the legacy branch by the **absence** of `params.authorization`:

> If `authorization` is **absent**, the engine behaves exactly as it does today.

The defect is in that sentence. A *historical* receipt has no authorization because the field did not exist
when it was issued. A *new* receipt has no authorization because the caller chose not to supply one. Absence
is the same value in both cases, and nothing in the tree distinguishes them.

### 2.2 Measured: every caller of `simulate()`

Twelve call sites were found. The brief named nine surfaces; the mapping is exact.

| # | surface | call site | authorization propagates? | can issue a receipt? |
|---|---|---|---|---|
| 1 | `runSimulation` | `application/run-simulation.ts:55` | **no gate** — passes `request.params` straight through | **yes** — `buildReceipt` at `:64` |
| 2 | `buildReceipt` | `application/build-receipt.ts:60` | takes `params` as given; no classification input | **yes** — it *is* the issuer |
| 3 | `verifyResult` | `application/verify-result.ts:65` | replays `receipt.params`; no gate (correct for replay) | no |
| 4 | `judge-lab` (check-fee) | `app/src/pages/judge-lab/check-fee.ts:108,111` | spreads `target.params`; builds from the catalogue, not the URL | no |
| 5 | `judge-lab` (check-hash) | `app/src/pages/judge-lab/check-hash.ts:79` | passes `target.params`; **builds a receipt** at `:88` | **yes** |
| 6 | `compare-venues` | `application/compare-venues.ts:155` | `{...request.reference.params, feeTier}` — spreads, so it would carry one | no |
| 7 | `compute-resolution-gap` | `application/compute-resolution-gap.ts:109` | `{...request.params, lookbackDays}` — spreads | no |
| 8 | Stability | `core/engine/stability/stability-row.ts:64` | `{...input.base, candles, params: {...base.params, widthPct, lookbackDays}}` — spreads | no |
| 9 | Rolling | `core/engine/rolling/outcomes.ts:100` | `{...base, candles, params: {...base.params, lookbackDays}}` — spreads | no |
| 10 | CLI | `scripts/verify.mjs:214` | replays `receipt.params`; no gate (correct for replay) | no |
| 11 | `bin/ambang.mjs` | delegates to `scripts/verify.mjs` | same as 10 | no |
| 12 | direct engine | `core/engine/simulate.ts:57` | no gate at all | n/a |

**Measured:** `core/engine/detect-interval.ts:6` also matches a naive `simulate(` grep, but it is a **comment**
discussing `simulate({ interval: "hour" })`; it is not a call site. It is listed here so a later grep does not
re-discover it as a thirteenth caller.

**The two receipt issuers are #1 and #5.** Both accept params with no authorization.

### 2.3 Measured: a new issuance is byte-identical to the historical fixture

```
=== 1. NEW issuance through runSimulation, params WITHOUT authorization ===
  has authorization field?   false
  receipt produced?         yes
  resultHash                sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
  model run                 clmm

=== 2. is that new receipt accepted by the verifier? ===
  scripts/verify.mjs exit   0
  verdict                   MATCH

=== 3. HISTORICAL legacy replay (the fixture, unchanged) ===
  isMatch                   true
  computedHash              sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
  findings                  0
```

The new receipt's hash is **the same 64 hex characters** as the fixture's. The tree has no way to say which
of the two it is looking at.

### 2.4 Measured: the pin-set idea does not work

The obvious minimal fix is a committed list of the hashes issued before the field existed; a receipt with no
authorization is accepted only if its hash is in that list. Measured against the repo:

```
pin set = [ "sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2" ]   (1 receipt)

=== 4. NEW issuance, no authorization, same params ===
  new resultHash sha256:c7ade67efc053596ac7…
  in pin set?    true
  findings       0 -> ACCEPTED
```

and the reason, measured directly:

```
  a new run with the FIXTURE'S OWN params produces
  resultHash = sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
  equal to the pinned fixture hash? true
```

`resultHash` covers `{engineVersion, snapshotHash, params, result}` (`application/build-receipt.ts:61-66`) and
**not** `resultId` or `createdAt`. Any re-run of the same pool+date+params therefore reproduces the pinned
hash. A pin set cannot separate "replay of the old receipt" from "new run, same question".

### 2.5 The three-way distinction the brief asks for

| state | how it is identified today | how it *must* be identified |
|---|---|---|
| **Historical legacy replay** | not identifiable — absence of authorization | the **replay API** accepts an optional authorization and never issues |
| **New simulation issuance** | not identifiable — absence of authorization | the **issuance API** requires an authorization at the type level |
| **Direct engine invocation** | not identifiable — no gate | the engine requires the family, or refuses |

**Inferred (from §2.3 and §2.4):** the discriminator cannot be a value inside the hashed payload, because
that payload is identical for the historical and the new case. It must be a property of the **call**. That
means the issuance path and the replay path must take **different types**, which a single optional field on
`SimParams` cannot express. §6.1 states the amendment.

### 2.6 Severity: Critical

The product's central claim is that a receipt proves what was computed and why. A receipt that can be issued
with no classification, whose bytes are indistinguishable from a legitimate one, and which the verifier calls
`MATCH`, defeats that claim at the issuance step. Phase 3.8 §8 proposed C-a (`buildReceipt` refuses) and C-b
(`runSimulation` refuses), which is the right shape — but as specified, the refusal is triggered by
"classification is not `verified-supported`", and a caller with no classification at all is not covered by
that predicate unless the *absence* of a classification is itself a refusal. It is not, in §4.4.

---

## 3. Audit B — authorization provenance

### 3.1 Measured: an invented mechanismId verifies MATCH

```
=== 1. an INVENTED mechanismId, verified with no registry ===
  params.authorization      {"mechanismId":"totally-made-up:mechanism-xyz","family":"clmm"}
  verifier isMatch          true
  verifier findings         0
  scripts/verify.mjs        exit 0 / MATCH
```

The authorization is inside `resultHash`, so it is **reproducible** and it is **tamper-evident** (§3.3). It is
not **provenanced**: the verifier has no registry, so it cannot know that `totally-made-up:mechanism-xyz`
does not exist.

### 3.2 Measured: a wrong-venue authorization on a DLMM pool verifies MATCH

```
=== 2. a mechanismId that does not exist anywhere, on a DLMM pool ===
  pool is a Meteora DLMM pool; authorization claims raydium:poolstate-clmm
  verifier isMatch          true
  scripts/verify.mjs        exit 0 / MATCH
```

### 3.3 Measured: tampering is detected, but re-hashing defeats detection

```
=== 5. tampering with the authorization after issuance ===
  original mechanismId      totally-made-up:mechanism-xyz
  tampered mechanismId      different:invented-mechanism
  verifier isMatch          false

=== 6. re-hash after tampering (the forge) ===
  forged mechanismId        different:invented-mechanism
  verifier isMatch          true  findings=0
```

This is the honest boundary. Reproducibility catches an **edit**; it does not catch a **forger**, because a
forger who recomputes the hash produces a self-consistent receipt. Only an external anchor could separate
them, and the on-chain memo has never been written (`scripts/stamp.mjs` not run).

### 3.4 Measured: internal contradictions are not checked

```
=== 3. authorization INCONSISTENT with params.model ===
  params.model              cp
  authorization.family      clmm
  model the engine ran      cp
  verifier isMatch          true  findings=0

=== 4. authorization INCONSISTENT with snapshot.pool.type ===
  authorization.family set to "cp" on a clmm snapshot
  verifier isMatch          true  findings=0
```

The verifier compares neither `family` against `params.model` nor `family` against `snapshot.pool.type`.
Phase 3.8 §8 C-g proposes exactly this finding; **measured: it does not exist.**

### 3.5 The four properties, separated

| property | question | held today | what would establish it |
|---|---|---|---|
| **Hash reproducibility** | do the bytes re-derive? | **yes** *(measured: fixture MATCH; invented authorization also MATCH)* | nothing more — this is satisfied |
| **Authorization consistency** | do `family`, `params.model`, `snapshot.pool.type` and the registry entry agree? | **no** *(measured: 3 contradictions all pass)* | a verifier finding (K3) |
| **Registry provenance** | does the named mechanism exist, and is it the one this pool resolves to? | **no** *(measured: invented id passes)* | the verifier reads the committed registry |
| **Authenticity** | did the producer say this, and has it changed since? | **no** — no memo has ever been written | the on-chain memo, or a signature |

### 3.6 The smallest safe contract: K3

Three candidate contracts were measured against seven forgeries:

| case | K1 (today) | K2 (digest only) | K3 (digest + entry) |
|---|---|---|---|
| honest receipt | PASS | PASS | PASS |
| invented mechanismId | **PASS** | **PASS** | **CATCH (2)** |
| invented family on real mechanism | **PASS** | **PASS** | **CATCH (1)** |
| wrong-venue mechanism for a DLMM pool | **PASS** | **PASS** | **CATCH (1)** |
| forged registry hash (all zeros) | PASS | **CATCH (1)** | **CATCH (1)** |
| stale registry hash (older registry) | PASS | **CATCH (1)** | **CATCH (1)** |
| no authorization at all | **PASS** | **PASS** | **CATCH (1)** |
| no registry hash at all | PASS | **CATCH (1)** | **CATCH (1)** |

**K3 catches all seven.** It is: (K2) re-derive the registry digest from the committed file and compare it to
the receipt's `classificationRegistryHash`; then (K3) compare
`registry.pools[network:pool].mechanismId` to `params.authorization.mechanismId`, and
`registry.mechanisms[id].family` to `params.authorization.family`.

**Measured: K3 costs zero hash.** `classificationRegistryHash` is stored **outside** `resultHash`
(Phase 3.8 §6.1), so adding K3 cannot invalidate the fixture. The cost is that the verifier must **read**
`data/registry/registry.json`. `scripts/verify.mjs:59-66` today reads only the receipt, the config and the
snapshot; the registry is a new read, not a new hash.

**What K3 still does not establish — stated in the same breath:**

1. **Not authenticity.** The registry is a committed file. Whoever can commit can change the registry,
   recompute `classificationRegistryHash`, and re-issue the receipt. K3 binds receipt → registry **content**,
   not receipt → **author**. *(inferred from the commit model, not measured.)*
2. **Not correctness.** K3 checks the receipt agrees with the registry; it does not check the registry agrees
   with the chain.
3. **Not evidence existence.** K3 never opens `data/evidence/`.

So K3 upgrades "reproducible" to "reproducible **and** consistent with the committed registry". That is a
real gain and a modest claim, and the UI copy must not overstate it.

### 3.7 Severity: High, and closable

The hole is real but the fix is cheap and does not move a hash. It is High rather than Critical because a
forged authorization still requires the ability to commit, and because K3 closes the realistic
misconfiguration cases (wrong venue, invented id, contradictory family) at zero hash cost.

---

## 4. Audit C — evidence enforcement

### 4.1 What was tested, and how

Phase 3.8 §4.4 gives `classify()` as eight numbered steps. That function was **transcribed literally** into
`p39-c-evidence.mjs` — no additions, no defensive coding — and run against ten adversarial registries. A
baseline coherent registry returns `verified-supported`, confirming the transcription reproduces the intended
happy path.

**Label:** the results below are **measured about the transcription**. No `classify()` exists in the repo
(measured: 0 matches for `mechanismId`/`modelAvailable`/`verified-supported` across `core/`, `adapters/`,
`application/`, `app/`, `scripts/`). If an implementation diverges from §4.4, it must be re-audited.

### 4.2 Measured: 8 of 10 adversarial cases return `verified-supported`

| case | adversarial condition | result |
|---|---|---|
| baseline | coherent entry | `verified-supported` (correct) |
| **C1** | evidence artifact belongs to **another pool** | **`verified-supported`** |
| **C2** | correct owner, **wrong account bytes** (space 9999 vs claimed 1544) | **`verified-supported`** |
| **C3** | correct **discriminator**, **wrong program** | **`verified-supported`** |
| **C4** | **two mechanisms** share one layout key | **`verified-supported`** |
| C5 | `entry.mechanismId` absent from `mechanisms` | `unresolved` (misleading reason) |
| C6 | capability record missing | `unresolved` (correct) |
| **C7** | capability `engineModel: "cp"` contradicts `family: "clmm"` | **`verified-supported`** |
| **C8** | `artifactPath` does not exist on disk | **`verified-supported`** |
| **C9** | `entry.network = "solana-devnet"`, looked up by `"solana"` | **`verified-supported`** |
| **C10** | `programDataHash: null` (upgrade undetectable) | **`verified-supported`** |

### 4.3 Measured: the eleven checks the brief names, against what `classify()` does

| check | performed? | why |
|---|---|---|
| network identity | **PARTIAL** | used as the lookup key only; `entry.network` is never compared to `registry.network` (C9) |
| pool address | **PARTIAL** | used as the lookup key only; `evidence.poolAddress` is never compared (C1) |
| program owner | **NO** | `observedProgramId` is never compared to `layoutKey` or to the artifact (C3) |
| account space | **NO** | `observedSpace` is never compared to the artifact (C2) |
| discriminator | **NO** | `observedDiscriminator` is never compared to the artifact |
| layout key | **NO** | `layoutKey` is never resolved in `registry.layouts` |
| raw evidence artifact integrity | **NO** | `artifactPath` is never opened or hashed (C8) |
| deterministic decode predicate | **NO** | `decodePredicateId` is never executed; no decoder exists (measured: 0 matches for `dataBase64`/`decodePredicate`/`getAccountInfo`) |
| exactly one resulting MechanismId | **NO** | `entry.mechanismId` is taken as given (C4) |
| mechanism/family consistency | **PARTIAL** | `family` is used in step 6, but `engineModel` is not checked (C7) |
| capability record consistency | **NO** | only presence is checked |

**0 of 11 are fully performed.** Phase 3.8 anticipated this by moving the checks into rules R1–R12, enforced
by a build-time validator. That validator is not part of the `classify()` contract, does not exist, and §4.4
does not reference it.

### 4.4 Measured: a malformed registry crashes instead of refusing

```
=== E1. mechanism absent, capability PRESENT ===
  mechanisms[id] deleted, capabilities[id] kept  -> THREW TypeError: Cannot read properties of undefined (reading 'family')

=== E2. mechanism absent, capability absent ===
  both deleted                                   -> unresolved (capability-record-absent)
     reason names "capability-record-absent" but the MECHANISM is what is missing.

=== E3. mechanism.family missing ===
  mechanism.family undefined                     -> unresolved (snapshot-type-conflict)
     the snapshot is fine; the MECHANISM record is malformed, but the reason blames the snapshot

=== E5. snapshot.pool.type is neither clmm/cp/unknown ===
  snapshot.type = "dlmm"                         -> verified-supported
     step 6 only compares when the type is clmm or cp, so any other value skips the conflict check
```

E1 is the only crash, and it is reachable from a single bad edit to a committed JSON file. A refusal is
required; a `TypeError` is not a refusal, because it surfaces as an unhandled failure rather than a
classification, and a caller that catches broadly could read it as "no answer" and continue.

### 4.5 Severity: Critical

`verified-supported` is the state that authorizes a receipt and un-gates the eight IL-derived fields
(Phase 3.6 §5.1). A contract that returns it for evidence belonging to another pool, or for an artifact that
does not exist, inverts the product's central guarantee. This is the most serious finding in the audit.

---

## 5. Audit D — freshness and program upgrades

### 5.1 Measured: `expiresAt: null` authorizes forever

```
=== D1. expiresAt: null, evidence observed in 2020 ===
  now = 2026-12-06, observedAt 2020-01-01              -> verified-supported
  now = 2031-01-01                                     -> verified-supported
  now = 2099-01-01                                     -> verified-supported
```

`observedAt` is recorded and **never compared to `now`**. There is no maximum evidence age anywhere in the
contract. `expiresAt` is the only freshness field, and `null` is a legal value meaning "never".

```
=== D7. is there any maximum evidence age? ===
  2027-01-01: verified-supported  |  2030-01-01: verified-supported
  2040-01-01: verified-supported  |  2100-01-01: verified-supported
```

### 5.2 Measured: expiry works when present, and fails silently when malformed

```
=== D2. expiresAt present, and in the past ===
  expiresAt 2026-01-01, now 2026-12-06                 -> unresolved (stale-evidence)     <- correct

=== D3. expiresAt comparison is a STRING compare ===
  expiresAt "2026-13-45T99:99:99Z"                     -> verified-supported             <- never expires
  expiresAt "2026-12-06" (bare date)                   -> unresolved (stale-evidence)
```

The comparison `entry.expiresAt <= now` is lexicographic on strings. A malformed timestamp sorts **after**
every real one and therefore never expires. A bare date sorts before its own day's timestamps and therefore
expires early — the safer direction, but still wrong.

### 5.3 Measured: a program upgrade cannot affect classification

```
=== D4. program upgrade: programDataHash null ===
  programDataHash null (upgrade undetectable)          -> verified-supported
```

`classify()` never reads `registry.programs`. A program upgrade is therefore invisible to classification
**even when `programDataHash` is present**, so making the field mandatory would not help on its own. The
optional field is a second problem on top of the first: with `programDataHash: null` there is nothing to
compare even if the code did read it.

### 5.4 Measured: refresh failure and supersession are recorded and never enforced

```
=== D5. refresh failure recorded, state unchanged ===
  lastRefresh.status = retryable-unreachable           -> verified-supported

=== D6. superseded evidence still authorizes ===
  evidence.supersededBy = ev-2                         -> verified-supported
```

Phase 3.8 §5.4 says a recorded refresh failure should render `unresolved` with reason
`evidence-refresh-failed`. `classify()` does not read `lastRefresh`. Likewise `supersedes`/`supersededBy`
exist in the schema and are never consulted.

### 5.5 Severity: Critical

A classification that never expires is a permanent claim about a mutable on-chain object. The two Meteora
pools already carry `type: "unknown"` because the DEX id is not a mechanism key; a registry that could pin
them `verified-supported` forever, on 2020 evidence, would launder an unverified claim into a permanent one.
This is the exact failure mode the brief asks about in Audit D.

---

## 6. Minimal contract amendments

Each amendment is stated as a change to the Phase 3.8 contract, with the measured finding it closes. None is
approved; all are **proposed**.

### 6.1 A1 — split the issuance and replay types (closes Audit A)

**Proposed.** Replace the single optional field with two distinct call shapes:

```
IssuanceAuthorization   (required by runSimulation and buildReceipt)
  readonly mechanismId: MechanismId
  readonly family: MechanismFamily
  readonly registryVersion: string
  readonly registryHash: string

ReplayAuthorization     (optional, only on verifyResult / simulate-as-replay)
  = IssuanceAuthorization | undefined
```

`runSimulation` and `buildReceipt` take `authorization: IssuanceAuthorization` — **non-optional**. The
verifier takes `receipt.params.authorization?: …` and never issues.

**Why a type split and not a pin set:** measured in §2.4, a pin set cannot separate replay from issuance
because the hashed payload is identical. The discriminator must be a property of the call.

**Cost:** new receipts carry the field, so their `resultHash` moves — already accepted by Phase 3.8 §10. The
fixture is unaffected because its params object is unchanged *(measured: `c7ade67e…` reproduced exactly)*.

### 6.2 A2 — `buildReceipt` refuses an absent authorization (closes Audit A)

**Proposed.** `buildReceipt` throws unless `params.authorization` is present **and** satisfies A3's
consistency rules. This is Phase 3.8's C-a, made unconditional rather than conditional on a classification
object that does not exist on the call path.

**Measured today:** `buildReceipt` has no classification input at all
(`application/build-receipt.ts:48-58`), so C-a as specified cannot be implemented without this change.

### 6.3 B1 — the verifier checks registry consistency (closes Audit B)

**Proposed.** Adopt K3 (§3.6): the verifier reads `data/registry/registry.json`, re-derives its digest,
compares it to `classificationRegistryHash`, and compares the entry's `mechanismId` and `family` to
`params.authorization`.

**Measured:** catches all seven forgeries, including the invented mechanism, the invented family, the
wrong venue and the forged digest. **Measured:** costs zero hash movement.

**Must be documented as consistency, never authenticity.** §3.6 lists the three things it does not establish.

### 6.4 B2 — the verifier reports internal contradictions (closes Audit B)

**Proposed.** Add a finding when `params.authorization.family` disagrees with `resolveEngineModel`'s
expectation for `params.model`, and when `family` disagrees with a non-`unknown` `snapshot.pool.type`. This is
Phase 3.8's C-g, and **measured: it does not exist** (§3.4).

### 6.5 C1 — `classify()` must verify the artifact, not the record (closes Audit C)

**Proposed.** `classify()` must, in this order, and each failure is its own reason:

1. `entry.network === registry.network` — else `network-mismatch`.
2. `evidence.poolAddress === entry.poolAddress` — else `evidence-pool-mismatch`.
3. Open `evidence.artifactPath`; hash the bytes; compare to a recorded digest — else `artifact-integrity`.
4. `artifact.accountInfo.owner === entry.observedProgramId` — else `program-mismatch`.
5. `artifact.accountInfo.space === entry.observedSpace` — else `space-mismatch`.
6. Run `layouts[entry.layoutKey].decodePredicateId` over the bytes; the decoded discriminator must equal
   `entry.observedDiscriminator` — else `discriminator-mismatch`.
7. Resolve the layout key in `registry.layouts`; `layout.programId === entry.observedProgramId` — else
   `layout-program-mismatch`.
8. Exactly one mechanism may match; more than one is `ambiguous-mechanism`.
9. `mechanisms[entry.mechanismId].family` must be consistent with `capabilities[...].engineModel` via
   `resolveEngineModel` — else `capability-contradicts-family`.

**Measured:** all nine are absent today. This amendment is what makes the `verified-*` states mean what the
names claim.

### 6.6 C2 — `classify()` must not crash on a malformed registry (closes Audit C)

**Proposed.** Every map access is guarded; an absent `mechanisms[id]` is `mechanism-record-absent`, not a
`TypeError`. The reason strings must name the record that is actually missing.

**Measured:** E1 throws; E2 and E3 refuse with a reason naming the wrong record.

### 6.7 D1 — freshness must be enforced from data, not from an optional field (closes Audit D)

**Proposed.** Four deterministic rules:

| rule | statement |
|---|---|
| **F1** | `maxEvidenceAgeDays` is a **required** registry field. `now - observedAt > maxEvidenceAgeDays` ⇒ `unresolved`, reason `stale-evidence`. This applies **regardless of `expiresAt`**. |
| **F2** | `expiresAt` may be `null` only if F1 governs. A `null` `expiresAt` is **not** "never expires"; it means "F1 decides". |
| **F3** | `expiresAt` must match `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$`; a malformed value is a **build-time failure**, never a silent pass. |
| **F4** | `programDataHash` is **required** (non-null) for any pool whose classification is `verified-*`. A change in the program's data hash suspends `verified-*` until re-verified. |

**Measured:** none of the four exists. F1 and F4 are the two that close the "silently permanent" failure.

### 6.8 D2 — refresh failure and supersession must be read (closes Audit D)

**Proposed.** `classify()` reads `entry.lastRefresh`; `status !== "ok"` ⇒ `unresolved`, reason
`evidence-refresh-failed`. It reads `evidence.supersededBy`; non-null ⇒ `unresolved`, reason
`superseded-evidence`.

**Measured:** both fields are in the schema and neither is consulted.

### 6.9 What is deliberately *not* proposed

- **No browser RPC.** Every amendment keeps the browser on static files. F1's `now` is the build clock at
  commit time plus a read-time comparison against a committed `maxEvidenceAgeDays`; no network call is added.
- **No re-recorded fixtures.** The fixture's params are unchanged, so its hash does not move.
- **No version bump.** Nothing here changes the arithmetic for the legacy shape.
- **No claim of authenticity.** §3.6 is explicit that K3 is consistency, and the UI copy must say so.

---

## 7. Revised acceptance tests

The 17 Phase 3.8 areas are retained. Four are **amended** (marked ✎: T11, T15, T16, T17) and seven are
**added** (T18–T24), because the audits found defects that no Phase 3.8 test would have caught. The counts are
derived from the table, not asserted: `p39-doc-audit.mjs` §S2 re-counts them on every run.

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| T1 | Schema coherence | eight `modelAvailable` × `formulaPath` × `testPath` combinations | validate each | only coherent combinations pass | a capability claiming availability with no formula |
| T2 | Capability totality | every capability | resolve `resolveEngineModel(family)` | `engineModel` equals it | a capability authorizing the naive curve |
| T3 | `verified-unsupported` needs a present record | record present-false vs record deleted | classify both | first `verified-unsupported`, second `unresolved` | "never looked" reported as "know it is unsupported" |
| T4 | Default-deny on absence | no registry entry | classify | `unresolved`, `registry-entry-absent` | promotion by absence of evidence |
| T5 | Default-deny on expiry | `expiresAt` in the past | classify | `unresolved`, `stale-evidence` | an expired entry authorizing a receipt |
| T6 | Binding wiring | `verified-supported` pool | run `runSimulation`, capture the input | `params.authorization.family` present; model matches | a binding declared and never executed |
| T7 | Adversarial disagreement | `params.model = "cp"` on a clmm pool | run `runSimulation` | refusal naming both values | **measured today:** M1 accepts and produces `2aa6806f…` |
| T8 | `unknown` snapshot type | SKHY/USDC with `family: "clmm"` | run `runSimulation` | `output.model.model === "clmm"` | `selectModel` forcing `cp` (`−51.74` vs `−806.69`) |
| T9 | `clampParams` carries every field | all fields set distinctly | pass through `clampParams` | key sets identical | the fixed-literal trap at `clamp-params.ts:38-51` |
| T10 | Authorization not UI-constructible | the result-page URL parser | parse `authorization=…` | never reaches `SimParams`; `FIELD_ORDER` has no such key | a hand-edited link choosing its model |
| T11 ✎ | Withheld IL-derived fields | `verified-unsupported` and `unresolved` | build the figure list | the eight fields absent or `withheld` | a ninth IL-derived field shipping ungated |
| T12 | Withheld indirect surfaces | same | render the screen | the five indirect surfaces withheld | a net figure via an unlisted panel |
| T13 | Band withheld unconditionally | SKHY at width 5% (CP `borderline` 43.13 vs CLMM `out` 39.66) | render a non-supported result | no band at any width | a `safe` band over an unsupported IL |
| T14 | Withheld ≠ missing ≠ zero | withheld vs genuinely unmeasurable | render both | two distinguishable states; neither `0` | a withheld value presented as a measurement |
| T15 ✎ | Receipt refusal (C-a) | **a call with no authorization at all**, and a `verified-unsupported` one | call `buildReceipt` | **both** throw; the first names the absent authorization | **measured today:** a new issuance with no authorization succeeds and verifies MATCH (§2.3) |
| T16 ✎ | Use-case refusal (C-b) | a non-supported classification **and a missing classification** | call `runSimulation` | refusal value with a reason, never `{output, receipt}` | the output reaching the card shaped like a normal result |
| T17 ✎ | Legacy reproduction + offline fence | the fixture **and** all 9 snapshots replayed with no authorization | `verifyResult` and `simulate` | fixture `isMatch: true`, `c7ade67e…`, 0 findings; 9 of 9 replay identical; no `@solana/*`, no `fetch` | a legacy receipt breaking on the binding change |
| **T18** | **Issuance/replay type split** | the two API surfaces | attempt a new issuance with no authorization; attempt a replay of the fixture | issuance is a **type error or refusal**; replay succeeds | **Audit A:** absence of the field indistinguishable between the two (§2.3) |
| **T19** | **Pin-set insufficiency, pinned as a test** | a re-run with the fixture's own params | recompute | the hash equals the fixture's, and the test asserts this **is not** treated as replay | a future author "fixing" Audit A with a pin set (§2.4) |
| **T20** | **Invented authorization is caught** | K3 verifier, seven forgery cases | verify each | all seven produce findings; the honest case produces none | **Audit B:** invented `mechanismId` verifies MATCH (§3.1) |
| **T21** | **Evidence artifact verification** | the ten Audit C registries | classify each | **each returns `unresolved` with its own reason**; only the coherent one is `verified-supported` | **Audit C:** 8 of 10 returned `verified-supported` (§4.2) |
| **T22** | **Malformed registry never crashes** | `mechanisms[id]` absent with `capabilities[id]` present | classify | a refusal naming `mechanism-record-absent`, **not** a `TypeError` | **Audit C:** E1 throws (§4.4) |
| **T23** | **Freshness is bounded** | evidence observed 2020, `expiresAt: null`; malformed `expiresAt`; `programDataHash: null`; `lastRefresh` failed; `supersededBy` set | classify at 2026 and 2099 | every case `unresolved` with its own reason; F1/F3/F4 enforced | **Audit D:** all five returned `verified-supported` (§5) |

**Plus one regression pin that Phase 3.8 asked for and does not have:**

| # | area | setup | action | expected | defect prevented |
|---|---|---|---|---|---|
| **T24** | **The fixture's bytes are pinned by literal digest** | `tests/fixtures/receipt-sample.json` | hash the file bytes | equals a **literal** `sha256:…` written in the test | **measured:** 0 tests assert `c7ade67e…`; `verify-result.test.ts:163-164` compares the computed hash to the receipt's own field, so re-recording passes together (Phase 3.8 §7.5 criterion 6, unsatisfied) |

---

## 8. What this audit did not establish

Stated so the gaps are not filled by assumption.

| question | status |
|---|---|
| whether any real pool can reach `verified-supported` | **unresolved here.** Under Standard S, all six pools are `unresolved` (Phase 3.6), unchanged. This audit tested the *contract*, not the data. |
| whether the DLMM model is economically correct | **unresolved.** No DLMM model exists. |
| whether a decoder for any of the seven program layouts is correct | **unresolved.** No decoder exists (measured: 0 matches for `dataBase64`/`decodePredicate`/`getAccountInfo` in `core/`, `adapters/`, `application/`). §6.5 step 6 depends on one. |
| whether the registry digest in K2/K3 would be stable across a reformat | **unresolved.** `core/hash/canonicalize.ts` exists and would be reused, but K2 was measured with a probe-local `canon` stand-in, not the repo's canonicalizer. A real implementation must use `canonicalize` and re-measure. |
| whether an on-chain memo would establish authenticity | **unresolved.** `scripts/stamp.mjs` has never been run; no signature exists to verify. |
| economic validity of any figure | **not addressed.** A passing test battery proves the arithmetic is reproducible, never that it is economically right. |

---

## 9. Severity summary

| audit | guarantee | verdict | severity | closable without moving a hash? |
|---|---|---|---|---|
| **A** | no bypass via the legacy path | **FAILS** | **Critical** | **yes** — a type split plus a `buildReceipt` refusal; the fixture's params are unchanged |
| **B** | invented authorization distinguishable | **FAILS** | **High** | **yes** — K3 reads the committed registry; zero hash cost |
| **C** | `verified-*` requires artifact verification | **FAILS** | **Critical** | **yes** — it is new code in `classify()`; no existing hash is touched |
| **D** | freshness cannot become permanent | **FAILS** | **Critical** | **yes** — new required fields in a registry that does not exist yet |

No amendment in §6 moves `snapshotHash`, moves the stored fixture's `resultHash`, bumps `config.version`, or
requires a fixture re-record.

---

## 10. Verdict

> ## **NOT READY FOR RATIFICATION**

Three of the four guarantees the brief names **fail**, and they fail in the way that matters: they produce a
`MATCH` receipt or a `verified-supported` classification for data that is not supported.

- **Audit A fails** — a new simulation with no authorization produces a receipt byte-identical to the
  historical fixture, and the verifier calls it `MATCH` *(measured, §2.3)*. A pin set does not fix it
  *(measured, §2.4)*. The fix is a type split, not an optional field.
- **Audit B fails** — an invented `mechanismId` verifies `MATCH` with 0 findings *(measured, §3.1)*. It is
  closable at zero hash cost by K3 *(measured, §3.6)*, and K3 must be described as consistency, never
  authenticity.
- **Audit C fails, most seriously** — Phase 3.8's `classify()` performs 0 of the 11 checks the brief names,
  and 8 of 10 adversarial registries returned `verified-supported` *(measured, §4.2)*. It also crashes on a
  malformed registry instead of refusing *(measured, §4.4)*.
- **Audit D fails** — `expiresAt: null` authorizes forever; there is no maximum evidence age; a program
  upgrade cannot affect classification because `registry.programs` is never read; refresh failure and
  supersession are recorded and never enforced *(measured, §5)*.

**Why this is not a rejection of Phase 3.8.** Phase 3.8's P1 contract (authorization inside `params`) is
**correct and measured** — it is reproducible without the registry and tamper-evident. Its P2 schema is
**correct as a data model**. What Phase 3.8 did not do is show that the *enforcement* it relies on exists:
`classify()` was specified as control flow, and the eleven substantive checks were deferred to rules R1–R12
that no code enforces. This audit measures that gap. Phase 3.8's own verdict said "READY FOR IMPLEMENTATION
DESIGN, with three execution preconditions"; this audit finds that two of those preconditions are not
execution conditions but **design gaps**.

**What ratification requires.** Ratifying Phase 3.8 requires accepting §6.1–§6.8 and T18–T24 as part of the
contract, not as follow-up work. The amendments are small, they cost no hash movement, and each closes a
measured defect. Without them, an implementation built exactly to Phase 3.8 §4.4 would ship a classifier that
says `verified-supported` for evidence it never opened.

**What this verdict is not.** It is not approval of anything. It is not a claim that the engineering is
broken — the battery is green (§11.2). It is not a claim that Phase 3.8 must be discarded. It is the
statement that four specific guarantees were asked for, two hold and two do not, and the two that do not are
the two that gate a receipt.

---

## 11. Verification

### 11.1 What this task did

| check | result |
|---|---|
| files created inside the repo | **exactly one:** `docs/decision-package-phase3-9-authorization-integrity-audit.md` |
| files modified inside the repo | **none** |
| files created outside the repo | eight probes under `D:\Hackathon Project\p39-*.mjs`; all receipts written to the OS temp directory |
| `HEAD` | `78600d8967594238add50a3a92d3796c5d6064ac` — **unchanged** |
| commit created | **no** |
| source / config / snapshot / fixture / receipt / baseline / formula changed | **no** |
| `config.version` | still `1.0.0` |
| `resultHash` / `snapshotHash` / `engineVersion` changed | **no** |
| Phase 3.3–3.8 documents | **unmodified** |
| `gate-facts.ts`, G2, G3 | not touched |
| A24a | not reopened |
| `scripts/stamp.mjs` | not run |
| `data/registry/`, `data/evidence/` | **still absent** *(measured: `Test-Path` false for both)* |
| classification / registry / authorization / DLMM implemented | **no** *(measured: 0 matches for every classification identifier across `core/`, `adapters/`, `application/`, `app/`, `scripts/`)* |

### 11.2 Engineering battery — run this session

| check | result |
|---|---|
| `vitest run` | **3,089 tests / 211 files — pass** (151.39 s) |
| `tsc --noEmit` | **exit 0** |
| `eslint .` | **exit 0** |
| `check:arch` | **219 / 521 / 121 source (104 tested, 17 exempt) — pass** |
| `check:guards` | **13 guards held, 5 controls clean** |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH, EXIT=0**; `snapshotHash` `sha256:cf751e6a…e88fc`, `resultHash` `sha256:c7ade67e…bbd5b2` |

**This battery does not validate this document.** vitest, `tsc`, eslint, `check:arch` and `check:guards` read
source, not Markdown. The battery confirms the repository is still green after a read-only audit; it says
nothing about whether the audit's findings are correct. Those rest on the eight probes and on the source
citations, and a reader who doubts a finding should re-run the probe named beside it.

**Nor does a green battery say anything about economic validity.** It proves the arithmetic is reproducible
and the fences are intact. It does not prove any IL figure is right for any pool, and this document makes no
such claim.

### 11.3 Probe results, summarised

| probe | key measurements |
|---|---|
| `p39-a-legacy.mjs` | new issuance with no authorization ⇒ `c7ade67e…`, verifier `MATCH` exit 0; historical replay `isMatch: true`; 0 of 4 layers can tell them apart |
| `p39-a2-pins.mjs` | 1 receipt in the repo; a new run with the fixture's own params reproduces the pinned hash; pin sets cannot separate replay from issuance |
| `p39-b-provenance.mjs` | invented `mechanismId` ⇒ `MATCH` 0 findings; wrong venue on a DLMM pool ⇒ `MATCH`; `family` vs `params.model` contradiction ⇒ `MATCH`; tamper ⇒ mismatch; re-hash ⇒ `MATCH` |
| `p39-b2-contract.mjs` | K1 catches 0 of 7; K2 catches 4; **K3 catches 7 of 7**; K3 costs zero hash |
| `p39-c-evidence.mjs` | baseline `verified-supported`; **8 of 10 adversarial registries return `verified-supported`**; 0 of 11 named checks fully performed |
| `p39-c2-edges.mjs` | E1 `TypeError`; E2/E3 refuse with misleading reasons; E5 conflict check skipped for an unexpected type |
| `p39-d-freshness.mjs` | `expiresAt: null` ⇒ `verified-supported` at 2026/2031/2099; malformed `expiresAt` never expires; programs unread; refresh failure and supersession unenforced |
| `p39-doc-audit.mjs` | this document: 14 required sections present; 24 test rows (17 retained, 7 added, 4 marked amended); 19 tables with consistent column counts; 37 cited paths exist; 16 line refs in range and 20 sampled line citations hold the claimed construct; all five evidence labels used; one consistently-negated verdict |

### 11.4 Self-corrections made before delivery

| # | defect | how it was caught | correction |
|---|---|---|---|
| **S1** | the Audit A probe omitted `VerifyDeps.engineVersion`, so the historical fixture reported `isMatch: false` with 1 finding | the result contradicted a known-good measurement, so the probe was read rather than the tree blamed | `engineVersion` supplied; the fixture then reported `isMatch: true`, 0 findings, and the audit's claim stands |
| **S2** | the Audit C edge-case probe had hardcoded annotations claiming E3 and E4 "crash" and "return verified-supported" | the printed results said `unresolved (snapshot-type-conflict)` for both, contradicting the annotations | the annotations were replaced with the measured behaviour, and the real distinction (refusal for a misleading reason) was written instead |
| **S3** | the probe list first said "six probes" while eight existed | the directory was counted | §1.3 lists all eight |
| **S4** | an early draft was going to report a pin-set as a viable fix for Audit A | `p39-a2-pins.mjs` §5 measured that a re-run reproduces the pinned hash | §2.4 reports the pin set as measured-insufficient and §6.1 proposes a type split instead |
| **S5** | §7 said "Nine are amended … and six are added (T18–T23)" while the table marks **four** amended and contains **seven** added rows (T18–T24) | `p39-doc-audit.mjs` §S2 counted the rows and the marks from the file and compared them to the prose | the sentence now states 4 amended (naming T11, T15, T16, T17) and 7 added (T18–T24); the count is derived, not asserted |
| **S6** | §1.3 listed an eighth probe, `p39-doc-audit.mjs`, that did not exist on disk — the document cited a measurement nobody had run | the probe directory was listed before trusting the table | the probe was written and run; it then found S5 and S7 itself |
| **S7** | `check-hash.ts:86` was cited as the line that builds a receipt | `p39-doc-audit.mjs` §S5b reads the cited line and tests it against the claim | corrected to `:88`; §S5b now checks 20 sampled citations against the construct they claim |

S1, S2 and S7 are probe defects that would have put a wrong number or a wrong line in the document; each was
caught by reading the output back against a known-good value. S4 is substantive: it removed a proposed fix
that does not work. S5 and S6 are the same failure at the document level — a count and a citation asserted
instead of derived — which is why §S2 and §S5b now derive both from the file on every run.

---

## Appendix A — evidence ledger

| claim | label |
|---|---|
| a new issuance with no authorization produces `c7ade67e…` and verifies MATCH | **measured** (`p39-a-legacy.mjs`) |
| 0 of 4 layers distinguish new issuance from legacy replay | **measured** (source read + probe) |
| a re-run with the fixture's own params reproduces the pinned hash | **measured** (`p39-a2-pins.mjs`) |
| an invented `mechanismId` verifies MATCH with 0 findings | **measured** (`p39-b-provenance.mjs`) |
| a wrong-venue authorization on a DLMM pool verifies MATCH | **measured** (`p39-b-provenance.mjs`) |
| `family` vs `params.model` and vs `snapshot.pool.type` are unchecked | **measured** (`p39-b-provenance.mjs`) |
| K3 catches 7 of 7 forgeries at zero hash cost | **measured** (`p39-b2-contract.mjs`) |
| 8 of 10 adversarial registries return `verified-supported` under Phase 3.8 `classify()` | **measured about the transcription** (`p39-c-evidence.mjs`) |
| 0 of 11 named evidence checks are fully performed by `classify()` | **measured about the transcription** |
| a malformed registry throws `TypeError` instead of refusing | **measured** (`p39-c2-edges.mjs`) |
| `expiresAt: null` authorizes indefinitely | **measured** (`p39-d-freshness.mjs`) |
| malformed `expiresAt` never expires (string compare) | **measured** (`p39-d-freshness.mjs`) |
| `registry.programs` is never read by `classify()` | **measured** (`p39-d-freshness.mjs`) |
| `lastRefresh` and `supersededBy` are unenforced | **measured** (`p39-d-freshness.mjs`) |
| 0 tests assert the literal `c7ade67e…` hash | **measured** (repo grep) |
| no decoder for any layout exists | **measured** (0 matches for `dataBase64`/`decodePredicate`/`getAccountInfo`) |
| no classification code exists anywhere | **measured** (0 matches across five source roots) |
| K3 does not establish authenticity | **inferred** from the commit model |
| a type split is the right fix for Audit A | **proposed** — measured to be *necessary* (pin sets fail), not measured to be sufficient |
| F1–F4 are the right freshness rules | **proposed** |
| the §6 amendments cost no hash movement | **inferred** from Phase 3.8's measured hash coverage, not re-measured after implementation (there is no implementation) |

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

# the eight probes (outside the repo; write nothing inside it)
cd "D:\Hackathon Project"
node --import ./ambang/scripts/lib/ts-resolve.mjs p39-a-legacy.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p39-a2-pins.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p39-b-provenance.mjs
node p39-b2-contract.mjs
node p39-c-evidence.mjs
node p39-c2-edges.mjs
node p39-d-freshness.mjs
node p39-doc-audit.mjs
```

**Nothing in this document is approved. The verdict is NOT READY FOR RATIFICATION. Every amendment in §6 is
proposed, every finding in §2–§5 is measured, and no implementation may begin from this document alone.**
