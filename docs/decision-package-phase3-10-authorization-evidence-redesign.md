# Decision package — Phase 3.10: authorization and evidence contract redesign

**Status:** READ-ONLY ARCHITECTURE REDESIGN. Nothing in this document is implemented and nothing is
approved. This task adds exactly **one file** — this document. No application source, configuration,
snapshot, fixture, receipt, baseline, formula, `engineVersion` or `config.version` was changed. No commit
was created. `scripts/stamp.mjs` was not run. Nothing was deployed and no video was produced. A24a is not
reopened, and `gate-facts.ts` / G2 / G3 are not touched.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`. **`config.version`:** `1.0.0`.

**What this document is.** Phase 3.9 audited Phase 3.8 and returned **NOT READY FOR RATIFICATION**, with
three of four guarantees failing. This document designs the replacement contract for all four. It is a
**proposal**: it contains no implementation, and every mechanism it proposes is labelled `proposed`. Where
it reports behaviour of the current tree, that behaviour was measured this session and is labelled
`measured`, with the probe that produced it.

**The single most important measurement in this phase.** Phase 3.8 proposed placing the authorization
inside `SimParams`. **Measured: `clampParams` returns a fixed eight-field object literal
(`core/engine/clamp-params.ts:38-51`), so an `authorization` field placed on `SimParams` is silently
dropped before the engine ever sees it.** A design built exactly to Phase 3.8 §3.4 would therefore have
had an authorization field that the engine could not enforce. This document places the authorization
somewhere that survives the clamp, and §4.2 states the trap explicitly so it is not re-introduced.

---

## 0. Executive verdict

> ## **READY FOR INDEPENDENT REVIEW**

**Not** ready for implementation, and not approved. This is a design proposal that closes every Critical
and High finding from Phase 3.9, and that is now specific enough for an independent reviewer to falsify.

### 0.1 Phase 3.9 findings, and their resolution

| Phase 3.9 finding | severity | resolution in this document | status of the resolution |
|---|---|---|---|
| **A** — a new issuance with no authorization produces a receipt byte-identical to the fixture (`c7ade67e…`), and the verifier says `MATCH` | Critical | Three-way lifecycle split (§3), a non-optional authorization on the issuance type (§3.3), and a full-receipt legacy pin set for replay (§6) | `proposed`; the hole is re-measured in §2.1 and the mechanism is shown to close it in §2.2 |
| **A** — a `resultHash` pin set cannot separate replay from issuance | Critical | Replaced with a **full-receipt pin** (`sha256` over the receipt minus `resultHash`), which covers `resultId` and `createdAt` | `measured`: the full pin differs where the `resultHash` pin did not (§2.2) |
| **B** — an invented `mechanismId` verifies `MATCH` with 0 findings | High | Registry digest + entry comparison (K3) becomes part of the verifier contract (§3.5), with an explicit statement of what it does *not* prove (§7.2) | `proposed`; K3's coverage was `measured` in Phase 3.9 and is restated in §7.2 |
| **B** — `family` vs `params.model` and vs `snapshot.pool.type` unchecked | High | Two internal-consistency findings, plus an engine-level family/model binding (§5) | `proposed` |
| **C** — `classify()` performs 0 of 11 named checks; 8 of 10 adversarial registries return `verified-supported` | Critical | A 28-rule evidence contract (§4.4) with a distinct rule id per failure, validated against every Phase 3.9 case (§4.6) | `proposed`; the reference implementation refuses **30 of 30** cases (§4.6) |
| **C** — a malformed registry throws `TypeError` instead of refusing | Critical | R0 structural validation plus guarded map access; refusals are values, never exceptions (§4.5) | `proposed`; `measured` that no case throws (§4.6) |
| **D** — `expiresAt: null` authorizes forever; no maximum age | Critical | Mandatory `maxEvidenceAgeDays` **per evidence kind**; `null` expiry means "age governs", not "never expires" (§5.2) | `proposed`; validated as cases D1/D1b/D7 (§5.6) |
| **D** — malformed `expiresAt` never expires (string compare) | Critical | Strict ISO8601 parser that rejects rather than normalises; malformed is a build-time failure and a runtime refusal (§5.3) | `measured`: the strict parser rejects 6 of 8 malformed forms that `Date.parse` accepts (§5.3) |
| **D** — `registry.programs` never read, so an upgrade is invisible | Critical | F4: no `verified-*` state without a non-null `programDataHash` (§5.4) | `proposed`; this rule caught a gap in the author's own first draft (§4.7, S2) |
| **D** — `lastRefresh` / `supersededBy` unenforced | Critical | Both are read; three negative states are kept distinct (§5.5) | `proposed` |

### 0.2 What this document does not claim

- It does **not** claim that any pool can reach `verified-supported`. **Measured: `data/registry/` and
  `data/evidence/` do not exist** (§8.3), so under this contract all six pools are `unresolved`.
- It does **not** claim authenticity. §7.2 separates four links in the chain and states which one is
  cryptographic; three of the four are not.
- It does **not** claim economic validity. A green test battery proves the arithmetic is reproducible, never
  that it is right (§11.4).
- It does **not** claim the A5 defect is fixed. §5.5 shows the contract would **refuse** the two Meteora
  pools rather than silently run a naive curve; refusing is not modelling.

---

## 1. Method, labels, and reconciliation with prior phases

### 1.1 Evidence labels

| label | means |
|---|---|
| **measured** | reproduced this session by a read-only probe, or read directly from committed source |
| **documented** | stated by an external source, cited, not reproduced here |
| **inferred** | a conclusion drawn from measured facts that does not uniquely determine it |
| **proposed** | a design choice; no implementation exists, so no behaviour of it can be measured |
| **unresolved** | the brief asks for it and this phase could not establish it |

A proposal is never labelled measured. Where a probe tested a **reference implementation** of the proposed
contract rather than shipped code, the finding is labelled measured **about the reference implementation**,
and the document says so at the point of use.

### 1.2 Probes run this session, all outside the repository

Eight read-only probes under `D:\Hackathon Project\p310-*.mjs`. None writes inside the repo; receipts they
create go to the OS temp directory.

| probe | what it measures |
|---|---|
| `p310-1-placement.mjs` | where the authorization can live: `clampParams` drops it from `SimParams`; each placement's hash cost |
| `p310-2-layoutkey.mjs` | re-derives Anchor discriminators from first principles; proves the discriminator alone is ambiguous |
| `p310-3-freshness.mjs` | string-expiry failure modes, strict parsing, the clock-determinism problem, three negative states |
| `p310-4-pinset.mjs` | whether a **full-receipt** pin closes what a `resultHash` pin could not |
| `p310-5-classify.mjs` | a reference implementation of §4.4 against all 30 Phase 3.9 cases |
| `p310-6-binding.mjs` | why a UI-only gate cannot bind mechanism to model; the A5 path measured end to end |
| `p310-7-boundary.mjs` | what the snapshots do and do not contain; the three availability kinds measured separately |
| `p310-8-authenticity.mjs` | the four links in the chain, and four attacker scenarios against each |

### 1.3 Reconciliation with Phase 3.8 and Phase 3.9

Both documents were read in full as the **subject** of this design, not as evidence for it. Three of their
claims did not survive re-measurement, and this document does not repeat them:

| claim | source | what re-measurement found |
|---|---|---|
| "place `authorization` inside `SimParams`" | Phase 3.8 §3.4 | **Measured: silently dropped by `clampParams`** (`core/engine/clamp-params.ts:38-51`). §4.2 relocates it. |
| "pin sets cannot close Audit A" | Phase 3.9 §2.4 | True **only for `resultHash` pins**. **Measured:** a full-receipt pin differs, because it covers `resultId` and `createdAt` (§2.2). Both mechanisms are needed, for different questions. |
| "`classify()` needs nine steps" | Phase 3.9 §6.5 | The nine steps cover bytes but not freshness, supersession, ambiguity, or registry structure. §4.4 specifies **28 rules**, and §4.7 records that rule F4 was missing from the author's own first draft. |

**Inferred:** Phase 3.9's own recommendation (a type split) is correct, but its stated reason (that pin sets
are impossible) is too strong. The type split is required because a verifier rule cannot stop the
application from minting a receipt — not because no pin can distinguish the two.

---

## 2. Audit A — the issuance boundary, resolved

### 2.1 The defect, re-measured

A new issuance with no authorization still produces the fixture's exact hash, and the verifier accepts it.
**Measured** (`p310-4-pinset.mjs` §3-§4):

```
new resultHash  sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
resultHash unchanged vs fixture? true
scripts/verify.mjs exit 0 / MATCH
```

The verifier recomputes `resultHash` and compares. **It never asks whether the receipt was allowed to be
issued.** That is the defect, and it is a missing question, not a wrong answer.

### 2.2 Why a full-receipt pin works where a `resultHash` pin did not

**Measured** (`p310-4-pinset.mjs` §3):

| quantity | value for a fresh issuance | differs from the fixture? |
|---|---|---|
| `resultHash` (covers `engineVersion`, `snapshotHash`, `params`, `result`) | `sha256:c7ade67e…bbd5b2` | **no** |
| **full-receipt pin** (`sha256` over the receipt minus `resultHash`, so it covers `resultId` and `createdAt`) | `sha256:a4e37686…d6811d` | **yes** |
| the fixture's own full-receipt pin | `sha256:2ab9f65e…5983074` | — |

The reason is exact and mechanical: `application/build-receipt.ts:61-66` hashes
`{engineVersion, snapshotHash, params, result}` and deliberately excludes `resultId` and `createdAt`. The
full-receipt pin covers the whole receipt, so it covers the two fields that differ between a replay and a
new issuance.

**Measured limit, stated plainly:** if a caller re-runs with the fixture's own `resultId` *and*
`createdAt`, the bytes are identical by construction and no pin can separate them (§2.1 of
`p310-4-pinset.mjs`). A pin set is therefore a **replay fence, not an issuance gate**. It answers "was this
exact receipt published before the field existed?" — it cannot answer "was this receipt minted by a path
that required an authorization?".

**This is why §3 needs both a pin set and a type split, and why they are not alternatives.**

### 2.3 The three lifecycle concepts, separated

The brief requires three concepts that must not share an authorization pathway. They are separated by
**which module owns the decision**, not by a flag:

| # | concept | entry point | authorization | may issue a receipt? | may reach the network? |
|---|---|---|---|---|---|
| **L1** | **Historical receipt verification** | `verifyResult` (`application/verify-result.ts:42`), `scripts/verify.mjs` | **optional**; if absent, the full-receipt pin must match a committed pin | **no** — it has no issuer | no (offline), except the optional chain check |
| **L2** | **Current pool classification** | `classify()` (proposed, §4.4) | **not applicable** — classification *produces* the authorization | **no** | no |
| **L3** | **New simulation and receipt issuance** | `runSimulation` (`application/run-simulation.ts:46`), `buildReceipt` (`application/build-receipt.ts:60`) | **required, non-optional** | **yes** — it is the only issuer | no (reads committed snapshots) |

**The enforcement boundary** is the **type signature**, and it is enforced in two places:

1. **`buildReceipt` refuses an absent authorization.** `proposed` amendment A2. Measured today:
   `BuildReceiptInput` (`application/build-receipt.ts:48-58`) has no classification input at all, so this
   cannot be implemented without changing the type.
2. **`runSimulation` refuses before simulating.** `proposed` amendment A3, checked *before* the engine runs,
   so a refused run never produces an output that could be mistaken for a result.

**Why a UI gate is insufficient here:** **measured** (Phase 3.9 §2.2) there are **12 `simulate()` call
sites** and **two** can issue receipts — `run-simulation.ts:55` and `check-hash.ts:79`. A gate in the result
page covers one screen; the other issuer is in `judge-lab`. The gate must be in the two functions that
mint receipts, and it must be a type error to call them without one.

### 2.4 Legacy compatibility policy

Stated as four rules, so "legacy" is a defined term rather than a vague promise:

| rule | statement |
|---|---|
| **A-1** | A receipt whose payload carries **no** `authorization` key is a **legacy receipt**. It verifies under the legacy payload shape. |
| **A-2** | A legacy receipt is accepted only if its **full-receipt pin** appears in the committed legacy pin set (`data/receipts/legacy-pins.json`, proposed). Otherwise the verifier reports `legacy-receipt-unpinned` and does **not** report `MATCH`. |
| **A-3** | The legacy pin set is **append-only and frozen**. Adding an entry requires a reviewed commit and is itself a Phase-3.10 amendment. |
| **A-4** | A legacy receipt is **never** re-interpreted as a currently authorized simulation. Its verification output must say `legacy` explicitly, and the UI must not render it as a fresh result. |

**Measured:** the committed pin set would contain exactly **one** entry today
(`tests/fixtures/receipt-sample.json`, full-receipt pin `sha256:2ab9f65e…5983074`), because it is the only
receipt in the repository (`p310-4-pinset.mjs` §1).

### 2.5 What enforces Audit A, and what test would fail if it broke

| guarantee | enforced by | enforced where | evidence | test that fails if broken |
|---|---|---|---|---|
| A new issuance cannot omit authorization | non-optional field on `IssuanceAuthorization` | `buildReceipt` + `runSimulation` signatures | `tsc` rejects the call | **T-A1**: a call with no authorization must not compile; a runtime call must throw |
| A legacy replay is still possible | optional field on `ReplayAuthorization` | `verifyResult` signature | the fixture verifies | **T-A2**: the fixture verifies `isMatch: true`, 0 findings, `c7ade67e…` |
| Replay is not confused with issuance | full-receipt pin set | verifier | `p310-4-pinset.mjs` §3 | **T-A3**: a fresh issuance's full pin must not be in the pin set |
| A re-hash cannot launder a legacy receipt | `resultId` compared in the chain check | `scripts/lib/verify-report.mjs` `compareChain` | already implemented | **T-A4**: a receipt with a published `resultId` and a different result must fail |

---

## 3. Proposed authorization lifecycle

### 3.1 Three types, not one optional field

**Proposed.** The authorization is a **sibling of `params` inside the hashed payload**, not a member of
`SimParams`. Three distinct types:

```
Authorization (what the registry grants, and what the receipt records)
  readonly mechanismId:    string      // "raydium:poolstate-clmm"
  readonly family:         "clmm" | "cp" | "dlmm" | "unknown"
  readonly registryVersion: string
  readonly registryHash:   string      // sha256:… over the canonical registry
  readonly classifiedAsOf: string      // strict ISO8601; the instant classification was computed

