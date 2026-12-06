# Decision package — Phase 3.11: independent adversarial review of Phase 3.10

**Status:** INDEPENDENT REVIEW. This document is the only artefact this phase creates. No application
source, configuration, snapshot, fixture, receipt, baseline or formula was modified. `config.version` and
`engineVersion` remain `1.0.0`. `scripts/stamp.mjs` was not run. No commit was created. Nothing was deployed
and no video was produced. Phase 3.10 was **not** implemented, and **no decision is marked APPROVED**.

**Date:** 2026-12-06. **HEAD before:** `78600d8967594238add50a3a92d3796c5d6064ac`. **HEAD after:**
`78600d8967594238add50a3a92d3796c5d6064ac` — unchanged.

**Subject.** `docs/decision-package-phase3-10-authorization-evidence-redesign.md` (66,849 bytes, 15 sections,
28 rules, 35 acceptance tests).

**Method.** Phase 3.10 was read in full as the **subject** of review, not as evidence. Every structural claim
was re-derived from source. Fourteen read-only probes were written **outside the repository**
(`D:\Hackathon Project\p311-*.mjs`). Three of them import the *author's own* reference classifier from
`p310-5-classify.mjs` rather than re-implementing it, so the attacks are against the delivered artefact and
not against my reading of it.

**The distinction this review keeps.** Phase 3.10 is a design document. A design can be **internally
contradictory** (two requirements that cannot both hold), **under-specified** (a guarantee with no mechanism),
or **wrong about the codebase** (a claim that source contradicts). All three kinds were found. None of them
are "the design would be insecure once implemented" — that question cannot be answered before implementation.
This review is careful not to blur those.

---

## 0. Executive verdict

> ## **NOT READY FOR RATIFICATION**

Phase 3.10's headline finding is real and important, its central relocation decision is correct, and its
refusal of the A5 pools is the right outcome. **But the contract cannot be ratified as written**, for four
independent reasons, each measured:

1. **Its two core issuance requirements contradict each other** (Finding C1). Amendment A2 makes
   `buildReceipt` refuse an absent authorization; the legacy policy H2 requires `buildReceipt` to recompute a
   legacy receipt *with no authorization*. Both cannot hold. T-A1 and T-A2 cannot both pass.
2. **The relocation it proposes is only half-complete** (Finding C2). Phase 3.10 correctly discovers that
   `clampParams` silently drops new `SimParams` fields — then proposes a placement that runs into the *same
   class of defect* one layer later, in `buildReceipt`'s own fixed return literal. A v2 receipt built to this
   design would be **unverifiable**, not merely unauthenticated.
3. **The freshness contract is defeated by two fields the contract itself defines** (Findings C3, C4).
   Swapping `entry.evidenceKind` to a kind with a `null` age limit makes six-year-old evidence permanently
   fresh; rewriting `entry.observedAt` makes the age computation ignore the artifact's real timestamp. Neither
   is caught by any of the 28 rules.
4. **The evidence contract cannot distinguish a real chain observation from a fabricated file** (Finding H1).
   This is *admitted* in §7.2 and then contradicted by §9.2, which lists X1–X13 as "refused". Measured: a
   fully fabricated artifact passes every rule.

The verdict is **NOT READY FOR RATIFICATION**, not **INSUFFICIENT EVIDENCE**, because the findings are
positive measurements — each is a reproduced behaviour with a probe, not an absence of proof. The document is
reviewable; it is the *contract* that is not yet sound.

### 0.1 What Phase 3.10 got right, and this review confirms

Stated first, because a review that only lists defects misrepresents the artefact.

| claim | status after independent measurement |
|---|---|
| `clampParams` silently drops new `SimParams` fields | **confirmed** — reproduced with the author's own method (probe 1) |
| the authorization must not live inside `SimParams` | **confirmed**, and the reasoning is sound |
| a full-receipt pin differs where a `resultHash` pin does not | **confirmed** — `2ab9f65e…` vs `a4e37686…` reproduced exactly |
| the fixture's full-receipt pin is `sha256:2ab9f65e…5983074` | **confirmed** byte for byte |
| strict ISO8601 parsing rejects `2026-02-30` where `Date.parse` normalises it | **confirmed** |
| string comparison of expiries has two silent failure modes | **confirmed** |
| Anchor discriminators re-derive to the stated values | **confirmed** (`PoolState f7ede3f5d7c3de46`, `Whirlpool 3f95d10ce1806309`, `Pool f19a6d0411b16dbc`, `LbPair 210b3162b565b10d`) |
| the discriminator alone is ambiguous across programs | **confirmed** — it omits the program id by construction |
| the browser has no RPC path (0 `@solana/*` imports) | **confirmed** — 0 of 201 app files |
| `simulate()` reads neither `now` nor `resultId` | **confirmed** — 0 occurrences in the function body |
| the engine forces `cp` for an `unknown` pool type (A5) | **confirmed** end to end, `ilUsd -57.240881664131216` |
| refusing the A5 pools is the correct outcome | **confirmed as a judgement**, and it is the right one |

The document's central insight — *rejecting evidence needs no decoder, because owner/space/discriminator are
byte operations* — is correct, and it is the most useful thing in the package.

---

## 1. Findings, ranked

Severity is about **whether the contract can be ratified and implemented as written**, not about exploit
difficulty. A design contradiction is Critical even if no attacker is involved, because it makes the
implementation ambiguous.