IssuanceAuthorization = Authorization            // required by runSimulation + buildReceipt
ReplayAuthorization   = Authorization | absent   // optional, only on verifyResult
```

### 3.2 Why not inside `SimParams` — the measured trap

**Measured** (`p310-1-placement.mjs` §1):

```
keys in    size,widthPct,lookbackDays,model,includeCosts,gasUsd,swappedFraction,feeTier,authorization
keys out   size,widthPct,lookbackDays,model,includeCosts,gasUsd,swappedFraction,feeTier
authorization survived?  false
=> DROPPED (silently)
```

`clampParams` (`core/engine/clamp-params.ts:38-51`) returns a fixed object literal. Any field added to
`SimParams` but not added there is **silently discarded before the engine runs**. Two independent
consequences:

1. The engine could never enforce the authorization, because it never receives it.
2. The field would still be hashed (it is in `params` at `buildReceipt` time), so the receipt would claim an
   authorization the engine did not use. **That is worse than no field at all.**

`SimParams` also documents itself as "everything here is a choice, not a measurement"
(`core/types/sim-params.ts`), and an authorization is neither — it is a provenance claim. Placing it there
violates the type's own stated contract.

**Proposed:** `authorization` is a sibling key of `params` in the hashed payload. **Measured**
(`p310-1-placement.mjs` §2) it moves the hash (`a9094d7d…` vs `c7ade67e…`), so it is committed; and it is
not reachable from the URL parser, because `readValues` iterates `FIELD_ORDER`, which has four keys
(`app/src/pages/configurator/useSimulationParams.ts`) and `resultQuery` writes seven
(`app/src/pages/result/result-params.ts`).

### 3.3 The payload version discriminator must be inside the hash

**Measured** (`p310-1-placement.mjs` §3): the legacy payload keys are
`{engineVersion, snapshotHash, params, result}` and the v2 keys add `authorization`. **Inferred:** the
discriminator must be **inside** the hashed payload. If it were a top-level receipt field outside the hash,
a forger could delete it, present the receipt as legacy, and have it verified under the weaker shape.

**Proposed.** The v2 payload carries an explicit `schema: "receipt/v2"` key inside the hash. A receipt whose
payload lacks `schema` is legacy by construction (A-1).

### 3.4 Where the authorization comes from, and who may mint it

**Proposed.** Only `classify()` produces an `Authorization`. No other module constructs one. The
construction path is:

```
data/registry/registry.json  ──read──▶  classify(pool, asOf)  ──▶  Authorization | Unresolved
                                             │
                                             ├─ verified-supported  ──▶ Authorization{family, mechanismId}
                                             ├─ verified-unsupported ──▶ Authorization (family known, model absent)
                                             └─ unresolved          ──▶ no Authorization
```

`proposed` amendment A4: `Authorization` is not exported from `core/types/`; it is returned by `classify()`
and accepted by the issuance functions. A caller can still fabricate one in JavaScript — §7.2 explains what
that does and does not achieve.

### 3.5 What the verifier establishes, in four separated claims

| claim | mechanism | held today? | held under this proposal? |
|---|---|---|---|
| **Reproducibility** — the bytes re-derive | `resultHash` recomputation | **yes** (measured: fixture `MATCH`) | yes |
| **Consistency** — `family`, `params.model`, `snapshot.pool.type` and the registry entry agree | K3 comparison + two internal-consistency findings | **no** (measured: 3 contradictions pass) | **yes**, `proposed` |
| **Provenance** — the named mechanism exists and is the one this pool resolves to | verifier reads the committed registry, re-derives its digest | **no** (measured: invented id passes) | **yes**, `proposed` |
| **Authenticity** — the producer published it and it has not changed | on-chain memo | **no** — never written | **still no**, and §7.2 says so |

### 3.6 Registry version and digest — their actual role

- **`registryVersion`** is a human-readable label (`"0.1.0"`). It is **not** a security boundary: two
  different registries can both claim `0.1.0`.
- **`registryHash`** is the security-relevant field: `sha256` over the canonical registry. It binds the
  receipt to **content**, so a registry swapped under a receipt is detected.
- **Both are stored outside `resultHash`** in Phase 3.8's design, which is why K3 costs zero hash movement.
  **Proposed:** `registryHash` moves **inside** the authorization, which is **inside** the v2 payload — so
  it becomes committed by `resultHash`. This is a deliberate change: a registry hash outside the receipt
  hash can be edited on the receipt without breaking recomputation.

---

## 4. Proposed evidence contract

### 4.1 Design principle: verify bytes, not records

Phase 3.9's central finding was that `classify()` verified **records** — it checked that a record said
`verified-in-repo` and stopped. The redesign inverts this: **a record is a claim; only bytes are evidence.**
Every rule below either (a) reads a committed artifact, or (b) refuses.

### 4.2 What can be verified without a decoder — and why that matters

**Measured** (`p310-2-layoutkey.mjs` §4-§5). Three properties are derivable from a recorded
`getAccountInfo` response with **no per-program layout knowledge**:

| property | derivation | needs a decoder? |
|---|---|---|
| program owner | `response.result.value.owner` (a string) | no |
| account space | `Buffer.from(data,"base64").length` | no |
| discriminator | `Buffer.from(data,"base64").subarray(0,8).toString("hex")` | no |

**This is the key design insight.** Phase 3.9 correctly noted that no decoder exists (0 matches for
`dataBase64`/`decodePredicate`/`getAccountInfo` in `core/`, `adapters/`, `application/`). But **rejecting is
possible without decoding**. A decoder is only needed to *interpret* pool state, which classification does
not need. The contract therefore requires the selector check and **does not** require a field decoder —
which means it is implementable today.

### 4.3 Why the composite layout key, and why the discriminator alone is not enough

**Measured** (`p310-2-layoutkey.mjs` §1-§3), re-derived from first principles rather than remembered:

```
PoolState    sha256("account:PoolState")[:8] = f7ede3f5d7c3de46
Whirlpool    sha256("account:Whirlpool")[:8] = 3f95d10ce1806309
Pool         sha256("account:Pool")[:8]      = f19a6d0411b16dbc
LbPair       sha256("account:LbPair")[:8]    = 210b3162b565b10d
```

Anchor derives the discriminator from the **account type name only** — it does not include the program id.
So `PoolState` produces the same 8 bytes on Raydium CLMM, Raydium CPMM, PancakeSwap V3 and others.
**Inferred:** a verifier comparing only the discriminator cannot tell which program produced the bytes, and
therefore cannot tell which mechanism the account implements. This is exactly Phase 3.9's case C3.

**Proposed layout key:** `programId:accountSpace:discriminator` — a composite whose every component is a
byte operation on the response.

### 4.4 The contract: 28 rules

`proposed`. Each rule has a stable id, and the id is the reason string a reader sees. Order is deliberate:
cheap structural checks run before byte checks, and freshness runs before evidence is trusted.

| rule | check | refusal id |
|---|---|---|
| **R0** | `registry` is a record; `network` is a string; `mechanisms`/`capabilities`/`pools`/`evidence`/`layouts`/`programs`/`maxEvidenceAgeDays` are records | `registry-malformed` |
| **R0b** | `asOf` parses as a strict ISO8601 instant | `invalid-asof` |
| **R1** | `registry.pools["<network>:<pool>"]` exists | `registry-entry-absent` |
| **R2a** | `entry.network === registry.network` | `network-mismatch` |
| **R2b** | `entry.poolAddress === pool` | `pool-address-mismatch` |
| **R3a** | `entry.observedAt` parses strictly | `invalid-timestamp` |
| **R3b** | `entry.expiresAt` is `null` or parses strictly | `invalid-timestamp` |
| **R4a** | `expiresAt` is `null` or `> asOf` | `stale-evidence` |
| **R4b** | `age(observedAt, asOf) <= maxEvidenceAgeDays[entry.evidenceKind]` | `stale-evidence` |
| **R5** | `entry.lastRefresh` is `null` or `status === "ok"` | `evidence-refresh-failed` |
| **R6a** | `evidence = registry.evidence[entry.evidenceId]` exists | `evidence-not-recorded` |
| **R6b** | `evidence.verificationStatus === "verified-in-repo"` | `evidence-not-committed` |
| **R6c** | `evidence.supersededBy` is `null` | `superseded-evidence` |
| **R6d** | `evidence.artifactDigest` is present | `artifact-integrity` |
| **R7** | the artifact exists, and `sha256(canonicalize(artifact)) === evidence.artifactDigest` | `artifact-missing` / `artifact-integrity` |
| **R8** | `artifact.request.address === entry.poolAddress` | `evidence-pool-mismatch` |
| **R9** | `artifact.response.result.value` has `owner` and `data` | `artifact-integrity` |
| **R10** | `account.owner === entry.observedProgramId` | `program-mismatch` |
| **R11** | `registry.layouts[entry.layoutKey]` exists, and `layout.programId === entry.observedProgramId` | `layout-absent` / `layout-program-mismatch` |
| **R12** | `base64len(account.data) === layout.space` | `space-mismatch` |
| **R13** | `account.data[0..8] === layout.discriminator` | `discriminator-mismatch` |
| **R14** | `mechanisms[entry.mechanismId]` exists and `family` is a string | `mechanism-record-absent` / `mechanism-record-malformed` |
| **R15** | exactly one mechanism claims `entry.layoutKey`, and it is the entry's | `ambiguous-mechanism` |
| **R16a** | `capabilities[entry.mechanismId]` exists, and `capability.mechanismId` matches its key | `capability-record-absent` / `capability-record-malformed` |
| **R16b** | `capability.engineModel` is `null` or `=== mechanism.family` | `capability-contradicts-family` |
| **R17a** | if `snapshot.pool.type` is `clmm` or `cp`, it equals `mechanism.family` | `snapshot-type-conflict` |
| **R17b** | `snapshot.pool.type` is one of `clmm`, `cp`, `unknown` | `snapshot-type-unrecognised` |
| **R17c** | **F4** — `registry.programs[entry.observedProgramId].programDataHash` is non-null | `program-record-absent` / `program-upgrade-untracked` |
| **R18** | `capability.modelAvailable === false` ⇒ `verified-unsupported`; else `verified-supported` | — |

**Design notes on three rules that are easy to get wrong:**

- **R8 exists because a response does not contain its own request.** A `getAccountInfo` response body does
  not include the address it was asked for. Without R8, an artifact for pool A can be pasted into pool B's
  entry and every byte check still passes. This is Phase 3.9's case C1, and it is the reason the artifact
  schema records `{request, response}` rather than just the response.
- **R15 exists because `entry.mechanismId` is an assertion.** Phase 3.8's `classify()` took it as given, so
  two mechanisms could claim one layout and the entry silently picked a winner (case C4).
- **R17c exists because a classification is a claim about a *program*.** Both `verified-supported` and
  `verified-unsupported` assert that the mechanism is known. Neither may be made about a program whose
  deployed bytes are not pinned, because an upgrade would change the layout underneath a state that still
  reads `verified`.

### 4.5 Refusals are values, never exceptions

**Proposed.** `classify()` returns a discriminated union:

```
type Classification =
  | { state: "verified-supported";    authorization: Authorization }
  | { state: "verified-unsupported";  authorization: Authorization }
  | { state: "unresolved";            rule: string; detail: string }