| # | finding | severity | one-line impact |
|---|---|---|---|
| **C1** | Amendment A2 and legacy policy H2 are mutually exclusive | **Critical** | the two headline requirements cannot both be implemented |
| **C2** | `buildReceipt`'s return literal drops `authorization` and `schema`; the relocation is incomplete | **Critical** | a v2 receipt built to this design is unverifiable |
| **C3** | `entry.evidenceKind` is unconstrained and keys the age limit | **Critical** | six-year-old evidence becomes permanently fresh |
| **C4** | `entry.observedAt` is never compared to `evidence.observedAt` | **Critical** | freshness is computed from an unchecked restatement |
| **H1** | the 28 rules compare registry fields to other registry fields | **High** | a fabricated artifact passes; §9.2 overclaims "refused" |
| **H2** | `verified-unsupported` still yields an `Authorization`, and T-A5 gates only `unresolved` | **High** | an unsupported pool can be issued a receipt |
| **H3** | `family` is not constrained to its declared union | **High** | `family: "unknown"` reaches `verified-supported` — the A5 condition |
| **H4** | absent `modelAvailable` defaults to *supported* | **High** | fail-open; brief requires missing ≠ false |
| **H5** | `asOf` is an unbound parameter with no trusted-clock requirement | **High** | a new issuance can be authorized on stale evidence |
| **H6** | `simulate()` has no refusal channel; §11 step 3 is not "none" hash effect | **High** | the binding cannot be implemented as one step |
| **M1** | H5 (schema downgrade) is not a defence; H3's pin set is the only one, and it is unprotected | **Medium** | downgrade succeeds structurally for any unpinned receipt |
| **M2** | the pin set is bypassable by construction (X15) and §2.2 leaves it there | **Medium** | known residual, but the fence has a gate in it |
| **M3** | `programDataHash` value is never read; R17c only checks non-null | **Medium** | F4 detects only a human remembering to null it |
| **M4** | supersession cycle detection is asserted but absent | **Medium** | §5.6's build-time failure does not exist |
| **M5** | R15 makes the layout key globally unique per program, not per mechanism | **Medium** | two pools on one program collide |
| **M6** | three refusal ids are shared by multiple rules | **Medium** | a reader/test cannot tell which rule fired |
| **M7** | `digestOf(artifact)` throws on malformed input, contradicting "never throws" | **Medium** | the claim holds only for self-built objects |
| **L1** | "12 `simulate()` call sites" is stale; measured 10 | **Low** | an un-remeasured inherited figure |
| **L2** | §4.8's schema example puts `artifactDigest` inside the artifact; the prose says it is outside | **Low** | the field an implementer copies first is wrong |
| **L3** | T-A4 means two different things in §2.5 and §10.1 | **Low** | a test id with two definitions |
| **L4** | §11.4 and §6.5 cross-references do not resolve | **Low** | dangling references |
| **L5** | the expiry boundary (`<=` vs `<`) is unspecified | **Low** | two implementers differ by one instant |
| **L6** | §7.4's UI-safety claim holds only *because* of the relocation, and does not say so | **Low** | reads as an independent finding; it is not |

---

## 2. Evidence for every finding

Each finding states: exact reference, reproducible probe, expected vs actual, impact, recommended correction.

### C1 — Amendment A2 and legacy policy H2 are mutually exclusive

**References.** Phase 3.10 §2.3 item 1 (`buildReceipt refuses an absent authorization`, amendment A2);
§2.4 A-2; §6.1 H2/H3; §10.1 T-A1 and T-A2.

**Source.** `application/build-receipt.ts:60` is the only definition of the `resultHash` payload. It has
**four** call sites, not two:

| site | role | must supply authorization? |
|---|---|---|
| `application/run-simulation.ts:64` | issuance | yes |
| `app/src/pages/judge-lab/check-hash.ts:88` | issuance (fixed probe receipt) | yes |
| `application/verify-result.ts:74` | **legacy recompute** | **no** |
| `scripts/verify.mjs:223` | **legacy recompute** | **no** |

**Probe.** `p311-1-buildreceipt-contradiction.mjs`.

**Expected vs actual.**

```
buildReceipt(no authorization) -> sha256:c7ade67e…bbd5b2
equals fixture resultHash?       true
v2 payload hash                sha256:900b8b2a…920106
legacy receipt recomputed with v2 = sha256:900b8b2a…920106
still matches the fixture?         false
```

**Impact.** If `buildReceipt` refuses an absent authorization, the two legacy recompute sites cannot call it,
and `verifyResult` — the function `npm run verify` runs — can no longer verify the committed fixture. If
instead it always adds `schema` + `authorization`, the fixture reports `MISMATCH`. **There is no single
behaviour of `buildReceipt` that satisfies both A2 and H2.** T-A1 ("a call with no authorization must throw")
and T-A2 ("verify the fixture → `isMatch: true`") cannot both pass, and the document presents both as
requirements.

**Recommended correction.** Split the function explicitly: `buildIssuanceReceipt` (authorization required,
v2 payload) and `recomputeLegacyReceipt` (no authorization, legacy payload). State that H2 routes through the
second, and that A2 applies only to the first. Add a test that both entry points exist and that neither can
reach the other's payload shape.

---

### C2 — `buildReceipt`'s return literal drops `authorization` and `schema`

**References.** Phase 3.10 §3.1 (payload placement), §3.3 (`schema: "receipt/v2"` inside the hash), §4.8
(artifact schema), §11 step 4.

**Source.** `application/build-receipt.ts:68-77` returns a **fixed eight-field literal** — the same shape of
defect Phase 3.10 discovered in `clampParams`:

```
68:   return {
69:     resultId: input.resultId,
70:     engineVersion: input.engineVersion,
71:     snapshotHash: input.snapshotHash,
72:     pool: input.pool,
73:     date: input.date,
74:     params: input.params,
75:     resultHash,
76:     createdAt: input.createdAt,
77:   };
```

**Probe.** `p311-11-buildreceipt-return-trap.mjs`.

**Expected vs actual.**

```
keys on the returned receipt: resultId, engineVersion, snapshotHash, pool, date, params, resultHash, createdAt
authorization present?        false
=> DROPPED (silently)
correct v2 resultHash          sha256:900b8b2a…920106
what buildReceipt returns today sha256:c7ade67e…bbd5b2
equal?                         false
```

**Impact.** Phase 3.10 fixes the *hash* half of the trap and leaves the *return* half. A `schema` and
`authorization` that are inside the hashed payload but absent from the returned object produce a receipt whose
JSON cannot be used to reconstruct the payload. The verifier would rebuild the **legacy** shape, and a v2
receipt would verify against the legacy shape — which is precisely the downgrade H5 exists to prevent. The v2
receipt is **unverifiable**, which is worse than unauthenticated.