```

Every map access is guarded. **Measured** (`p310-5-classify.mjs`, 30 cases): **no input throws**, including
`registry = null`, `registry.mechanisms = []`, and `maxEvidenceAgeDays` absent.

**Why this matters more than it looks:** Phase 3.9 measured that a `TypeError` was reachable from a single
bad edit to a committed JSON file. A caller that catches broadly would read the crash as "no answer" and
continue. A refusal cannot be mistaken for a crash, and its `rule` id names the file to fix.

### 4.6 Validation: the reference implementation against every Phase 3.9 case

**Measured about the reference implementation** (`p310-5-classify.mjs`). This proves the contract's **control
flow**. It does **not** prove any real pool is supported, and it does not prove any artifact is authentic.

| case | Phase 3.9 result | this contract | rule id |
|---|---|---|---|
| baseline coherent entry | `verified-supported` | `verified-supported` | — |
| C1 evidence belongs to another pool | **`verified-supported`** | `unresolved` | `evidence-pool-mismatch` |
| C2 correct owner, wrong bytes | **`verified-supported`** | `unresolved` | `space-mismatch` |
| C3 correct discriminator, wrong program | **`verified-supported`** | `unresolved` | `program-mismatch` |
| C4 two mechanisms share a layout | **`verified-supported`** | `unresolved` | `ambiguous-mechanism` |
| C5 no matching mechanism | `unresolved` (wrong reason) | `unresolved` | `mechanism-record-absent` |
| C6 capability missing | `unresolved` | `unresolved` | `capability-record-absent` |
| C7 capability contradicts family | **`verified-supported`** | `unresolved` | `capability-contradicts-family` |
| C8 artifact missing on disk | **`verified-supported`** | `unresolved` | `artifact-missing` |
| C9 devnet/mainnet mismatch | **`verified-supported`** | `unresolved` | `network-mismatch` |
| C10 `programDataHash: null` | **`verified-supported`** | `unresolved` | `program-upgrade-untracked` |
| E1 mechanism absent, capability present | **`TypeError`** | `unresolved` | `mechanism-record-absent` |
| E2 both absent | wrong reason | `unresolved` | `mechanism-record-absent` |
| E3 `mechanism.family` missing | misleading reason | `unresolved` | `mechanism-record-malformed` |
| E4 family `dlmm`, engineModel `clmm` | `verified-supported` | `unresolved` | `capability-contradicts-family` |
| E5 unexpected snapshot type | **`verified-supported`** | `unresolved` | `snapshot-type-unrecognised` |
| E6 `unknown` snapshot type | `verified-supported` (intended) | `verified-supported` | — |
| D1 `expiresAt: null`, 2020 evidence | **`verified-supported`** | `unresolved` | `stale-evidence` |
| D1b `expiresAt: null`, fresh evidence | `verified-supported` | `verified-supported` | — |
| D3 malformed `expiresAt` | **`verified-supported`** | `unresolved` | `invalid-timestamp` |
| D5 refresh failed | **`verified-supported`** | `unresolved` | `evidence-refresh-failed` |
| D6 superseded evidence | **`verified-supported`** | `unresolved` | `superseded-evidence` |
| D7 `asOf` in 2099 | **`verified-supported`** | `unresolved` | `stale-evidence` |
| new: artifact bytes edited after recording | not tested | `unresolved` | `artifact-integrity` |
| new: `registry = null` | not tested | `unresolved` | `registry-malformed` |
| new: `mechanisms` is an array | not tested | `unresolved` | `registry-malformed` |
| new: `maxEvidenceAgeDays` absent | not tested | `unresolved` | `registry-malformed` |
| new: `asOf` not an instant | not tested | `unresolved` | `invalid-asof` |
| new: `observedAt` = `2026-02-30` | not tested | `unresolved` | `invalid-timestamp` |
| new: same `asOf` twice | not tested | identical verdict | — |

**30 of 30 pass.** Phase 3.9's contract returned `verified-supported` for 11 of these and threw on 1.

### 4.7 The rule that was missing from the author's own first draft

Recorded because it is evidence about how this class of defect survives review. The first reference
implementation of §4.4 had **19** rules. Case C10 (`programDataHash: null`) returned
`verified-supported` — the rule had been described in prose in §5.4 but never written into the classifier.
**Measured** (`p310-5-classify.mjs`, first run: `passed 29 / failed 1`). Rule R17c was added, and the run
went to 30/30.

**Inferred:** the same failure mode as Phase 3.8 — a guarantee stated in prose and absent from the control
flow — is easy to reproduce. This is why §9 requires every guarantee to name the **test that fails** when
it breaks, and why the acceptance tests below are written as adversarial cases rather than as happy paths.

### 4.8 The artifact schema

`proposed`. One artifact per observation, stored at `data/evidence/<id>.json`:

```
{
  "schema": "evidence/v1",
  "id": "ev-raydium-clmm-3ucNos4N-2026-12-01",
  "kind": "pool-selector",
  "network": "solana",
  "request":  { "address": "<pool address>", "commitment": "confirmed" },
  "response": { "result": { "value": { "owner": "<program id>", "data": "<base64>", "space": 1544 } } },
  "observedAt": "2026-12-01T00:00:00Z",
  "rpcEndpointClass": "mainnet-beta",
  "artifactDigest": "sha256:…"
}
```

**Why `request` is mandatory:** see R8. **Why `rpcEndpointClass` is recorded:** so a devnet artifact cannot
silently satisfy a mainnet entry (R2a catches the network *label*; this field makes the *endpoint* auditable
by a human). **Why `artifactDigest` is inside the artifact:** it is not — the digest is recorded in the
registry's evidence record, so editing the artifact breaks R7.

---

## 5. Proposed freshness contract

### 5.1 The determinism problem Phase 3.9 did not name

**Measured** (`p310-3-freshness.mjs` §3). If classification reads the verifier's clock, the same committed
evidence flips state purely with the date:

```
evidence observed   2026-12-01T00:00:00Z
maxEvidenceAgeDays  90
classify at 2026-12-06  -> verified-supported
classify at 2027-02-01  -> verified-supported
classify at 2027-03-01  -> verified-supported
classify at 2030-01-01  -> unresolved(stale-evidence)
```

If that state is inside a receipt, **the receipt stops verifying on a date nobody recorded.** That is a
reproducibility defect disguised as a freshness rule — and it would break the product's central claim that a
receipt can be re-verified years later.

**Proposed: classify `asOf` a recorded instant, not as of "now".**

| computation | instant used | hashed? | purpose |
|---|---|---|---|
| **Replay classification** | `receipt.authorization.classifiedAsOf` | **yes**, inside `resultHash` | byte-deterministic verification forever |
| **Live classification** | read-time clock, injected | **no** | the UI's current state |

This is the same split the engine already uses for `now`: **measured** (`p310-1-placement.mjs` §4)
`simulate()` ignores `input.now` and `input.resultId` entirely (0 occurrences), and `verifyResult` passes
`receipt.createdAt` as `now` (`application/verify-result.ts:65-73`). The pattern is already in the codebase;
this extends it to classification.

### 5.2 Mandatory timestamps and maximum age

**Proposed: four mandatory fields.**

| field | where | meaning |
|---|---|---|
| `observedAt` | pool entry **and** evidence record | when the bytes were read from the chain |
| `expiresAt` | pool entry | an explicit hard expiry; `null` means **"the age rule governs"**, never "never expires" |
| `maxEvidenceAgeDays` | registry, **per evidence kind** | the age limit that applies regardless of `expiresAt` |
| `classifiedAsOf` | authorization | the instant the classification was computed |

**Measured** (`p310-3-freshness.mjs` §6): one global age limit cannot work, because the kinds assert
different things:

| evidence kind | asserts | age rule |
|---|---|---|
| `program-deployment` | the program's deployed bytes | **no age limit**; `programDataHash` is the identity (R17c) |
| `account-layout` | the account's shape | **no age limit**; tied to `programDataHash` |
| `pool-selector` | this account exists, owned by X, at space S | **bounded** (proposed default 30 days): the account can be closed or recreated |
| `pool-metadata` | name, fee tier, reserve as displayed | **short** (proposed default 7 days): these change continuously |

**R4b governs `null` expiry.** `expiresAt: null` is not a bypass; it means the age rule is the only limit.
**Measured** as case D1b: `expiresAt: null` with fresh evidence is `verified-supported`; case D1:
`expiresAt: null` with 2020 evidence is `stale-evidence`.

### 5.3 Strict timestamp parsing

**Measured** (`p310-3-freshness.mjs` §1). `entry.expiresAt <= now` is a **string** comparison with two
silent failure modes:

| value | string `<=` now | really expired? | verdict |
|---|---|---|---|
| `2026-13-45T99:99:99Z` | `false` | unparseable | **never expires** |
| `2026-12-06` (bare date) | `true` | unparseable | expires early |
| `2026-12-06T00:00:00.000Z` | `true` | same instant | sorts **before** its own non-millisecond form |

**Proposed rule F3.** A strict parser (`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$` plus a
round-trip check). **Measured** it rejects 6 of 8 forms that `Date.parse` accepts, including
`2026-02-30T00:00:00Z`, which `Date.parse` silently turns into **March 2**:

```
"2026-02-30T00:00:00Z"  -> REJECT
Date.parse("2026-02-30T00:00:00Z") = 2026-03-02T00:00:00.000Z
```

A malformed timestamp is **both** a build-time failure (the registry validator rejects it) and a runtime
refusal (R3a/R3b). Neither path may pass silently.

### 5.4 Program upgrades — F4

**Proposed rule F4.** `programDataHash` is **required and non-null** for any pool whose classification is
`verified-*`. A change in the program's data hash suspends `verified-*` until re-verified.

**Measured** (Phase 3.9, restated): `classify()` never read `registry.programs` at all, so an upgrade was
invisible **even when `programDataHash` was present**. Making the field mandatory alone would not have
helped. R17c makes the read mandatory, and §4.7 records that this rule was missing from the author's own
first draft.

### 5.5 Three negative states that must not collapse

**Measured** (`p310-3-freshness.mjs` §5). These are different facts with different remedies:

| state | cause | retry helps? | rule id |
|---|---|---|---|
| **expired** | artifact exists and is readable; `observedAt` is older than the kind's limit | **no** — only new evidence helps | `stale-evidence` |
| **refresh-unreachable** | the refresh attempt itself failed (RPC timeout, rate limit); no new bytes were obtained | **yes** — the *old* evidence may still be within its age limit | `evidence-refresh-failed` |
| **historical-unavailable** | no artifact was ever recorded for this pool | **yes** — recording is possible, it was not done | `evidence-not-recorded` |

**Why this matters for the brief's availability requirement:** collapsing these into one "unavailable" state
would tell a reader to retry a permanently stale entry, or to give up on a transient outage. It would also
let an RPC outage masquerade as an expired classification — and then, if the two were stored together, an
outage could invalidate historical research data that is still perfectly valid.

### 5.6 Supersession

**Proposed.** `supersededBy` forms a **chain**; only the head (the record with `supersededBy === null`) may
authorize. A cycle is a **build-time failure**, because there is no head, so nothing would ever authorize and
the pool would sit silently `unresolved` forever. **Measured** as case D6: a superseded record currently
authorizes; under this contract it refuses with `superseded-evidence`.

### 5.7 Revalidation and renewal

`proposed`, stated as procedure so it is auditable rather than implied:

| situation | procedure |
|---|---|
| evidence within its age limit | nothing to do |
| evidence past its age limit (`stale-evidence`) | re-run the recorded request against the chain, write a **new** artifact, set `supersededBy` on the old one, update the entry's `observedAt` |
| refresh failed (`evidence-refresh-failed`) | record `lastRefresh.status`; **do not** delete the old artifact; classification stays `unresolved` until a refresh succeeds or the old evidence is re-evaluated as stale |
| program upgraded (`programDataHash` changed) | re-verify the layout and discriminator; if the account shape changed, the layout key changes and the mechanism must be re-established |
| mechanism removed from the registry | the pool becomes `unresolved` with `mechanism-record-absent`; existing receipts still verify (they carry their own authorization) |

**A renewal never edits an artifact in place.** The old artifact stays, so a receipt that referenced it
remains checkable against the bytes it actually used.

---

## 6. Historical receipt compatibility policy

Stated in full because the brief requires that legacy compatibility must not authorize new issuance.

### 6.1 The policy

| # | rule |
|---|---|
| **H1** | A receipt is **legacy** if and only if its hashed payload has no `schema` key and no `authorization` key. |
| **H2** | A legacy receipt verifies **only** against the legacy payload shape (`{engineVersion, snapshotHash, params, result}`), recomputed exactly as today. |
| **H3** | A legacy receipt is accepted **only** if its full-receipt pin is in `data/receipts/legacy-pins.json`. Otherwise: `legacy-receipt-unpinned`, and **not** `MATCH`. |
| **H4** | The pin file is **append-only and frozen**. Adding an entry is a reviewed amendment. |
| **H5** | A v2 receipt (has `schema: "receipt/v2"`) **must** carry a well-formed authorization; if it does not, it is **malformed**, not legacy. This closes the "strip the field and claim legacy" path. |
| **H6** | Legacy verification output must be labelled `legacy` in the report, and the UI must not render a legacy receipt as a current result. |
| **H7** | No legacy receipt may be used as an `IssuanceAuthorization`. The types do not unify (§3.1). |

### 6.2 What is preserved, and what is not

| preserved | not preserved |
|---|---|
| the fixture still verifies `isMatch: true`, 0 findings, `c7ade67e…` | a legacy receipt is not treated as currently authorized |
| the legacy payload shape is still recomputable byte for byte | legacy receipts do not gain classification evidence they never had |
| the engine still reproduces `c7ade67e…` from the committed snapshot (**measured**) | a new issuance cannot take the legacy path (H5, §3) |

### 6.3 The measured cost of the pin set

**Measured:** exactly **one** receipt exists in the repository, so the pin file has one entry:
`sha256:2ab9f65e1f833d8b495c94c535f45c6affe54de80358f2c53b03f279d5983074`.

**Inferred:** the pin file is a one-line commitment today. It becomes a maintenance obligation only if more
receipts are published — and each added pin is a reviewed act, which is the point.

---

## 7. Authorization authenticity, and the threat model

### 7.1 The four links in the chain

**Measured** (`p310-8-authenticity.mjs` §1). Each link is tested for what it actually binds:

| link | binds | cryptographic? | held today? |
|---|---|---|---|
| **L1** receipt authorization → the run | `resultHash` over the authorization | yes (hash) | **no** — no field exists |
| **L2** authorization → registry content | `registryHash` over the canonical registry | yes (hash) | **no** — no field exists |
| **L3** registry file → a reviewed revision | git commit | **no** — social/process | yes, implicitly |
| **L4** resultHash → public publication | signed Solana memo | **yes** — the only one | **no** — never stamped |

### 7.2 What each attacker can and cannot do

**Measured** (`p310-8-authenticity.mjs` §2-§4), four scenarios:

| attacker | outcome | caught by |
|---|---|---|
| **rewrite the registry, keep the receipt** | registry digest differs from the receipt's claim | **L2** — the receipt names the old digest |
| **rewrite the registry and re-issue the receipt** | self-consistent forged receipt | **nothing in L1–L3** — the attacker controls all three |
| **the same, against a stamped receipt** | forged hash ≠ published hash | **L4** — the memo is on chain |
| **reuse a published `resultId` with a different result** | `resultHash` is **identical** (it excludes `resultId`) | the memo check must compare `resultId` too, which `compareChain` already does |

**The honest statement of what can be proven:**

- **Achievable:** that a receipt is the one that was published (L4), and that it is consistent with a
  specific registry revision (L1+L2).
- **Not achievable by any hash:** that the registry entry is *correct about the chain*, that the artifact on
  disk is the artifact the chain holds, or that the model is economically valid.
- **Therefore:** the UI and docs must say **"consistent with the committed registry"**, never
  **"authentic"**. A hash proves integrity, not authorship, and a memo proves authorship of a hash, not
  correctness of a claim.

### 7.3 Preventing caller-invented authorizations

**Proposed, in three layers, none of which is a signature:**

| layer | mechanism | what it stops |
|---|---|---|
| **Type** | `Authorization` is returned only by `classify()`; issuance functions require it | an accidental omission (compile error) |
| **Consistency** | K3: verifier re-derives the registry digest and compares `entry.mechanismId`/`family` to the receipt's authorization | a fabricated mechanism id, a wrong venue, a contradictory family (**measured** in Phase 3.9: K3 catches 7 of 7 forgeries at zero hash cost) |
| **Publication** | the memo, if ever written | a committer-level rewrite (L4) |

**Inferred:** layer 2 is the realistic defence and layer 3 is the only complete one. Layer 1 prevents
accidents, not attacks: a determined caller can construct the object in JavaScript. **The design must not
describe layers 1–2 as authenticity**, and §7.2 is the sentence the docs must carry.

### 7.4 The UI boundary, measured

| path | can it inject an authorization? | evidence |
|---|---|---|
| `#/result?…` URL | **no** | `resultQuery` writes 7 keys; `readValues` iterates `FIELD_ORDER` (4 keys); neither names an authorization (`app/src/pages/result/result-params.ts`) |
| configurator form | **no** | `buildParams` builds `SimParams` from four typed fields plus fixed product constants |
| `judge-lab` | **no** | builds from the catalogue, not from the URL |
| `compare-venues` / `compute-resolution-gap` | **no** | spread existing params; cannot add a sibling key |
| Stability / Rolling | **no** | spread `input.base`; cannot add a sibling key |
| a hand-written JSON receipt | **yes** | that is what K3 and L4 are for |

**Measured** (Phase 3.9 §2.2): 12 `simulate()` call sites; 10 spread or rebuild params and cannot inject a
sibling key, and 2 can mint receipts. The boundary is therefore the two issuers, not the screens.

---

## 8. Engine and model binding

### 8.1 Why a UI-only gate is insufficient — measured

**Measured** (`p310-6-binding.mjs` §3). The A5 path, end to end on the real committed snapshot:

```
snapshot.pool.dex     "meteora"
snapshot.pool.type    "unknown"
"meteora" is in clmm? false
"meteora" is in cp?   false
user requested        model=clmm
engine ran            model=cp
isConservative        true
reason                Pool type unknown; constant-product model used as a conservative estimate.
```

The engine **silently substituted a different curve**. A UI gate would have to inspect `output.model` after
the run — too late to refuse, and not a binding.

### 8.2 The forced-model matrix

**Measured** (`p310-6-binding.mjs` §2):

| `pool.type` | requested | model run | conservative |
|---|---|---|---|
| `clmm` | `clmm` | `clmm` | no |
| `clmm` | `cp` | `cp` | **yes** (understates IL) |
| `cp` | `clmm` | `cp` | no |
| `cp` | `cp` | `cp` | no |
| **`unknown`** | **`clmm`** | **`cp`** | **yes** |
| **`unknown`** | **`cp`** | **`cp`** | **yes** |