**Recommended correction.** State explicitly that step 4 changes four coordinated things: `BuildReceiptInput`,
the return literal, the `Receipt` type, and `describeReceiptProblems` in `scripts/verify.mjs` (which today
validates eight fixed fields at `:1` and would accept an authorization-less receipt without comment). Add a
round-trip test: build a v2 receipt, serialise it, re-read it, re-derive the payload, and require the hash to
match.

---

### C3 — `entry.evidenceKind` is unconstrained and keys the age limit

**References.** Phase 3.10 §5.2 ("`maxEvidenceAgeDays` per evidence kind"), R4b.

**Source (the author's own reference implementation).** `p310-5-classify.mjs`, inside `classify()`:

```
const kind = entry.evidenceKind;
const maxAge = registry.maxEvidenceAgeDays[kind];
```

`evidence.kind` is never compared to `entry.evidenceKind`.

**Probe.** `p311-3-freshness-attacks.mjs` (case F2).

**Expected vs actual.**

```
honest entry, 2020 evidence, asOf 2026        -> unresolved (stale-evidence)
entry.evidenceKind='account-layout'           -> verified-supported
```

The artifact and the evidence record both say `kind: "pool-selector"` with 2020 bytes. The entry claims
`"account-layout"`, whose proposed limit is `null` — no age limit. The 2020 evidence is now permanently fresh.

**Impact.** This is the `expiresAt: null` defect Phase 3.10 claims to close, re-entering through a type
label. §5.2's per-kind table is the mechanism, and the mechanism is keyed on a field no rule validates.

**Recommended correction.** Add a rule `R4c`: `entry.evidenceKind === evidence.kind`, and derive the age limit
from `evidence.kind` (the record that owns the bytes), not from the entry. Alternatively, remove
`entry.evidenceKind` entirely and read the kind from the evidence record.

---

### C4 — `entry.observedAt` is never compared to `evidence.observedAt`

**References.** Phase 3.10 §5.2 ("`observedAt` — pool entry **and** evidence record"), R3a/R4b.

**Probe.** `p311-3-freshness-attacks.mjs` (case F3).

**Expected vs actual.**

```
artifact and evidence record say observedAt = 2020-01-01
entry.observedAt = 2026-12-05
asOf = 2026-12-06
-> verified-supported
```

The age is computed from `entry.observedAt`, which the committer writes freely. The artifact's own
`observedAt` — the one recorded when the bytes were read — is never consulted.

**Impact.** The timestamp that governs freshness is a **restatement** of the evidence, not the evidence. Two
copies of one fact, one of which is unchecked, is the same defect class as C3.

**Recommended correction.** Add `R3c`: `entry.observedAt === evidence.observedAt`, or compute age from
`evidence.observedAt` and treat the entry field as a cache that must agree. A disagreement should be its own
refusal id (`timestamp-disagreement`) so it is not confused with staleness.

---

### H1 — the 28 rules compare registry fields to other registry fields

**References.** Phase 3.10 §4.4 (R7–R13), §9.2 (X1–X13 "refused"), §7.2 (the honest statement).

**Probe.** `p311-2-evidence-binding.mjs`, attacking the author's own `classify()`.

**Expected vs actual.**

| attack | expected | actual |
|---|---|---|
| A. entire artifact fabricated, self-consistent | refused | **`verified-supported`** |
| B. `request.address` correct, response invented | refused | **`verified-supported`** |
| C. artifact for a different pool, digest updated | refused | `unresolved (evidence-pool-mismatch)` ✓ |
| D. `request.address` matches, response from another program | refused | `unresolved (program-mismatch)` ✓ |
| E. PancakeSwap program relabelled as Raydium CLMM | refused | **`verified-supported`** |

**The brief specifically asked** whether "a matching `request.address` can be paired with a substituted RPC
response". Answer: **yes** — case B. R8 checks only that `request.address` equals `entry.poolAddress`. Nothing
checks that the `response` corresponds to that request beyond the fields the attacker also controls.

**Impact.** R7 proves the artifact has not changed *since the registry recorded it*. The digest lives in the
same registry the attacker writes. So R7 is a consistency check between two files one committer controls. §7.2
says this correctly ("**Not achievable by any hash:** that the registry entry is *correct about the chain*").
§9.2 then lists X1–X13 as refused with rule ids, which reads as provenance. **The document contradicts
itself**, and the contradiction is in the direction of overclaiming.

**Recommended correction.** Two things, both cheap. First, restate §9.2's column as "refused *for a caller who
cannot write the registry*", and add an explicit row for "caller who can write the registry: **no rule
catches this**". Second, if provenance is wanted, it must come from outside the registry — a signed
observation, or a memo over the artifact digest. Phase 3.10 lists that as U9 ("unresolved") but does not say
that U9 is what makes §9.2's table conditional.

---

### H2 — `verified-unsupported` still yields an `Authorization`

**References.** Phase 3.10 §3.4 (the diagram: `verified-unsupported ──▶ Authorization`), §4.5 (the union
gives it an `authorization`), §10.1 T-A5 (refuses only `unresolved`).

**Probe.** `p311-5-isolated-family.mjs` (case I2).

**Expected vs actual.** `modelAvailable: false` → `verified-unsupported`, carrying an `Authorization`. T-A5
refuses only `state === "unresolved"`. Nothing in §2.3, §3 or §10.1 stops a `verified-unsupported` pool from
being issued a receipt.

**Impact.** The brief's requirement E — "no unsupported pool can produce IL-derived results or receipts" — is
not met. Measured today, an `unknown`-mechanism pool already produces `ilUsd -57.240881664131216` and
`netVsHodlUsd 1672.80772329255` (probe 6, E2).

**Recommended correction.** Either (a) `verified-unsupported` returns **no** `Authorization`, and the
distinction is that the reason is `model-not-implemented` rather than `evidence-missing`; or (b) T-A5 becomes
"refuses anything that is not `verified-supported`". Option (a) is better because it keeps the three states
distinguishable while closing the issuance path.

---

### H3 — `family` is not constrained to its declared union

**References.** Phase 3.10 §3.1 (`family: "clmm" | "cp" | "dlmm" | "unknown"`), R14.

**Source.** R14 checks only `typeof mechanism.family === "string"`.

**Probe.** `p311-5-isolated-family.mjs` (case I1, isolated with `snapshot.type = "unknown"` so R17a does not
mask it).

**Expected vs actual.**

```
family="clmm"     -> verified-supported
family="cp"       -> verified-supported
family="dlmm"     -> verified-supported
family="unknown"  -> verified-supported
family="banana"   -> verified-supported
family="CLMM"     -> verified-supported
family=""         -> verified-supported
family="concentrated" -> verified-supported
```

**Impact.** The declared union is documentation, not enforcement. Most seriously, `family: "unknown"` reaching
`verified-supported` is the A5 condition the whole phase exists to prevent, expressed as a registry value.

**Recommended correction.** R14 must whitelist the union and refuse anything else with
`mechanism-family-invalid`. A closed union in TypeScript does not help here: the registry is JSON read at
runtime, so the check must be a runtime membership test.

---

### H4 — absent `modelAvailable` defaults to *supported*

**References.** Phase 3.10 R18, §4.4.

**Source.** `if (capability.modelAvailable === false) return verified("verified-unsupported"); return verified("verified-supported");`

**Probe.** `p311-5-isolated-family.mjs` (case I4).

**Expected vs actual.** Deleting the `modelAvailable` key entirely still yields `verified-supported`.

**Impact.** Fail-open. The brief explicitly requires that "missing capability records must be distinguished
from explicit `modelAvailable: false`". R16a distinguishes a missing *record*; nothing distinguishes a missing
*field*. An omitted key means "supported".

**Recommended correction.** R18 must be `modelAvailable === true ⇒ supported`, `=== false ⇒ unsupported`,
anything else ⇒ `unresolved (capability-malformed)`.

---

### H5 — `asOf` is an unbound parameter

**References.** Phase 3.10 §5.1 ("classify `asOf` a recorded instant"), §5.2 (`classifiedAsOf`).

**Probe.** `p311-3-freshness-attacks.mjs` (case F1).

**Expected vs actual.** With 2020 evidence and `asOf = "2020-01-02T00:00:00Z"`, classification is
`verified-supported`. A simulation can therefore be issued *today* on six-year-old evidence by supplying an
old `asOf`.

**Impact.** §5.1 correctly solves the *replay* determinism problem by pinning `asOf` inside the receipt. It
does not say what the *issuance* path must use, or that it must be a trusted clock. The two computations are
named but only one is constrained.

**Recommended correction.** State that the issuance path calls `classify(pool, clock.now())` where `clock` is
an injected dependency, and that `classifiedAsOf` must equal the injected now within a stated tolerance. Add
a test: issuance with an `asOf` older than the newest artifact is refused with `stale-asof`.

---

### H6 — `simulate()` has no refusal channel; §11 step 3 is not "none"

**References.** Phase 3.10 §8.3 ("the engine must refuse"), §11 step 3 ("hash effect: none").

**Source.** `core/engine/simulate.ts:57` — `export function simulate(input: SimulateInput): SimulateOutput`.
There is no union, no throw, and no `refused` field.

**Probe.** `p311-6-engine-binding.mjs` (E1).

**Impact.** A refusal requires either a throw (changing all 10 production call sites) or a new return type
(changing all 10 plus every test that reads `output.summary`). §11 step 3 describes this as a single step with
"none" hash effect; it is a wide, non-local change, and calling it "none" understates the migration.

**Recommended correction.** Either scope the binding to `runSimulation` (before `simulate` is called), keeping
`simulate` pure and total — which is architecturally cleaner and preserves the "pure by construction"
property the file documents — or state explicitly that step 3 changes the engine's return type and enumerate
the call sites.

---

### M1 — H5 is not a defence; H3 is, and it is unprotected

**References.** Phase 3.10 §6.1 H1/H3/H5, §6.3.

**Probe.** `p311-7-pinset-downgrade.mjs` (G1, G3).

**Expected vs actual.** H5 says a v2 receipt with `schema` but no authorization is malformed. An attacker
deletes **both** `schema` and `authorization`, so H5's precondition is false; H1 then classifies the receipt
as legacy. Only H3 (the pin set) rejects it, and H3 is a whitelist.

```
downgraded full-receipt pin    sha256:2ab9f65e…5983074
pin in the committed set?      true
```

That particular downgrade reproduces the fixture exactly, so it is caught. For **any** receipt not in the pin
set, the downgrade succeeds structurally and is rejected only by the list.

**Impact.** H5 re-states H1's classification rather than adding a defence. §6.3 calls the pin file "a one-line
commitment today" — true, but it is an operational obligation with no expiry, and nothing protects the file
itself (no digest over `legacy-pins.json`, unlike the registry's `registryHash`). H4 ("append-only and
frozen") is a process rule, not a checkable one.

**Recommended correction.** Add a digest over the pin file to the release process, or include the pin-set
digest in the memo. And restate H5 honestly: it prevents an *accidental* strip, not a deliberate one.

---

### M2 — the pin set is bypassable by construction

**References.** Phase 3.10 §2.2 (X15), §6.

**Probe.** `p311-7-pinset-downgrade.mjs` (G2).

**Expected vs actual.** A fresh issuance that reuses the fixture's own `resultId` **and** `createdAt` produces
the fixture's exact pin:

```
fresh receipt pin  sha256:2ab9f65e…5983074
in the pin set?    true
```

**Impact.** §2.2 states this correctly and honestly ("a pin set is a replay fence, not an issuance gate"). The
problem is that the fence has a gate in it, and §2.2 then moves on. A reader is left with "the pin set closes
Audit A" and X15 as a footnote.

**Recommended correction.** Keep the honest statement, and add the sentence §2.2 is missing: *a pin set cannot
close Audit A on its own; the type split is the closure, and the pin set only limits the blast radius of
replays.* This is close to what §1.3's "Inferred" paragraph says, but that paragraph is about Phase 3.9's
reasoning, not about the residual risk.

---

### M3 — `programDataHash`'s value is never read

**References.** Phase 3.10 §5.4 (F4), R17c.

**Probe.** `p311-9-architecture.mjs` (H5).

**Source.** R17c checks `programs[id]` exists and `programDataHash` is non-null. It does **not** check that the
hash matches any committed artifact, that `program.programId` equals the registry key, or that the hash was
ever re-derived.

**Impact.** F4 detects only the case where a human remembers to set the field to `null` after an upgrade. An
upgrade that does not null it is invisible — which is the exact defect §5.4 says F4 fixes. The value is a
placeholder that proves nothing.

**Recommended correction.** Add a program-deployment evidence artifact (kind `program-deployment`) and a rule
that re-derives the program's data hash from it, comparing to the registry value. Until then, state that F4
is a **reminder**, not a check.

---

### M4 — supersession cycle detection is asserted but absent

**References.** Phase 3.10 §5.6 ("a cycle is a build-time failure").

**Probe.** `p311-9-architecture.mjs`.

**Expected vs actual.** The reference `classify()` checks `supersededBy !== null` on the one record it reads.
It never follows the chain, so it cannot detect a cycle. No cycle check exists in the 28 rules, the 35 tests,
or the document's described build-time validator.

**Impact.** §5.6 describes a mechanism that is not specified anywhere else. "Build-time failure" names no
file, no function, and no test.

**Recommended correction.** Either add the validator to §11 as a concrete step with a named location and a
test, or downgrade §5.6 to a stated operational procedure.

---

### M5 — R15 makes the layout key globally unique per program, not per mechanism

**References.** Phase 3.10 §4.3 ("the key identifies a mechanism"), R15.

**Probe.** `p311-4-rule-interactions.mjs` (I7).

**Expected vs actual.** R15 requires exactly one mechanism to claim `entry.layoutKey`. But the key is
`programId:space:discriminator` — two Raydium CLMM pools share it **by construction**. Adding a second
mechanism on the same layout makes both pools unresolved.

**Impact.** The composite key identifies a *program + account shape*, not a mechanism. §4.3's claim is
slightly wrong, and R15's uniqueness requirement therefore forbids a legitimate configuration (many pools,
one program). This is not an exploit; it is a modelling error that would surface the moment a second pool on
the same program is registered.

**Recommended correction.** Separate the two concepts: `layoutKey` identifies the account shape (many pools
share it), and the *mechanism* is `(layoutKey, mechanismId)`. R15 should require that the entry's
`mechanismId` is consistent with its `layoutKey` via the mechanism record, not that only one mechanism may
name the layout.

---

### M6 — three refusal ids are shared by multiple rules

**References.** Phase 3.10 §4.4 ("the id is the reason string a reader sees").

**Probe.** `p311-8-prose-vs-code.mjs`.

**Expected vs actual.**

```
invalid-timestamp  <- R3a, R3b
stale-evidence     <- R4a, R4b
artifact-integrity <- R7, R9
```

**Impact.** A reader or a test seeing `artifact-integrity` cannot tell whether the artifact was missing, the
digest mismatched, or the response had no `owner`. §4.4's stated purpose — a stable, testable reason id — is
partly defeated. Note the reference implementation emits **30** distinct ids for 28 rules, and one of them
(`unresolved`) is not in the table at all.

**Recommended correction.** Either make every refusal id unique per rule, or make the refusal carry
`{rule, reason}` separately so `rule` is the testable discriminator and `reason` is the human string.

---

### M7 — `digestOf(artifact)` throws on malformed input

**References.** Phase 3.10 §4.5 ("refusals are values, never exceptions").

**Probe.** `p311-12-schema-canonicalize.mjs` (B).

**Expected vs actual.** `core/hash/canonicalize.ts` throws on `undefined` fields and non-finite numbers:

```
undefined field -> THREW: canonicalize: field "a" is undefined. Use null for an intentional absence
NaN             -> THREW: canonicalize: NaN is not a finite number.
Infinity        -> THREW: canonicalize: Infinity is not a finite number.
```

R7 calls `digestWith(sha256, artifact)` on a file read from disk. A malformed artifact throws rather than
returning a refusal. The reference implementation never hit this because it computes the digest over objects
it built itself and never touches the filesystem (`readFileSync`/`existsSync`/`fs`: **0 occurrences** in the
reference classifier).

**Impact.** The "never throws" claim holds for the 30 synthetic cases and is not established for real files.
Also: `artifact-missing` was tested by pointing at a missing **map key**, not a missing file, so path handling
is entirely unexercised.

**Recommended correction.** Wrap artifact reading and digesting in a guarded boundary that converts a throw
into `unresolved (artifact-unreadable)`. Add a test that a directory named like an artifact, a zero-byte file,
and a file with `undefined`-like JSON each refuse rather than throw.

---

### Low-severity findings

| # | finding | evidence | correction |
|---|---|---|---|
| **L1** | "12 `simulate()` call sites" (§2.3, §7.4) is stale. Measured: **10** production call sites across 9 files, 2 of which mint receipts | `p311-10-callsite-count.mjs` | restate as 10/9/2, or re-measure and cite the probe |
| **L2** | §4.8's example puts `artifactDigest` inside the artifact; the prose says it is outside. A self-referential digest is unfindable | `p311-12-schema-canonicalize.mjs` (A) | delete the field from the example; it is the first line an implementer copies |
| **L3** | T-A4 means "a receipt with a published `resultId` and a different result must fail" in §2.5 and "v2 receipt with `schema` but no authorization is malformed" in §10.1 | `p311-13-crossrefs.mjs` | split into T-A4 and T-A6 |
| **L4** | `§11.4` is cited (§0.2) but §11 has no subsections; `§6.5` is cited (a Phase 3.9 reference) and does not resolve | `p311-13-crossrefs.mjs` | fix both references |
| **L5** | the expiry boundary is unspecified. R4a uses `<=`, so `expiresAt == asOf` is expired — a half-open interval — but the document never states it | `p311-3-freshness-attacks.mjs` (F5) | state the interval explicitly |
| **L6** | §7.4's "the UI cannot inject an authorization" holds only *because* the field is a sibling of `params`. A spread of `params` would carry a field that lived on `SimParams` | `p311-14-ui-boundary.mjs` | say that the claim depends on the relocation, so it is not read as an independent finding |

---

## 3. Assessment of the five required review areas

### A. Issuance and legacy receipt boundary — **FAILS**

| requirement | result |
|---|---|
| construct a new receipt without authorization | **possible today**, and produces the fixture's exact hash `c7ade67e…` (confirmed) |
| the full-receipt pin cannot be bypassed | **it can** — X15, reproduced: a fresh issuance reusing `resultId`+`createdAt` lands in the pin set (M2) |
| legacy schema downgrade and stripping attacks | **H5 does not stop them**; only H3's whitelist does (M1) |
| every receipt issuance entry point, including judge-lab | **judge-lab is an issuance path** (`check-hash.ts:88`) and would produce an **unpinned** legacy-shaped receipt, which H3 then rejects |
| replay and new issuance cannot be confused | **not established** — the type split is the right idea but its implementation contradicts the legacy path (C1, C2) |

### B. Evidence authenticity and binding — **FAILS**

| requirement | result |
|---|---|
| challenge R7–R13 | **3 of 5 attacks pass** (probe 2): fabricated artifact, invented response, relabelled program |
| matching `request.address` + substituted response | **accepted** — the specific case the brief names |
| bound to source, network, pool and program | **bound to other registry fields**, not to a source |
| does the hash prove integrity only? | **yes**, and §7.2 says so — but §9.2 contradicts it |
| `programDataHash` and upgrade verification | **value never read**; R17c checks non-null only (M3) |

### C. Classification correctness — **FAILS**

| requirement | result |
|---|---|
| challenge all 28 rules and their interactions | **6 interaction failures** (probe 4/5): unconstrained family, fail-open capability, unsupported-with-authorization, self-contradictory capability, rule/state collision, per-program layout collision |
| guarantees in prose but missing from control flow | **9 found** (probe 8) — the exact defect §4.7 celebrates fixing |
| ambiguous mechanism layouts | R15 catches it but for the wrong reason and over-broadly (M5) |
| missing / malformed / contradictory capability records | missing record ✓; **missing field ✗**; **contradictory ✗** |
| unsupported / unresolved / supported cannot be confused | **they can** — `verified-unsupported` carries an `Authorization` and T-A5 gates only `unresolved` (H2); the rule id `unresolved` collides with the state name |

### D. Freshness and determinism — **FAILS**

| requirement | result |
|---|---|
| challenge `asOf` / `classifiedAsOf` | **`asOf` is unbound** on the issuance path (H5); the replay claim is sound |
| expiry boundaries | **unspecified** (L5) |
| timezone handling and malformed timestamps | **good** — strict parser confirmed to reject `2026-02-30`, month 13, hour 24, space-separated, offset form, no-zone |
| evidence supersession and refresh failure | supersession is a single non-null check; **cycle detection absent** (M4) |
| replay deterministic *without* allowing stale evidence to authorize new simulations | **the first half holds, the second does not** — pinning `asOf` freezes a favourable verdict forever, and the issuance path has no clock constraint |
| independent assessment of 30-day / 7-day | see below |

**Independent assessment of the proposed age limits.** §5.2 proposes `pool-selector` 30 days,
`pool-metadata` 7 days, `account-layout` and `program-deployment` `null`.

- **`pool-selector` = 30 days.** The risk is real: on Solana an address can be closed and recreated, so an
  observation is a snapshot of identity, not a proof of persistence. But the account can be closed one second
  after observation, so **any finite limit is a policy choice, not a safety property**. 30 days is defensible
  only if the UI says "identity observed within 30 days", never "identity is correct".
- **`pool-metadata` = 7 days.** No rule in R0–R18 reads `pool-metadata` at all. The limit governs a value
  nothing consumes. 7 days is simultaneously too long to call "current" and too short to call "stable".
- **`account-layout` / `program-deployment` = `null`.** These are said to be governed by `programDataHash`
  instead. But R17c only checks non-null and never reads the value (M3), so "no age limit, governed by the
  hash" is a chain with a missing link.

**Conclusion:** the two limits that exist bound a value with no consumer and a policy-only basis; the two that
are `null` rely on a hash no rule checks. The numbers are not *wrong* so much as **unconnected** to the rules
that would make them meaningful. A reviewer should not ratify specific day counts before the rules that use
them are settled.

### E. Engine binding and economic safety — **PARTIAL**

| requirement | result |
|---|---|
| authorization actually reaches the engine | **not today** — `SimulateInput` has no field, and `simulate()` ignores extra `params.authorization` (confirmed) |
| the engine cannot silently substitute CP for CLMM | **it can today**; the proposed binding *would* catch family/model disagreement (confirmed by construction) |
| DLMM refused while no DLMM model exists | **would be refused** at the engine — but classification says `verified-supported` for `family: "dlmm"` (I3), so the two layers disagree |
| output model identity matches the authorized family | the comparison is implementable; `simulate()` has **no refusal channel** (H6) |
| no unsupported pool can produce IL-derived results or receipts | **fails** — an `unknown` pool already produces `ilUsd -57.240881664131216` and 8 IL-derived fields; `verified-unsupported` can be issued (H2) |

**The honest limit on the binding.** The binding compares `authorization.family` (from the registry) to the
selected model (from `pool.type` + `params.model`). That catches a *contradiction between claims*. It cannot
catch a registry that says `clmm` about a pool that is actually DLMM, because the only authority on the pool's
true family is the registry itself. Phase 3.10 is right that this is out of scope (U7), and right that
refusing is better than running a naive curve. But §8.4's "the engine runs the authorized family" overstates
what a two-claim comparison can establish.

### F. Architecture and migration — **PARTIAL**

| requirement | result |
|---|---|
| all receipt producers and verifiers | **4 `buildReceipt` sites** (2 issuance, 2 legacy recompute), **1 `verifyResult` caller**, **10 `simulate()` sites**. §2.3 says 12; measured 10 (L1) |
| compatibility with the fixture and historical receipts | **the fixture still verifies `MATCH`** and remains byte-identical `bc8c43a6…`; but A2 as written breaks the path that verifies it (C1) |
| hash/version migration risks | the document correctly says `engineVersion` must not be bumped (measured: it would move `result`'s embedded version). It does **not** identify that `schema` must also be added to the return literal and the receipt type (C2) |
| the migration sequence is technically feasible | **no, as ordered** — step 4 breaks the two legacy recompute sites before step 6 introduces the pin file that would authorise them; the split must land in step 4 (G4) |
| missing acceptance tests | see below |

**Missing acceptance tests.** The 35 proposed tests omit every finding above. Specifically absent:

- a test that `entry.evidenceKind` must equal `evidence.kind` (C3)
- a test that `entry.observedAt` must equal `evidence.observedAt` (C4)
- a test that a fabricated artifact with a self-consistent digest is **not** treated as provenance (H1)
- a test that `verified-unsupported` cannot be issued (H2)
- a test that `family` outside the union is refused (H3)
- a test that an absent `modelAvailable` is not treated as supported (H4)
- a test that issuance uses a trusted clock (H5)
- a test that `buildReceipt` round-trips through JSON for a v2 receipt (C2)
- a test that both `buildReceipt` entry points exist and are not interchangeable (C1)

---

## 4. Claims that could not be independently verified

Listed so the boundary of this review is explicit. None of these are findings; they are things a reviewer
cannot settle from the repository.

| # | claim | why not verifiable here |
|---|---|---|
| **V1** | that `data/registry/` will contain correct mechanism data for any of the 7 programs | the directory does not exist. `Test-Path` is `False` for `data/registry`, `data/evidence`, `data/receipts` |
| **V2** | that any real pool can reach `verified-supported` | no artifact exists to classify. Every measurement in this review used synthetic fixtures |
| **V3** | that the Anchor discriminators correspond to live on-chain accounts | the values re-derive correctly from `sha256("account:<Name>")[:8]`, but no RPC was called (read-only, and the browser has no RPC path) |
| **V4** | that the layout spaces (e.g. 1544 for `PoolState`) are correct | taken from Phase 3.10's example; no on-chain account was read. A wrong `space` would make R12 reject every real artifact |
| **V5** | that a Solana memo can be written for every receipt at acceptable cost | `stamp.mjs` was not run (prohibited), and U8 is unresolved |
| **V6** | that the registry canonicalization matches Phase 3.9's K3 measurement | U4 is unresolved. This review used `core/hash/canonicalize.ts` for its own digests, but K3's "7 of 7" figure was not re-measured |
| **V7** | economic validity of any figure | out of scope and impossible: a green battery proves reproducibility, never correctness. The 15.07× / 15.59× IL ratios are model-sensitivity numbers, not DLMM losses |
| **V8** | that the proposed 30/7-day limits are operationally achievable | requires a refresh cadence that does not exist. §5.7's "re-run the recorded request" has no owner, because the browser cannot reach an RPC and no script does it |
| **V9** | that `programDataHash` values could be obtained | no program-deployment artifact exists, and no rule reads the value (M3) |

**What this review *does* establish:** every finding in §1 and §2 is a reproduced behaviour or a source
citation, not an inference. The probes are outside the repository and re-runnable. Where a finding depends on
the author's own reference implementation, the probe imports that implementation rather than paraphrasing it.

---

## 5. Conditions that must be met before ratification

Ordered by dependency. Ratification means "the design is sound enough to implement"; it does not mean the
implementation is approved.

### Blocking (Critical — ratification impossible without these)

1. **Resolve C1.** Split `buildReceipt` into an issuance entry point and a legacy-recompute entry point.
   State which of the four call sites uses which. Restate T-A1 and T-A2 so they are not contradictory.
2. **Resolve C2.** Specify that the v2 change touches four artefacts: `BuildReceiptInput`, the return literal
   (`build-receipt.ts:68-77`), the `Receipt` type, and `describeReceiptProblems` (`scripts/verify.mjs`). Add a
   JSON round-trip test for a v2 receipt.
3. **Resolve C3.** Add a rule binding `entry.evidenceKind` to `evidence.kind`, and derive the age limit from
   the record that owns the bytes.
4. **Resolve C4.** Add a rule binding `entry.observedAt` to `evidence.observedAt`, with a distinct refusal id
   for disagreement.

### Blocking (High — the contract's stated guarantees do not hold without these)

5. **Resolve H1.** Restate §9.2 as conditional on "a caller who cannot write the registry", and add the
   explicit row for one who can. State that provenance requires an out-of-registry signature or memo (U9), and
   that until then the contract establishes consistency only.
6. **Resolve H2.** `verified-unsupported` must not yield an `Authorization`, or T-A5 must refuse anything
   other than `verified-supported`.
7. **Resolve H3.** R14 must whitelist the family union at runtime.
8. **Resolve H4.** R18 must be fail-closed: only `modelAvailable === true` yields `verified-supported`.
9. **Resolve H5.** Specify the issuance path's clock dependency and add a `stale-asof` refusal.
10. **Resolve H6.** Either scope the binding to `runSimulation` (recommended, keeps `simulate` total) or
    enumerate the return-type change and its 10 call sites in §11 step 3.

### Required before ratification (Medium)

11. **M1/M2.** Restate H5 as preventing accidental stripping only, and state plainly that the pin set limits
    replay blast radius but does not close Audit A. Protect the pin file with a digest.
12. **M3.** Either add a program-deployment artifact and a rule that reads the hash's value, or label F4 a
    reminder rather than a check.
13. **M4.** Give §5.6's cycle validator a named location and a test, or downgrade it to a procedure.
14. **M5.** Separate "account layout" from "mechanism"; fix R15 so two pools on one program do not collide.
15. **M6.** Make refusal ids unique per rule, or split `{rule, reason}`.
16. **M7.** Wrap artifact read+digest so malformed input refuses rather than throws; add file-level tests.

### Required before ratification (Low)

17. **L1–L6.** Fix the call-site count, the §4.8 example, the duplicated T-A4, the two dangling
    cross-references, state the expiry interval, and qualify §7.4's UI claim.

### Before implementation (not ratification)

18. A named owner and procedure for evidence refresh, since the browser cannot reach an RPC (§5.7, V8).
19. A decision on U5 (the day counts) after the rules that consume them are settled.
20. A decision on U9 (signing) — this is what would turn H1 from a consistency claim into a provenance claim.

---

## 6. Verification of this review

### 6.1 Read-only boundary

| check | result |
|---|---|
| files created inside the repo | **exactly one:** `docs/decision-package-phase3-11-independent-review.md` |
| files modified inside the repo | **none** |
| files created outside the repo | fourteen probes `D:\Hackathon Project\p311-*.mjs` |
| `HEAD` before / after | `78600d8…` / `78600d8…` — **unchanged** |
| commit created | **no** |
| source / config / snapshot / fixture / receipt / formula changed | **no** |
| `config.version` / `engineVersion` | still `1.0.0` |
| `scripts/stamp.mjs` | **not run** |
| deployed / video produced | **no** |
| Phase 3.10 implemented | **no** |
| any decision marked APPROVED | **no** |

### 6.2 Fixture integrity — byte-identical

```
fixture file bytes sha256  sha256:bc8c43a6bd8a725d3b04c99d7af8cd3891edf8b49392bd5c7520574291833ebb
bytes                      580
resultHash stored          sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
resultHash computed        sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
MATCH                      exit 0
```

### 6.3 Test battery

| command | result |
|---|---|
| `node node_modules/vitest/vitest.mjs run` | **3,089 tests / 211 files passed** (88.77 s) |
| `node node_modules/typescript/bin/tsc --noEmit` | exit 0 |
| `node node_modules/eslint/bin/eslint.js .` | exit 0 |
| `node scripts/check-arch.mjs` | 121 source / 104 tested / 17 exempt — pass |
| `node scripts/check-guards.mjs` | 13 guards, 5 controls — pass |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH**, exit 0 |

### 6.4 Probes executed

| probe | purpose | outcome |
|---|---|---|
| `p311-1-buildreceipt-contradiction.mjs` | A2 vs H2; the four call sites | **contradiction confirmed** (C1) |
| `p311-2-evidence-binding.mjs` | attack R7–R13 with the author's own classifier | **3 bypasses** (H1) |
| `p311-3-freshness-attacks.mjs` | `asOf`, `evidenceKind`, `observedAt`, boundary | **3 bypasses** (C3, C4, H5) |
| `p311-4-rule-interactions.mjs` | rule interactions, first pass | 6 interactions; I1/I3 masked by R17a |
| `p311-5-isolated-family.mjs` | I1/I3 isolated with `snapshot.type = "unknown"` | **family unconstrained, fail-open capability** (H3, H4, H2) |
| `p311-6-engine-binding.mjs` | engine binding, IL fields, A5 | **no refusal channel; 8 IL fields on an unknown pool** (H6) |
| `p311-7-pinset-downgrade.mjs` | downgrade attack, pin laundering, pin-file protection | **H5 is not a defence; X15 reproduced** (M1, M2) |
| `p311-8-prose-vs-code.mjs` | prose vs control flow, 28 rules vs 30 ids | **9 prose guarantees unenforced; 3 shared ids** (M6) |
| `p311-9-architecture.mjs` | producer/verifier inventory, migration, F4 depth | **F4 value unread; no cycle check** (M3, M4) |
| `p311-10-callsite-count.mjs` | recount `simulate()` sites | **10, not 12** (L1) |
| `p311-11-buildreceipt-return-trap.mjs` | the same drop-trap in `buildReceipt` | **`authorization` dropped from the return** (C2) |
| `p311-12-schema-canonicalize.mjs` | schema self-reference, canonicalize, availability | **self-referential digest; throws on malformed** (L2, M7) |
| `p311-13-crossrefs.mjs` | cross-references, duplicate test ids | **T-A4 duplicated; §11.4/§6.5 dangling** (L3, L4) |
| `p311-14-ui-boundary.mjs` | UI spread sites, availability split | **§7.4 conditional on relocation** (L6) |

### 6.5 What these checks prove, and what they do not

**They prove:**

- the working tree is unchanged by this review except for one document;
- the fixture is byte-identical and still verifies `MATCH`;
- the 3,089-test battery, `tsc`, `eslint`, `check:arch` and `check:guards` are green;
- each finding in §1 is a reproduced behaviour or a source citation.

**They do not prove:**

- that the proposed contract is insecure once implemented — it is not implemented, and a design can only be
  judged on contradiction, under-specification, and accuracy about the codebase;
- that any real pool is supported, or any artifact authentic (V1, V2);
- that the day counts are right (V8);
- anything about economic validity (V7).

**A green battery is not evidence that the design is sound.** The battery tests the code that exists; the
findings are about a contract that does not. That distinction is the whole reason this phase exists.

---

## 7. Final verdict

> ## **NOT READY FOR RATIFICATION**

**Not** INSUFFICIENT EVIDENCE: the findings are positive measurements, each with a re-runnable probe, not an
absence of proof. **Not** ready for ratification: four Critical findings show the contract cannot be
implemented as written, and six High findings show its stated guarantees do not hold.

**What must change first.** The four Critical conditions in §5 (C1–C4) are not stylistic. C1 and C2 mean the
two central mechanisms — the issuance gate and the payload relocation — do not compose with the codebase as it
stands. C3 and C4 mean the freshness contract is defeated by two fields the contract itself defines. Until
those are resolved, ratification would approve a design that cannot be built.

**What is genuinely good and should survive the revision.** The relocation decision (§3.2) is correct and
well-argued. The byte-operation insight (§4.2) is the strongest idea in the package. The four-link
authenticity analysis (§7.1–§7.2) is honest and should be preserved verbatim. The refusal of the A5 pools
(§8.3) is the right call. The self-correction ledger (§13.5) is unusual and valuable.

**The pattern worth naming.** Phase 3.10's own §4.7 celebrates catching a guarantee that was in prose but
absent from control flow. This review found **nine more of the same kind** (probe 8), plus the same drop-trap
it discovered in `clampParams` recurring one layer later in `buildReceipt` (C2). The lesson is not that the
author was careless; it is that **a 28-rule table validated case-by-case does not test rule interactions, and
a document that audits itself with its own probe will find what that probe looks for.** The next revision
needs an adversary who did not write it.

**What this verdict is not.** It is not a rejection of the direction. It is the statement that the design is
not yet sound enough to build, that the specific reasons are measured and reproducible, and that the
conditions for ratification are enumerable.