### 8.3 The binding requirement

**Proposed.** The engine must **receive** the authorized family and **refuse** when it disagrees with the
model it would run:

```
authorization.family === "clmm"  ⇒  selected model MUST be "clmm"
authorization.family === "cp"    ⇒  selected model MUST be "cp"
authorization.family === "dlmm"  ⇒  no model exists  ⇒  refuse with "model-not-implemented"
```

**Measured** (`p310-6-binding.mjs` §6): `simulate()` accepts an extra `params.authorization` and **ignores
it**. The engine is not merely unbound — it is **incapable** of binding until `SimulateInput` changes.

**Measured consequence if enforced:** the two Meteora pools would be **refused** (authorized family
`dlmm`/`clmm` vs selected `cp`) instead of silently running a naive curve. **Refusing is the correct
outcome** while no DLMM model exists, and it is not the same as modelling DLMM. This document does not
implement or claim a DLMM model.

### 8.4 What enforces the binding, and what test would fail

| guarantee | enforced by | enforced where | evidence | test that fails if broken |
|---|---|---|---|---|
| the engine runs the authorized family | `simulate` compares `authorization.family` to `model.model` | `core/engine/simulate.ts` | `p310-6-binding.mjs` | **T-B1**: `family: "clmm"` on an `unknown`-type pool must refuse, not run `cp` |
| a caller cannot pass a family the engine ignores | `SimulateInput.authorization` is required | the type | `tsc` | **T-B2**: omitting it must not compile |
| the model reported is the model run | `output.model` | engine output | baseline values unchanged | **T-B3**: `output.model.model` equals the authorized family |

---

## 9. Threat model and adversarial cases

### 9.1 Assets and boundaries

| asset | protected by | boundary |
|---|---|---|
| the committed snapshot's bytes | `snapshotHash` | integrity of a third-party assertion, **not** truth (§10.5) |
| the committed registry's bytes | `registryHash` in the receipt | consistency, **not** correctness |
| the evidence artifact's bytes | `artifactDigest` in the evidence record | integrity, **not** provenance from the chain |
| a receipt's provenance | the memo (L4) | **absent** — never stamped |

### 9.2 Adversarial cases and their outcomes under this contract

`proposed`, each backed by a `measured` run of the reference implementation or a Phase 3.9 measurement.

| # | attacker action | outcome | rule |
|---|---|---|---|
| X1 | invent a `mechanismId` | refused | K3 + R14 |
| X2 | invent a `family` for a real mechanism | refused | K3 + R16b |
| X3 | present pool A's artifact for pool B | refused | R8 |
| X4 | edit artifact bytes after recording | refused | R7 |
| X5 | use a devnet artifact for a mainnet entry | refused | R2a + `rpcEndpointClass` |
| X6 | craft a registry with two mechanisms on one layout | refused | R15 |
| X7 | delete a capability record to force "unsupported" | refused | R16a |
| X8 | set `expiresAt: null` and use 2020 evidence | refused | R4b |
| X9 | malformed `expiresAt` | refused | R3b |
| X10 | record a refresh failure but keep `verified` | refused | R5 |
| X11 | supersede an artifact and keep using it | refused | R6c |
| X12 | set `programDataHash: null` | refused | R17c |
| X13 | strip the authorization and claim legacy | refused | H5 |
| X14 | re-issue with a forged registry | **not caught offline**; caught by L4 if stamped | §7.2 |
| X15 | re-run with the fixture's own `resultId`+`createdAt` | **indistinguishable** by any pin | §2.2 |

**X14 and X15 are listed as residual, not as solved.** A threat model that omitted them would be
overstating the design.

---

## 10. Positive and negative acceptance tests

Every test names what it enforces and what fails if the guarantee breaks. `proposed`.

### 10.1 Issuance boundary (Audit A)

| # | test | expected | fails if |
|---|---|---|---|
| **T-A1** | call `buildReceipt` with no authorization | throws, naming the absent authorization | a new unclassified receipt can be minted |
| **T-A2** | verify the fixture | `isMatch: true`, 0 findings, `c7ade67e…` | legacy replay breaks |
| **T-A3** | issue a fresh receipt, compute its full-receipt pin | not in the legacy pin set | a new issuance can be laundered as legacy |
| **T-A4** | v2 receipt with `schema` but no authorization | malformed, **not** legacy | stripping the field downgrades the payload shape |
| **T-A5** | `runSimulation` with an `unresolved` classification | refusal value, never `{output, receipt}` | an unclassified output reaches the card |

### 10.2 Authorization authenticity (Audit B)

| # | test | expected | fails if |
|---|---|---|---|
| **T-B1** | invented `mechanismId` in a receipt | findings from K3 | an invented authorization is treated as registry-authorized |
| **T-B2** | wrong-venue mechanism on a DLMM pool | finding | a wrong venue verifies |
| **T-B3** | `family` contradicts `params.model` | finding | internal contradictions pass |
| **T-B4** | `family` contradicts `snapshot.pool.type` | finding | — |
| **T-B5** | registry edited, receipt unchanged | digest finding | a registry swap is undetected |
| **T-B6** | honest receipt | **no** findings | the check is over-eager and rejects valid receipts |

### 10.3 Evidence enforcement (Audit C)

| # | test | expected | fails if |
|---|---|---|---|
| **T-C1** | all 10 Phase 3.9 Audit C registries | each `unresolved` with its **own** rule id; only the coherent one is `verified-supported` | a claim outruns its evidence |
| **T-C2** | `mechanisms[id]` absent, `capabilities[id]` present | `unresolved`, `mechanism-record-absent`, **not** a `TypeError` | a malformed registry crashes |
| **T-C3** | `registry = null`, `mechanisms = []`, `maxEvidenceAgeDays` absent | `registry-malformed` for each | structural damage is unhandled |
| **T-C4** | artifact bytes edited after recording | `artifact-integrity` | evidence integrity is unchecked |
| **T-C5** | artifact for another pool | `evidence-pool-mismatch` | R8 is missing |
| **T-C6** | two mechanisms on one layout | `ambiguous-mechanism` | R15 is missing |
| **T-C7** | `modelAvailable: false` present | `verified-unsupported` | — |
| **T-C8** | capability record deleted | `unresolved`, `capability-record-absent` — **distinct from T-C7** | "never looked" is reported as "know it is unsupported" |
| **T-C9** | `programDataHash: null` | `program-upgrade-untracked` | R17c is missing (the rule §4.7 records as once missing) |

### 10.4 Freshness (Audit D)

| # | test | expected | fails if |
|---|---|---|---|
| **T-D1** | 2020 evidence, `expiresAt: null`, `asOf` 2026 | `stale-evidence` | `null` authorizes forever |
| **T-D2** | fresh evidence, `expiresAt: null` | `verified-supported` | the rule is over-eager |
| **T-D3** | `expiresAt: "2026-13-45T99:99:99Z"` | `invalid-timestamp` | a malformed expiry never expires |
| **T-D4** | `observedAt: "2026-02-30T00:00:00Z"` | `invalid-timestamp` | `Date.parse` normalisation is trusted |
| **T-D5** | `lastRefresh.status = "retryable-unreachable"` | `evidence-refresh-failed` | a recorded outage is ignored |
| **T-D6** | `supersededBy` set | `superseded-evidence` | supersession is unenforced |
| **T-D7** | same `asOf` classified twice | identical verdict | classification is clock-dependent |
| **T-D8** | `asOf` in 2099 | `stale-evidence` | — |

### 10.5 Engine binding

| # | test | expected | fails if |
|---|---|---|---|
| **T-E1** | `family: "clmm"` on an `unknown`-type pool | refusal, not `cp` | A5 silently substitutes the curve |
| **T-E2** | `family: "dlmm"` | `model-not-implemented` | a family with no model runs anyway |
| **T-E3** | `output.model.model` vs authorized family | equal | the reported model differs from the authorized one |
| **T-E4** | baseline economics | byte-identical to the committed values | the binding changed the arithmetic |

### 10.6 Availability separation

| # | test | expected | fails if |
|---|---|---|---|
| **T-F1** | RPC unreachable, snapshot present | snapshot still readable; classification `evidence-refresh-failed` | an outage invalidates historical data |
| **T-F2** | evidence absent, snapshot present | classification `evidence-not-recorded`; snapshot still readable | the two availabilities are merged |
| **T-F3** | browser bundle | 0 `@solana/*` imports, 0 `fetch` to RPC | live RPC leaks into the browser |

---

## 11. Migration and implementation sequence

`proposed`. Ordered so that **no step moves a hash that a prior step's tests pin**, and each step is
independently reviewable.

| step | change | hash effect | why this order |
|---|---|---|---|
| **1** | `classify()` + registry + evidence schema, **read-only, not wired to issuance** | none | the classifier can be built and tested against fixtures without touching the receipt |
| **2** | `Authorization` type + `classify()` returns it | none | no caller consumes it yet |
| **3** | `SimulateInput.authorization` + engine binding (T-E1..E3) | **none for legacy** — the field is absent on legacy runs | the binding is testable before the receipt carries it |
| **4** | v2 payload (`schema` + `authorization` inside the hash) + `buildReceipt` refusal | **new receipts move**; the fixture does not | §2.2 measured the fixture is unaffected |
| **5** | `runSimulation` requires an `Authorization` | new issuance only | depends on 2 and 4 |
| **6** | legacy pin file + verifier rules H1–H7 | none | depends on 4 |
| **7** | verifier K3 + internal-consistency findings | none | depends on 1 and 6 |
| **8** | freshness rules F1–F4 wired into `classify()` | none | depends on 1 |

**Measured constraint that shapes the order:** `config.version` `1.0.0` → `1.0.1` alone produces **2**
findings against the fixture, because `SimulateOutput.engineVersion` is inside `result` (Phase 3.9). **So
step 4 must not bump the version.** The v2 shape is discriminated by `schema`, not by `engineVersion`.

---

## 12. Remaining risks and unresolved decisions

Stated so the gaps are not filled by assumption.

| # | risk / decision | status | why it is unresolved |
|---|---|---|---|
| **U1** | whether any real pool can reach `verified-supported` | **unresolved** | **measured:** `data/registry/` and `data/evidence/` do not exist. Under this contract all six pools are `unresolved`. |
| **U2** | no decoder exists for any of the seven program layouts | **unresolved** | **measured:** 0 matches for `dataBase64`/`decodePredicate`/`getAccountInfo`. §4.2 shows rejection is possible without one; *interpretation* is not. |
| **U3** | no on-chain memo exists | **unresolved** | `stamp.mjs` never run, so L4 is absent and X14 is uncaught. |
| **U4** | the registry digest must use the repo's `canonicalize`, not a probe stand-in | **unresolved** | Phase 3.9 measured K3 with a probe-local canonicalizer. An implementation must use `core/hash/canonicalize.ts` and re-measure. |
| **U5** | default `maxEvidenceAgeDays` values (30 / 7 days) | **proposed, not justified** | Chosen as plausible; no measurement supports them. An independent reviewer should challenge them. |
| **U6** | whether `rpcEndpointClass` should be enforced, not just recorded | **unresolved** | Recording is auditable by a human; enforcement would need an endpoint allowlist. |
| **U7** | the A5 defect itself | **unresolved, out of scope** | This contract **refuses** the affected pools (§8.3). It does not fix the dex→type mapping, and it does not model DLMM. |
| **U8** | gas/rent cost of stamping every receipt | **unresolved** | Never attempted. `stamp.mjs` refuses below `minBalanceSol`. |
| **U9** | whether `Authorization` should be signed rather than committed | **unresolved** | A signature would give L3 cryptographic force; nothing in the repo signs today. |
| **U10** | economic validity of any figure | **not addressed** | A passing battery proves reproducibility, never correctness. |

---

## 13. Verification of this task

### 13.1 Read-only boundary

| check | result |
|---|---|
| files created inside the repo | **exactly one:** `docs/decision-package-phase3-10-authorization-evidence-redesign.md` |
| files modified inside the repo | **none** |
| files created outside the repo | eight probes under `D:\Hackathon Project\p310-*.mjs`; receipts written to the OS temp directory |
| `HEAD` | `78600d8967594238add50a3a92d3796c5d6064ac` — **unchanged** |
| commit created | **no** |
| source / config / snapshot / fixture / receipt / baseline / formula changed | **no** |
| `config.version` / `engineVersion` | still `1.0.0` |
| `scripts/stamp.mjs` | **not run** |
| deployed / video produced | **no** |
| `data/registry/`, `data/evidence/` | **still absent** |
| classification / registry / authorization / DLMM implemented | **no** |

### 13.2 Fixture integrity — byte-identical

**Measured:**

```
fixture file bytes sha256  sha256:bc8c43a6bd8a725d3b04c99d7af8cd3891edf8b49392bd5c7520574291833ebb
fixture resultHash         sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
recomputed resultHash      sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
equal?                     true
```

The file-byte digest (`bc8c43a6…`) is distinct from the `resultHash` (`c7ade67e…`); the former covers the
JSON formatting, the latter covers the computation. Both are unchanged.

### 13.3 Existing receipt still reports MATCH

```
snapshotHash  stored   sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
              computed sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
resultHash    stored   sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
              computed sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
MATCH   (exit 0)
```

### 13.4 What these checks prove, and what they do not

**They prove:**

- the working tree is unchanged by this task, except for the one document;
- the fixture is byte-identical and its `resultHash` still reproduces;
- the verifier still reports `MATCH` on the committed receipt;
- the 3,089-test battery, `tsc`, `eslint`, `check:arch` and `check:guards` still pass.

**They do not prove:**

- that any finding in this document is correct — the findings rest on the eight probes and the source
  citations, and a reader who doubts one should re-run the probe named beside it;
- that the proposed contract is implementable as specified — it was validated as a **reference
  implementation against synthetic fixtures**, which proves control flow, not that any real pool is
  supported or any artifact authentic;
- that the arithmetic is economically right. **A green battery is not economic validation.**

### 13.5 Self-corrections made before delivery

| # | defect | how it was caught | correction |
|---|---|---|---|
| **S1** | the pin-set probe used `require()` inside an ESM module and crashed at §6 | the run exited non-zero | replaced with a dynamic `import`; the fixture integrity check then passed |
| **S2** | the reference `classify()` had **19** rules; case C10 (`programDataHash: null`) returned `verified-supported` — F4 was described in prose but absent from the control flow | the 30-case run reported `passed 29 / failed 1` | rule R17c added; run went to 30/30. Recorded in §4.7 because it is the same defect class as Phase 3.8. |
| **S3** | §2.2's first draft repeated Phase 3.9's claim that "pin sets cannot close Audit A" | probe 4 measured that a **full-receipt** pin does differ | §2.2 now distinguishes the `resultHash` pin (fails) from the full-receipt pin (works), and explains why both are needed |
| **S4** | an early draft placed `authorization` inside `SimParams`, following Phase 3.8 | probe 1 measured that `clampParams` drops it | §3.2 relocates it to a sibling key and documents the trap |
| **S5** | the document said "20 rules" in four places while §4.4 defines **28** | `p310-9-doc-audit.mjs` §S8 counted the table rows and compared them to the prose | all four occurrences corrected to 28; §S8 now re-derives the count from the table on every run |
| **S6** | §14 carried the heading "**Why not READY FOR IMPLEMENTATION.**", which states the forbidden verdict string | `p310-9-doc-audit.mjs` §S7 flagged an unnegated occurrence | reworded to "Why this is not READY FOR IMPLEMENTATION"; §S7 now only counts *unnegated* occurrences |
| **S7** | the doc-audit probe's rule-id regex matched zero references (backtick-only), so "every rule is defined" passed vacuously | the probe printed `rule ids referenced 0` against 28 defined | regex widened to word-boundary tokens; it now finds 28 of 28 |

S2 is the substantive one: it is the exact failure this phase exists to prevent — a guarantee asserted in
prose and missing from the code path — reproduced in the author's own draft and caught only because the
test suite was adversarial. S5–S7 are the document-level version of the same failure: a count and a
verdict string asserted instead of derived. Both are now derived from the file on every run.

---

## 14. Readiness verdict

> ## **READY FOR INDEPENDENT REVIEW**

**Not ready for implementation. Nothing in this document is approved.**

**Why READY FOR INDEPENDENT REVIEW.** All four Phase 3.9 guarantees now have a specific, falsifiable
mechanism, and each mechanism was measured where measurement was possible:

- **Audit A** is closed by a **type split plus a full-receipt pin set**, and §2.2 measures that the full pin
  distinguishes what the `resultHash` pin could not. The residual case (X15) is stated, not hidden.
- **Audit B** is closed to the limit of what a committed file can achieve: K3 catches **7 of 7** forgeries at
  zero hash cost (Phase 3.9), and §7.2 states in four rows that authenticity is **not** among the claims.
- **Audit C** is closed by **28 rules**, validated by a reference implementation that refuses **30 of 30**
  Phase 3.9 cases, including the `TypeError`. §4.7 records that one rule was missing from the first draft.
- **Audit D** is closed by per-kind maximum age, strict parsing, F4, and the three-state separation — and by
  the `asOf` change that keeps replay deterministic (§5.1), which Phase 3.9 did not identify.

**Why this is not READY FOR IMPLEMENTATION.** Three things are missing that no document can supply:

1. **No registry and no evidence artifacts exist** (`measured`). Every pool is `unresolved`. The contract has
   been tested against synthetic fixtures, never against a real chain observation.
2. **No memo exists** (`stamp.mjs` never run), so L4 — the only link a committer cannot forge — is absent.
3. **The default age limits (U5) are proposed without justification**, and U4 (canonicalizer) and U9
   (signing) are open decisions an independent reviewer should rule on.

**What an independent reviewer should try to break.** In priority order: (1) the full-receipt pin — construct
a receipt that is neither in the pin set nor carries an authorization and see whether it verifies; (2) R8 —
an artifact whose `request.address` matches but whose `response` was swapped; (3) the `asOf` determinism
claim — classify the same registry at two instants and check the replay verdict does not move; (4) §4.7 —
find a guarantee asserted in prose that has no rule id in §4.4.

**What this verdict is not.** It is not approval. It is not a claim that the engineering is complete. It is
the statement that the four guarantees Phase 3.9 found broken now have mechanisms that a reviewer can
falsify, that every mechanism is labelled, and that the three things still missing are named rather than
assumed.
