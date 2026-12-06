# Decision package — Phase 3.6: final classification evidence and product safety decision

**Status:** READ-ONLY DESIGN DECISION. Nothing in this document is implemented, and nothing in it is ratified until the product owner says so. No application source, configuration, snapshot, fixture, receipt, baseline or formula was changed while producing it. `config.version` is still `1.0.0`, `tests/fixtures/receipt-sample.json` is untouched, `HEAD` is still `78600d8`, and `npm run verify -- tests/fixtures/receipt-sample.json` still reports **MATCH** (`sha256:c7ade67e…bbd5b2`). A24a is closed and is not reopened here. `gate-facts.ts` is not touched.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`.
**Working tree at authoring:** 33 modified tracked files + 21 untracked (20 pre-existing + Phase 3.5 document). This task adds exactly one file: this document.

**Evidence labels used throughout:**

| label | means |
|---|---|
| **measured** | reproduced from committed artifacts, a read-only probe run this session, or a recomputation against the repo |
| **documented** | stated by an external vendor source, cited, not reproduced here |
| **inferred** | a conclusion drawn from measured/documented facts that does not uniquely determine it |
| **hypothetical** | a proposal; no measurement or artifact exists |
| **unverified** | asserted but not checked in this environment |

**What this document is.** Phase 3.3, 3.4 and 3.5 established *what is wrong* and *what a safe design would look like*. They left five things open: the evidence standard, the registry contract, the classification/availability model, the six per-pool decisions, and the exact display policy. This document closes those five, makes the standard choice explicitly (Standard S, not a silent S+D blend), and states the cost of that choice plainly.

---

## 0. The decision in one page

1. **Evidence standard: Standard S.** `verified-supported` requires a committed decode artifact (raw account bytes or a hash-addressed recorded `getAccountInfo` response), a committed decode predicate that resolves exactly one mechanism, and a committed capability record that the repo has a model for that mechanism. Standard D (authoritative documentation that a program implements exactly one mechanism) is **not** a classification standard. It is **supporting provenance only** and cannot by itself move a pool to `verified-supported`. This is stated, not blended.

2. **Registry contract:** a reviewed, versioned, committed file plus committed evidence artifacts. It is **not** tamper-proof, **not** receipt-bound, and **not** inside `resultHash` or `snapshotHash`. Its file reproducibility and its external-evidence reproducibility are two separate fields, because they are two different properties.

3. **Classification and availability are two axes.** Classification is `verified-supported` / `verified-unsupported` / `unresolved`. Availability is `ok` / `invalid-absent` / `invalid-malformed` / `unsupported-version` / `retryable-unreachable`. `unsupported-version` is a **decoder-capability gap**, not an invalid identity. An RPC failure never becomes a classification result.

4. **Six committed pools under Standard S today: zero `verified-supported`, zero `verified-unsupported`, six `unresolved`.** No committed artifact records program, layout or selector (measured: 0 of 9 snapshots). The two Meteora pools become `verified-unsupported` once their account bytes and DLMM decode are committed; the four concentrated pools become `verified-supported` once their bytes, decode predicates and capability records are committed (Pancake may stay `unresolved` if no authoritative selector source is found). This is the honest consequence of refusing to promote externally measured evidence without a committed artifact.

5. **Output safety:** eight fields are IL-derived and must be withheld for every non-supported state: `ilUsd`, `ilPct`, `netUsd`, `netPct`, `netVsHodlUsd`, `breakEvenDay`, `health.total`, `health.band`. Fourteen fields are model-independent at the measured parameters and may remain, each with its assumption line: the three fee-band values, `timeInRange`, `entryCost`, `exitCost`, `rebalanceCount`, `rebalanceCost`, `exitCount`, `daysSimulated`, `interval`, `entryPrice`, `bounds.lower`, `bounds.upper`. Five indirect surfaces consume the withheld fields and must be gated too: the risk sentence, the cost-threshold assumption line, the resolution panel, the diagnosis/score-audit panel, and the **venue-comparison panel** (new in this phase). Stability and Rolling refuse outright.

6. **The width-5% band flip is real and is re-measured this session.** SKHY/USDC at width 5%: CP `borderline` 43.13, CLMM `out` 39.66. MU/USDC did not flip at any width 1–99. `health.band` is therefore not model-independent in general and cannot be kept on the strength of "it did not move at 10%".

7. **Cost of the decision, stated plainly:** under Standard S, **no committed pool can produce a receipt until its evidence artifact is committed.** That includes the fixture pool the demo currently uses. This is a deliberate trade: the product declines to issue a reproducibility claim for a mechanism it has not committed evidence for. The unblock is an evidence-recording step, not a model change.

8. **Nothing here is implemented.** §6.4 lists the decisions to ratify; §6.5 lists the sequence after ratification. No Stage A, Stage B or registry is built by this task.

---

## 1. Evidence standard: Standard S versus Standard D

### 1.1 The two standards, stated exactly

**Standard S — repository-verified mechanism evidence.** A pool is `verified-supported` if and only if all five hold:

1. **Identity bound.** The registry entry binds `(network, poolAddress)` to `(observedProgramId, observedSpace, observedDiscriminator)`.
2. **Decode artifact committed.** The raw account bytes, or a hash-addressed recorded `getAccountInfo` response containing them, are committed under the repo and referenced by `artifactPath`.
3. **Selector predicate committed.** A committed decode predicate over those bytes resolves exactly one `MechanismId`. The predicate may read a scalar field (`tickSpacing`, `curveType`, a DAMM v2 flag, a bin step) **or** a structural property of the layout (field presence/absence, space, discriminator). It must be deterministic and re-runnable offline.
4. **Capability record committed.** `mechanisms[mechanismId].modelAvailable` is true and `formulaPath` names a file under `core/engine/il/` that exists at the commit.
5. **Freshness and provenance.** The entry is not expired, and every load-bearing `EvidenceSource.verificationStatus` is `verified-in-repo`.

`verified-unsupported` uses conditions 1–3 and 5, and fails 4: the mechanism is resolved to exactly one answer, but no model exists. `unresolved` is everything else — no entry, missing artifact, missing or ambiguous predicate, expired entry, or evidence that is only `measured-external`, `documented-external` or `inferred`.

**Standard D — documented single-mechanism program.** An authoritative vendor statement that a program implements exactly one mechanism counts as mechanism resolution. D does not require committed account bytes or a decode predicate; it requires a citation.

### 1.2 What counts as authoritative evidence

| evidence kind | counts under S? | counts under D? | why |
|---|---|---|---|
| committed raw account bytes + committed decode predicate | **yes** | yes | re-runnable offline by a third party |
| committed `getAccountInfo` response (base64, slot, commitment) + predicate | **yes** | yes | the bytes are in the artifact |
| program id alone (no bytes) | **no** | **no** | program id does not determine mechanism (measured: one program serves several mechanisms; one discriminator spans five programs) |
| layout signature alone (space + discriminator, no bytes) | **no** | **no** | a summary is not an artifact; a judge cannot re-derive it from the repo |
| vendor documentation that a program is CLMM | no | **yes**, for D | citable, but not a committed artifact and not re-derivable |
| vendor documentation that a program is *one* mechanism | no | **yes**, for D | same, and the premise is false for several programs here |
| an external probe run outside the repo | **no** | no | `measured-external` is not `verified-in-repo` |

### 1.3 Can Standard D independently establish `verified-supported`? No.

Three independent reasons, each measured or documented in Phases 3.4–3.5:

1. **D's premise is not reachable from committed artifacts.** D needs the program identity to apply a program-level statement. No committed snapshot records `programId`, `owner`, `tickSpacing` or any selector field (measured: 0 of 9). So D would have to import the external program reading first — the exact promotion the brief forbids.
2. **D's premise is false for this dataset.** Orca `whir…` serves CLMM **and** Splash Pool (documented); Meteora DAMM v2 `cpamdpZ…` serves concentrated-range **and** full-range compounding (documented); DAMM v1 `Eo7WjKq…` serves constant-product **and** StableSwap via `curve_type` (documented); the `PoolState` discriminator `f7ede3f5d7c3de46` spans five programs including a constant-product program (measured). "Exactly one mechanism" is not a property of a program in general.
3. **Documentation is not an artifact.** A vendor page can change, move or be withdrawn. It is a citation, not a byte sequence a judge can re-decode. D therefore cannot support the stronger claim `verified-supported` makes.

### 1.4 Is Standard D supporting provenance only? Yes.

D is retained, explicitly and narrowly, as an `EvidenceSource` of kind `vendor-doc`. It can:

- explain why a committed decode predicate is the right one;
- strengthen a registry entry's narrative;
- support a future `verified-in-repo` artifact (for example, a committed copy of the vendor page at a URL and date).

It cannot, alone, set `verificationStatus: verified-in-repo`, and it cannot alone move a pool out of `unresolved`. This is the non-silent form of "S and D are not combined": S is the standard; D is a labelled input that is necessary-but-not-sufficient.

### 1.5 What is reproducible from committed artifacts, and what needs a live RPC

| evidence | reproducible from the repo offline? | needs a live RPC? |
|---|---|---|
| `pool.dex`, `pool.type`, snapshot contents | **yes** — inside `snapshotHash` | no |
| raw account bytes, if committed | **yes** — decode predicate re-runs | no |
| program id, if committed with the bytes | **yes** — `accountInfo.owner` is in the recorded response | no |
| layout signature, if committed with the bytes | **yes** — re-derived from the bytes | no |
| selector reading, if committed with the bytes | **yes** — re-decoded | no |
| a fresh observation for a new pool, or a refresh after expiry | **no** | **yes** |
| vendor documentation | only if an archived copy is committed | no (URL fetch) |

**Measured this session:** the 9 committed snapshots contain `pool` keys exactly `address, name, dex, type, reserveInUsd, poolCreatedAt, feeTier`; none contains `programId`, `owner`, `tickSpacing` or any selector field. The `provenance` array records Coingecko API calls only. Therefore **none of the current evidence is repository-verifiable under S.**

### 1.6 What must be retained for independent verification

For each pool the registry wants to classify, the minimum retained set is:

1. the **recorded `getAccountInfo` response** (base64 data, owner, space, slot, commitment, observedAt);
2. the **decode predicate** as code in the repo, versioned with the registry;
3. the **decoded fields** the predicate reads, with their offsets, so a judge can check the decode by hand;
4. the **capability record** naming the formula file and the test that pins it;
5. the **vendor citation** (URL, title, retrievedAt) where documentation is used as supporting provenance;
6. the **registry entry** binding all of the above to `(network, poolAddress)`.

A summary signature without the bytes is not sufficient. This is the line between `measured-external` and `verified-in-repo`.

### 1.7 Decision: Standard S

**Adopted: Standard S.** It is the only standard consistent with the brief's prohibition on promoting externally measured evidence to repository-verified evidence without committed artifacts. It is also the only standard whose failure mode is safe: an unproven pool is `unresolved`, not `verified-supported`.

**Consequence for all six committed pools (summary; detail in §4):**

| pool | today under S | after committing the named artifacts |
|---|---|---|
| `13MEx6gj…` MU/USDC | `unresolved` | `verified-unsupported` (DLMM, no model) |
| `DPAU7wDy…` SKHY/USDC | `unresolved` | `verified-unsupported` (DLMM, no model) |
| `3ucNos4N…` SOL/USDC | `unresolved` | `verified-supported` (concentrated decode + model) |
| `FjuBy7jj…` SPCX/USDC | `unresolved` | `verified-supported` (same) |
| `4sC7TFsm…` USDT/USDC | `unresolved` | `unresolved` unless an authoritative Pancake selector source is committed |
| `Czfq3xZZ…` SOL/USDC | `unresolved` | `verified-supported` once `tickSpacing ≠ 32896` is decoded and committed |

**This is a real product cost and must be accepted deliberately.** Under S, no committed pool can issue a receipt today, including the fixture pool. The next section makes the registry that closes the gap; §6.5 sequences the work.

### 1.8 The prohibition this standard enforces

The Phase 3.4 probes measured program, space and discriminator for every committed pool. That evidence is real, and it is cited in §4 as **measured-external**. It is **not** promoted to `verified-in-repo`. Until the bytes and the decode predicate are committed, the classification stays `unresolved`. This is the single most important discipline in this document.

---

## 2. Final classification registry contract

### 2.1 Owner and maintenance responsibility

- **Owner:** the repository maintainer, acting as product owner. There is no runtime service and no self-updating registry.
- **Maintenance:** every change is a reviewed commit to a committed registry file plus, where applicable, a new immutable evidence artifact. Evidence artifacts are **superseded, never edited**: a re-observation adds a new artifact and a new `observedAt`, and the old one remains for audit.
- **No runtime mutation.** The browser bundle reads the registry; it never writes it.

### 2.2 Versioning

Three independent versions, kept separate:

| version | scope | inside a hash? |
|---|---|---|
| `engineVersion` | simulation arithmetic + model-selection core | yes, inside `resultHash` |
| `configVersion` | config schema and defaults | no (today conflated with `engineVersion`; not changed here) |
| `classificationRegistryVersion` | the registry and its evidence | **no** — outside both hashes |

**Measured:** `simulate` sets `engineVersion: input.config.version`, and the verifier compares `receipt.engineVersion !== config.version`. That conflation is a known defect (Phase 3.5 §6); Phase 3.6 does **not** fix it and does **not** bump anything. The registry version is new and separate by construction.

### 2.3 Schema (proposed; not created)

```
Registry {
  registryVersion: string
  network: "solana-mainnet" | "solana-devnet" | ...
  programs: {
    programId: string
    network: string
    venueLabel: string
    documentedMechanisms: MechanismId[]        // may be > 1
    programDataHash: string | null             // optional upgrade detector
    sources: EvidenceSource[]
  }[]
  layouts: {
    programId: string
    space: number
    discriminator: string                      // 8 bytes hex
    accountType: string                        // "Whirlpool" | "PoolState" | "LbPair" | ...
    decodePredicateId: string                  // id of a committed predicate
    sources: EvidenceSource[]
  }[]
  capabilities: {
    mechanismId: string
    modelAvailable: boolean                    // formula exists in this repo
    formulaPath: string | null                 // core/engine/il/...
    economicallyValidated: false               // always false today; see §5.7
    sources: EvidenceSource[]
  }[]
  pools: {
    poolAddress: string
    network: string
    observedProgramId: string
    observedSpace: number
    observedDiscriminator: string
    selectorReadings: { predicateId: string; value: string; artifactPath: string }[]
    mechanismId: MechanismId | null
    mechanismStatus: "verified" | "documented" | "inferred" | "unresolved"
    modelSupport: "supported" | "unsupported" | "none"
    unresolvedReasons: string[]
    observedAt: string
    expiresAt: string | null
    supersedes: string | null
  }[]
  evidence: {
    id: string
    kind: "rpc-getAccountInfo" | "vendor-doc" | "source-code" | "coingecko-api"
    artifactPath: string | null                // null => not reproducible offline
    url: string | null
    observedAt: string
    verificationStatus: "verified-in-repo" | "measured-external" | "documented-external" | "inferred"
    registryFileReproducible: true             // the registry file itself is in the repo
    externalEvidenceReproducible: boolean      // true only when artifactPath holds the bytes
  }[]
}
```

`modelAvailable` is deliberately **not** named `validated`. It means "a formula exists and its unit tests pass", not "the formula is economically correct". `economicallyValidated` is a separate field and is `false` for every mechanism today (§5.7).

### 2.4 Pool identity and network binding

- Identity is `(network, poolAddress)`. An address alone is insufficient: mainnet and devnet share address space, and a typo can bind evidence to the wrong pool.
- Each entry also binds `(observedProgramId, observedSpace, observedDiscriminator, selectorPredicateId)`. A pool whose bytes no longer match its bound layout is `unsupported-version` or `unresolved`, never silently reclassified.
- The registry entry must agree with `snapshot.pool.address` for the run; a mismatch is a finding, not a fallback.

### 2.5 Program, layout, selector and mechanism evidence

| layer | registry field | how it is established |
|---|---|---|
| program identity | `observedProgramId` | `accountInfo.owner` in the committed RPC artifact |
| account layout | `observedSpace`, `observedDiscriminator`, `accountType` | re-derived from the committed bytes; discriminator = `sha256("account:<Name>")[:8]` |
| mechanism selector | `selectorReadings[]` | committed decode predicate over the bytes; may be a scalar field or a structural predicate |
| mechanism | `mechanismId` | exactly one value from the predicate; ambiguity is `unresolved` |
| model support | `capabilities.modelAvailable` | the repo has a formula file and a test |

**Measured:** discriminators are Anchor `account:<Name>` hashes and are **not globally unique** — `PoolState` → `f7ede3f5d7c3de46` appears on five programs, and `Pool` → `f19a6d0411b16dbc` on three. So a discriminator is a layout selector, not a mechanism key. The predicate must combine program + layout + any needed field, exactly as §1.1 requires.

### 2.6 Evidence source and reproducibility — the two properties

The Phase 3.5 contradiction is resolved by representing two booleans per source:

- **`registryFileReproducible`** — the registry file is deterministic and identical in every checkout. This is true for a committed file by definition.
- **`externalEvidenceReproducible`** — the observation the entry rests on can be re-derived offline from a committed artifact. This is true **only** when `artifactPath` holds the raw bytes (or the recorded RPC response). It is false for a vendor URL, for a summary signature, and for an external probe that was never committed.

A registry can therefore be `registryFileReproducible: true` and `externalEvidenceReproducible: false` at the same time. That is not a contradiction; it is the exact distinction the brief asked for. Standard S requires both to be true for a `verified-*` state; `unresolved` is the state when only the first is true.

### 2.7 Freshness, expiry, program upgrades and layout changes

- **`observedAt`** is mandatory. **`expiresAt`** is owner-set; on expiry the entry becomes `unresolved` with reason `stale-evidence`. Default-deny on expiry: an expired entry never yields `verified-supported`.
- **Program upgrade detection:** `programDataHash` is optional. When it is recorded and changes, every entry for that program is re-verified before use. A program upgrade does not automatically invalidate a pool, but it does suspend `verified-*` until the predicate is re-run against fresh bytes.
- **Layout change:** if the space or discriminator no longer matches the bound layout, the availability is `unsupported-version` (decoder capability), not a new mechanism guess.
- **Mechanism change:** if a re-read resolves to a different mechanism, the entry is superseded, the old one retained, and the pool is `unresolved` until the new evidence is committed. No silent reclassification.

### 2.8 Default-deny and new or unobserved pools

- Absence of an entry is `unresolved`, never `verified-supported`.
- A new pool is resolved through the program/layout/selector rule, not through a per-address allowlist. A registry keyed only by address cannot classify a new pool and rots; a rule-keyed registry degrades safely.
- A pool whose program is known but whose selector predicate is missing is `unresolved`, reason `selector-absent`.
- A pool whose predicate returns more than one mechanism is `unresolved`, reason `selector-ambiguous`.

### 2.9 Independent audit procedure

A judge or reviewer can audit a classification without trusting the UI:

1. Open the registry entry and the `artifactPath` it names.
2. Re-run the committed decode predicate against the committed bytes.
3. Recompute the discriminator as `sha256("account:<Name>")[:8]` and compare.
4. Confirm the predicate returns exactly one `mechanismId`.
5. Confirm `capabilities[mechanismId].formulaPath` exists and its test passes.
6. Confirm `observedAt`/`expiresAt` are current and `verificationStatus` is `verified-in-repo`.

If any step fails, the correct state is `unresolved`, regardless of what the UI shows. This is the audit path the registry exists to make possible.

### 2.10 What the registry is not

- It is **not tamper-proof.** It is a committed file; anyone can edit it and recompute nothing, because it is outside both hashes.
- It is **not receipt-bound.** A receipt does not commit to the registry, so a verifier cannot prove which registry entry produced the UI state.
- It is **not a second source of truth for the engine.** The engine still reads `snapshot.pool.type`; the registry gates presentation, not arithmetic.

**Measured:** `snapshotHash` covers the snapshot minus `canonicalHash`; `resultHash` covers `{engineVersion, snapshotHash, params, result}`. The registry is in neither. Changing a registry entry moves neither hash.

### 2.11 Hash neutrality and the optional consistency hash

The registry is hash-neutral: it can gate which figures render without moving `resultHash` or `snapshotHash`. If a consistency check is wanted, the honest route is a separate `classificationRegistryHash` written **outside** the hash and compared against the committed registry file — the same pattern Stage B proposes for `poolType`/`dex`. That is **consistency, not authenticity**. Putting the registry inside the snapshot would move `snapshotHash` and require re-recording every snapshot; that cost is not approved here.

The strongest honest sentence remains: *"The registry is a reviewed, versioned, human-maintained artifact. It is reproducible from the repo. It is not cryptographically bound to any receipt."*

---

## 3. Final classification and availability model

### 3.1 Classification (three states)

Classification answers **"do we know what this pool's mechanism is, and can we model it?"** It is evaluated only when availability is `ok`.

| state | definition | decided by |
|---|---|---|
| `verified-supported` | the committed decode predicate resolves exactly one mechanism, and the repo has a model for it | S conditions 1–5 all hold |
| `verified-unsupported` | the committed decode predicate resolves exactly one mechanism, and the repo has no model for it | S conditions 1–3 and 5 hold; 4 fails |
| `unresolved` | the mechanism cannot be resolved to one answer from committed evidence | no entry, no artifact, absent/ambiguous predicate, stale entry, or only external evidence |

**Why `unresolved` is not collapsed into `verified-unsupported`.** They are different claims. `verified-unsupported` says "we know exactly what this is and we cannot model it" — a stable, honest fact. `unresolved` says "we do not know" — a data gap that may be fixable. Telling a user "unsupported" when the truth is "unknown" is the same class of error as A5, one level up.

**What `verified-supported` does *not* mean.** It does not mean the model is economically validated, and it does not mean the IL figure is correct. It means the mechanism is verified and a formula exists. §5.7 keeps that distinction explicit.

### 3.2 Availability (five states)

Availability answers **"can this build read the pool account at all, and if not, why?"** It is orthogonal to classification and is evaluated first.

| state | definition | permanence | retry? |
|---|---|---|---|
| `ok` | account exists, bytes decode under the committed decoder, account version supported | — | — |
| `invalid-absent` | `getAccountInfo` returns null after one paced re-check | permanent for this address at this moment (could be a wrong address) | one re-check, then stop |
| `invalid-malformed` | bytes present but the committed decoder throws (bad length, bad discriminator, non-decodable) | permanent until the decoder or the data is fixed | no |
| `unsupported-version` | owner program and space are recognised, but the account layout version is outside this build's decoder | permanent for this build | no |
| `retryable-unreachable` | timeout, rate limit, transport error, 5xx | temporary | yes, with backoff |

### 3.3 `unsupported-version` is a decoder-capability gap, not an invalid identity

This resolves the brief's explicit question.

- `invalid-absent` and `invalid-malformed` are statements about **the pool or the data**: the account is not there, or the bytes are not decodable.
- `unsupported-version` is a statement about **this build**: the account is there, the owner and space are recognised, but the layout version is newer than the decoder supports. The identity may be perfectly valid.

They must not be conflated. Rendering `unsupported-version` as "invalid pool" would tell a user their pool does not exist when the truth is that the product cannot read it yet. The UI wording must be: *"This build cannot decode this pool's account version. This is a decoder gap, not a missing pool."*

### 3.4 Derivation order and transitions

The state is a function of the committed snapshot, the committed registry, and (only when evidence is missing or expired) a live read. The order is fixed:

1. **Load the committed snapshot.** If it is missing or unreadable, that is a local page error, not a chain-availability state. It must not be mapped to `invalid-absent`.
2. **Resolve evidence.** If the registry has a committed, non-expired entry with `externalEvidenceReproducible: true`, availability is `ok` without a live read. The snapshot plus the committed bytes are the evidence.
3. **If evidence is missing or expired, attempt a live read.** The read outcome sets availability. A timeout sets `retryable-unreachable`; a null result after one paced re-check sets `invalid-absent`; a decode failure sets `invalid-malformed`; a recognised owner/space with an unsupported layout sets `unsupported-version`.
4. **If availability ≠ `ok`, stop.** No classification is produced. The run is refused with the availability reason.
5. **If availability = `ok`, derive classification** from the registry per §3.1.
6. **Cross-check, never derive.** If `snapshot.pool.type` conflicts with the resolved mechanism family (`clmm` vs `cp`), emit a conflict finding and downgrade to `unresolved`. `pool.type` is a cross-check only; it is never the sole input.
7. **Render** per §5.

### 3.5 Retry, stale evidence, and the no-silent-failure rule

- **Retry only `retryable-unreachable`.** Bounded attempts with exponential backoff and a cap. A rate limit is not a property of the pool.
- **`invalid-absent` gets one paced re-check.** Phase 3.4 measured that an unpaced sweep produced false `NOT FOUND` for three accounts that exist; any negative must be re-verified before it is reported.
- **`invalid-malformed` and `unsupported-version` never retry.** They are deterministic for this build.
- **Stale evidence is `unresolved` with reason `stale-evidence`.** The last committed reading may be shown as stale provenance, but a failed read never upgrades a state and never overwrites a committed reading.
- **No RPC failure may silently become a classification result.** A timeout maps to `retryable-unreachable` and the UI says "could not reach the chain". It must never render as `unresolved` (a data gap) or `verified-*` (a mechanism claim).

### 3.6 UI consequences per state

| state | what the screen may say | what it must not show |
|---|---|---|
| `verified-supported` | the figures, the band, the receipt, provenance naming the mechanism and `engineVersion` | — |
| `verified-unsupported` | the model-independent research figures, each labelled; `—` with reason for the IL-derived set; a banner "mechanism resolved; no validated model" | IL, net, vs-HODL, cost threshold, band, diagnosis, Stability grid, Rolling distribution, receipt |
| `unresolved` | the model-independent research figures, each labelled; `—` with reason; a banner "mechanism unresolved; evidence not committed" | the same withheld set; additionally, the words "unsupported" or "verified" |
| `invalid-absent` | "This pool account was not found after a re-check." | any figure; the word "unresolved" |
| `invalid-malformed` | "The account bytes could not be decoded." | any figure; a mechanism claim |
| `unsupported-version` | "This build cannot decode this account version." | any figure; "invalid pool" |
| `retryable-unreachable` | "The chain could not be reached; try again." | any figure; any classification claim |

### 3.7 Why classification and availability are two axes, not one enum

Phase 3.4's `invalid-or-unavailable` merged five conditions with different permanence, different retry behaviour and different UI. That merge is what lets a throttled RPC produce a confident wrong answer. Two orthogonal values — `classification ∈ {verified-supported, verified-unsupported, unresolved}` and `availability ∈ {ok, invalid-absent, invalid-malformed, unsupported-version, retryable-unreachable}` — keep the data gap, the capability gap, the identity problem and the transport problem separate. `availability ≠ ok` means classification is **not evaluated**, not "unresolved".

---

## 4. Final pool-by-pool decisions

### 4.1 The six committed pools

Nine snapshot files, six distinct pools, four DEX ids. **Measured this session:** types are `clmm` × 7 and `unknown` × 2; no committed pool is `cp`.

Program and layout columns are **measured-external** (Phase 3.4 probes; not in the repo). Selector column is **absent** for every pool: no committed artifact records one. Model capability is **measured** from the repo. Final classification is under Standard S, using the repo as it stands today.

| pool | snapshots | recorded `dex` | recorded `type` | program (external) | layout (external) | selector (committed) | model | evidence quality | final under S today | upgrade required |
|---|---|---|---|---|---|---|---|---|---|---|
| `13MEx6gj…YF5` MU/USDC | 2026-12-04 | `meteora` | `unknown` | `LBUZKhRx…` | space 904, `210b3162b565b10d` (`LbPair`) | **none** | none (DLMM) | program **measured-external**; mechanism **documented**; selector **absent** | **`unresolved`** | commit account bytes + DLMM decode + Meteora citation + capability `dlmm: modelAvailable=false` → `verified-unsupported` |
| `DPAU7wDy…hgi` SKHY/USDC | 2026-12-04 | `meteora` | `unknown` | `LBUZKhRx…` | space 904, `210b3162b565b10d` (`LbPair`) | **none** | none (DLMM) | same | **`unresolved`** | same |
| `3ucNos4N…Uxv` SOL/USDC | 2026-12-02, 2026-12-04 | `raydium-clmm` | `clmm` | `CAMMCzo5…` | space 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | program **measured-external**; mechanism **documented**; selector **absent** | **`unresolved`** | commit bytes + concentrated decode predicate + Raydium citation + capability `clmm: modelAvailable=true` → `verified-supported` |
| `FjuBy7jj…Jza` SPCX/USDC | 2026-12-04 | `raydium-clmm` | `clmm` | `CAMMCzo5…` | space 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | same | **`unresolved`** | same |
| `4sC7TFsm…nQy` USDT/USDC | 2026-12-02, 2026-12-04 | `pancakeswap-v3-solana` | `clmm` | `HpNfyc2S…` | space 1544, `f7ede3f5d7c3de46` (`PoolState`) | **none** | `clmm` exists | program **measured-external**; mechanism **inferred** from layout identity; no public source | **`unresolved`** | commit bytes + an authoritative Pancake selector source; without it, stays `unresolved` |
| `Czfq3xZZ…4zE` SOL/USDC | 2026-12-02, 2026-12-04 | `orca` | `clmm` | `whirLbMi…` | space 653, `3f95d10ce1806309` (`Whirlpool`) | **none** (`tickSpacing` absent) | `clmm` exists | program **measured-external**; mechanism **unverified** (Splash ambiguity) | **`unresolved`** | commit bytes + decode `tickSpacing ≠ 32896` + capability → `verified-supported` |

### 4.2 Per-pool notes

**MU/USDC and SKHY/USDC (Meteora).** The owner program `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` is DLMM (`lb_clmm`), measured externally. The `meteora` DEX id is not a mechanism key: **measured** (Phase 3.4) it spans 27 committed addresses, 26 owned by `LBUZ…` (DLMM) and 1 by `Eo7WjKq…` (DAMM v1). The current product maps `meteora` to `unknown`, then forces `cp`; that is the A5 defect. Under S, the correct action is not to reclassify from the DEX id or the external probe, but to commit the bytes and the DLMM decode. Until then the pool is `unresolved` and no IL is shown.

**Raydium SOL/USDC and SPCX/USDC.** `CAMMCzo5…` is documented as CLMM; the `PoolState` discriminator is shared with Raydium CPMM (`CPMMoo8L…`, space 637), Pancake (`HpNf…`, space 1544), LaunchLab (`LanMV9sA…`, space 429) and byreal (`REALQqNE…`, space 1544). The program id plus space 1544 plus `PoolState` is the discriminating combination for these two pools. Under S, that combination must be committed as a decode predicate, not asserted from an external probe.

**PancakeSwap USDT/USDC.** The program `HpNfyc2S…` has no public source repository (documented, Phase 3.3), and its mechanism rests on layout identity, which Phase 3.5 correctly calls `inferred`. Under S, `inferred` is not enough. If no authoritative selector source can be committed, this pool stays `unresolved` permanently. That is the honest answer, not a failure to fix.

**Orca SOL/USDC.** `whirLbMi…` serves CLMM and Splash Pool with the same layout (`space 653`, `3f95d10ce1806309`); the only discriminator is `tickSpacing` (32896 for Splash), which is not recorded. Under S, the pool is `unresolved` until `tickSpacing` is decoded and committed. "It is probably a CLMM pool" is the evidentiary standard that produced A5 and is not accepted here.

### 4.3 What each upgrade requires, stated once

| upgrade | artifact | predicate | capability | result |
|---|---|---|---|---|
| Meteora → `verified-unsupported` | recorded `getAccountInfo` for the pool | `LbPair` decode + DLMM structural predicate | `dlmm: modelAvailable=false` | IL withheld; research figures only |
| Raydium → `verified-supported` | recorded `getAccountInfo` | `CAMMCzo5…` + `PoolState` + space 1544 + concentrated field presence | `clmm: modelAvailable=true` | full output + receipt |
| Pancake → `verified-supported` | recorded `getAccountInfo` | needs an authoritative source for the V3 layout; otherwise no predicate | `clmm: modelAvailable=true` | stays `unresolved` without the source |
| Orca → `verified-supported` | recorded `getAccountInfo` | `tickSpacing` decoded and `≠ 32896` | `clmm: modelAvailable=true` | full output + receipt |

### 4.4 What is not promoted

- The external program/layout measurements are **not** promoted to `verified-in-repo`. They appear in §4.1 as `measured-external` and nowhere else.
- The DEX-id mapping is **not** used as evidence. `meteora` is structurally unfixable as a mechanism key (26 DLMM + 1 DAMM v1).
- The forced-CLMM figures are **not** used as DLMM results. They are model-sensitivity measurements only.
- No pool is marked `verified-supported` on the strength of "the snapshot says `clmm`". `pool.type` is itself `inferPoolType(dex)` and is a cross-check, not evidence.

---

## 5. Final output safety policy

### 5.1 The field inventory, measured this session

The Phase 3.4 claim was "six of nineteen fields move with the model". That was measured at widths 10% and 20%, and its inspected set omitted `netPct` and treated `health.band` as invariant. Re-measured this session on SKHY/USDC at width 5%, size $10,000, 90 days:

- **22 fields inspected, 8 differ, 14 identical.**
- The 8 that differ: `ilUsd`, `ilPct`, `netUsd`, `netPct`, `netVsHodlUsd`, `breakEvenDay`, `health.total`, `health.band`.
- The 14 that are identical at this switch: `fee.low`, `fee.mid`, `fee.high`, `timeInRange`, `entryCost`, `exitCost`, `rebalanceCount`, `rebalanceCost`, `exitCount`, `daysSimulated`, `interval`, `entryPrice`, `bounds.lower`, `bounds.upper`.

**"Identical under this switch at these parameters" is not "model-independent".** The 14 are invariant under this specific CP/CLMM switch; they are not claims about economic correctness. The 8 are IL-derived and are withheld for every non-supported state.

### 5.2 The eight IL-derived fields

| field | why it is IL-derived | consequence |
|---|---|---|
| `ilUsd` | the model's IL in USD | withhold |
| `ilPct` | the model's IL fraction | withhold |
| `netUsd` | `fee.mid − abs(ilUsd) − costs` | withhold |
| `netPct` | `netUsd / size` | withhold (Phase 3.4 omitted this duplicate) |
| `netVsHodlUsd` | `netUsd − (heldValue − size)` | withhold |
| `breakEvenDay` | first day cumulative fee covers `abs(ilUsd) + entry + exit` | withhold |
| `health.total` | includes `scoreDrawdown(ilPct)` | withhold |
| `health.band` | `bandFor(total)` | withhold; conditionally unstable (§5.4) |

`health.band` is the one that most needs saying out loud: it is **not** a model-independent field. It is a model-dependent field that happened not to cross a threshold at the tested widths in Phase 3.4. At width 5% on SKHY/USDC it does cross.

### 5.3 Every UI surface that consumes IL-derived data

Measured by reading the current source this session. The first five are the indirect surfaces; the rest are the direct ones.

| # | surface | file(s) | IL-derived input | policy for non-supported states |
|---|---|---|---|---|
| 1 | **Risk sentence** | `core/verdict/risks.ts` → `RangeVerdict.tsx` | `lostMoney` reads `netUsd`; `feesNeverCoveredCosts` and `slowCostThreshold` read `breakEvenDay` | suppress those three rules; keep `timeOutsideRange` (timeInRange) and `manyRebalances` (rebalanceCount) with a disclosure |
| 2 | **Cost-threshold assumption line** | `core/format/summary-lines.ts` (`costThresholdAssumption`) | prints `|IL| + entry/exit` | withhold the line with the figure; do not print an `|IL|` term when IL is withheld |
| 3 | **IL and Net assumption lines** | `core/format/assumptions.ts` (`ilAssumption`, `netAssumption`) | IL model label, `isConservative` caveat | withhold with the figures; never use "may understate IL" as a substitute |
| 4 | **Resolution panel** | `core/engine/resolution/resolution-gap.ts`, `core/format/resolution-gap-copy.ts`, `resolution-lines.ts` | `netUsd`, `netSignFlip`, `netGapLine` | withhold the Net line and the sign-flip finding; keep window, exits, time-in-range and the rebalance-tax block (costs/counts/feeMid are model-independent) |
| 5 | **Venue-comparison panel** (new in this phase) | `application/compare-venues.ts`, `core/format/venue-copy.ts` (`venueLine`), `venue-lines.ts` | prints `netUsd`; carries `healthTotal` | withhold the per-venue `net` clause and any health-derived clause; keep fee tier, share, time-in-range, exit count, fee mid with a note |
| 6 | **Health panel** | `HealthBreakdown.tsx`, `RangeVerdict.tsx` | `health.total`, `health.band`, drawdown bar | withhold total and band; safest is to withhold the whole panel. A band over an unsupported IL is an unsupported verdict, not a weaker one |
| 7 | **Diagnosis / score audit** | `core/engine/diagnosis/score-audit.ts`, `width-sensitivity.ts`, `diagnosis-copy.ts`, `DiagnosisPanel.tsx` | `health.total`, `scoreDrawdown(ilPct)` | withhold the whole panel; its subject is the score, and the score is IL-derived |
| 8 | **Stability** | `core/engine/stability/stability-row.ts`, `StabilityPage.tsx` | survival is `netUsd > 0` | refuse the grid with a data-gap reason |
| 9 | **Rolling** | `core/engine/rolling/outcomes.ts`, `percentiles.ts`, `rolling-claim.ts`, `RollingCard.tsx` | outcomes carry `netUsd`; win rate is `netUsd > 0` | refuse the distribution with a data-gap reason |
| 10 | **Judge lab fee check** | `app/src/pages/judge-lab/check-fee.ts` | compares `netUsd` with/without costs | label as model-sensitive and exclude from any "supported" claim, or gate it |
| 11 | **Daily series** | `core/engine/series.ts` (`ilPct`, `valueUsd`) | IL per day | not currently rendered (Phase 3.5 measured zero chart matches); if a chart is added, gate these rows |
| 12 | **Receipt footer** | `ReceiptFooter.tsx` | receipt implies a reproducible computed result | no receipt for any non-supported state |
| 13 | **Next-step links** | `NextSteps.tsx`, `next-steps.ts` | links to Stability/Rolling | links may remain, but the destination must show the refusal |

The direct figures are in `app/src/pages/result/result-figures.ts`: `Fee`, `IL`, `Net`, `vs HODL`, `Time in range`, `Cost threshold`, `Exits`. Four of the seven (`IL`, `Net`, `vs HODL`, `Cost threshold`) are IL-derived; `Fee`, `Time in range` and `Exits` are not.

### 5.4 The width-5% health-band flip

**Measured this session**, re-running the CP/CLMM switch across widths 1–99 on both committed Meteora pools, size $10,000:

| width | SKHY CP band | SKHY CP total | SKHY CLMM band | SKHY CLMM total | flip |
|---:|---|---:|---|---:|---|
| 3% | out | 36.99 | out | 33.36 | |
| 4% | borderline | 46.28 | borderline | 42.73 | |
| **5%** | **borderline** | **43.13** | **out** | **39.66** | **yes** |
| 6% | borderline | 45.56 | borderline | 42.17 | |
| 10% | borderline | 60.45 | borderline | 57.43 | |
| 20% | safe | 73.08 | safe | 71.15 | |

MU/USDC did not flip at any width tested: its CP and CLMM totals stayed on the same side of every threshold from 1% to 99%.

**Consequences:**

1. The Phase 3.4 sentence "the other thirteen … including `health.band` … are byte-identical" is true at 10% and 20% and **false in general**.
2. A `safe` band over an unsupported IL carries no signal about the defect; at some widths the band is not even stable.
3. The band must be withheld for every non-supported state regardless of the width, because the policy cannot depend on a coincidence at the current width.

### 5.5 Display matrix: classification × surface

`—` means withheld with a reason. `keep` means render with its assumption line.

| surface | `verified-supported` | `verified-unsupported` | `unresolved` |
|---|---|---|---|
| IL, IL % | render | **—** ("no validated model for this mechanism") | **—** ("mechanism unresolved; evidence not committed") |
| Net, Net % | render | **—** | **—** |
| vs HODL | render | **—** | **—** |
| Cost threshold / break-even | render | **—** | **—** |
| Health total | render | **—** | **—** |
| Health band | render | **—** | **—** |
| Risk sentence | render | partial: keep time-outside and rebalance rules; withhold money rules | partial: same |
| Resolution panel | render | partial: withhold Net/sign-flip; keep window/exits/time/tax | partial: same |
| Diagnosis / score audit | render | **—** (whole panel) | **—** (whole panel) |
| Stability | render | refuse | refuse |
| Rolling | render | refuse | refuse |
| Fee bands (low/mid/high) | render | keep | keep |
| Time in range | render | keep | keep |
| Entry price | render | keep | keep |
| Range bounds | render | keep | keep |
| Entry cost | render | keep | keep |
| Exit cost | render | keep | keep |
| Rebalance cost | render | keep | keep |
| Exit count | render | keep | keep |
| Rebalance count | render | keep | keep |
| Days simulated / interval | render | keep | keep |
| Receipt | generate | none | none |
| `engineVersion` | render | render as "engine 1.0.0; no receipt" | same |

### 5.6 Display matrix: availability

When availability ≠ `ok`, classification is not evaluated and no figure renders, regardless of what the registry says.

| availability | screen | may show |
|---|---|---|
| `invalid-absent` | refusal | "This pool account was not found after a re-check." |
| `invalid-malformed` | refusal | "The account bytes could not be decoded." |
| `unsupported-version` | refusal | "This build cannot decode this account version." |
| `retryable-unreachable` | refusal + retry | "The chain could not be reached; try again." |

### 5.7 Model-independent is not economically validated

Every kept field in §5.5 is **model-independent at the measured parameters**, not **economically validated**. There is no realised-P&L dataset in the repo, and no field has been checked against a real LP position. Each kept field still carries its own data-quality caveat:

- **Fee band:** TVL assumed constant at one snapshot; the fee tier is a venue default or user input, not this pool's measured tier (`pool_fee_percentage` was null for every Solana pool sampled).
- **Time in range:** assumes the day's volume is spread evenly across its price range.
- **Entry price / bounds:** first candle close; the range is centred on entry, not on spot; width is user-chosen, not a recommendation.
- **Costs:** depth-based slippage estimate, capped; swap fee and gas are configured inputs.
- **Exit / rebalance counts:** count decisions under the exit rule; not a trading instruction.
- **Days / interval:** candle count and measured resolution.

The words "model-independent" and "correct" are different claims. This document makes only the first.

### 5.8 Disclaimers do not justify displaying unsupported IL

For every non-supported state, the IL-derived figures are **withheld**, not annotated. The existing `may understate IL` caveat is not a substitute for withholding. It remains only on `verified-supported` results where a model is actually applied and the caveat is true. A caveat that says "may understate IL" beside a `safe` band, a 99% `robustWidthPct` and a 32.1% win rate does not make those numbers safe; it makes the caveat the footnote and the number the content.

### 5.9 Receipt and verification policy

- **Receipt only for `verified-supported`.** A receipt asserts "the engine reproduces this result from this snapshot"; readers take it as a correctness claim. `scripts/verify.mjs` prints `MATCH` and says nothing about whether the model was appropriate.
- **No receipt for `verified-unsupported`, `unresolved`, or any availability ≠ `ok`.** There is no result to reproduce under the product's own policy.
- **`resultHash` is a recomputable content hash, not a signature.** **Measured:** a receipt with `poolType: "cp"` (a lie) still prints `MATCH`; repointing `pool` to another pool prints `MISMATCH` only because the snapshot hash changes. It proves internal consistency, not authenticity or mechanism truth. Do not call it tamper-proof.
- **`poolType` and `dex` may be added to the receipt later as optional, snapshot-backed fields** (Stage B, Phase 3.5 §5.5). They are cross-checkable against `snapshotHash`; `programId` and `mechanism` are not, because the snapshot does not record them. This phase does not implement Stage B.

### 5.10 What must never render

1. A health band (`safe`/`borderline`/`out`) for any non-supported state.
2. A receipt for any non-supported state.
3. An IL-derived figure annotated only with "may understate IL" instead of withheld.
4. A `0` for a missing or withheld value.
5. A Stability grid or Rolling distribution for any non-supported state.
6. A net figure in the venue panel or the resolution panel for any non-supported state.
7. The cost-threshold assumption line that prints `|IL|` when IL is withheld.
8. The diagnosis / score-audit panel for any non-supported state.
9. `unresolved` rendered as `verified-unsupported`.
10. `retryable-unreachable` rendered as `unresolved` or `verified-*`.
11. `unsupported-version` rendered as `invalid-absent` ("invalid pool").

---

## 6. Verification and recommendation

### 6.1 Engineering verification (this task)

All read-only. The probes that produced §5.1 and §5.4 were run **outside** the repository (`D:\Hackathon Project\p36-*.mjs`), consistent with the rule that audit tooling must not enter the working tree.

| check | result |
|---|---|
| `HEAD` | `78600d8967594238add50a3a92d3796c5d6064ac` — unchanged |
| files changed by this task | **one new file only:** this document |
| Phase 3.3 / 3.4 / 3.5 documents | untouched (mtimes `2026-12-06 00:26`, `00:48`, `01:25`, before this task) |
| `node scripts/verify.mjs tests/fixtures/receipt-sample.json` | **MATCH**; `snapshotHash` `cf751e6a…e88fc`, `resultHash` `c7ade67e…bbd5b2` |
| fixture economic baseline | **byte-identical**: `entryCost`/`exitCost` `1.3595010389298052`, `rebalanceCount` 3, `rebalanceCost` `8.157006233578832`, `netUsd` `450.5353117152619`, `ilUsd` `-162.75120731970839`, `ilPct` `-0.16275120731970838`, `fee.mid` `624.1625273464088`, `netVsHodlUsd` `594.7651170919773`, `timeInRange` `0.4981378925353193`, `breakEvenDay` 13, `health.total` `75.4020290863995`, band `safe` |
| full test suite | **3,089 tests / 211 files — pass** (79.25 s) |
| `tsc --noEmit` | **exit 0** |
| `eslint .` | **exit 0** |
| `check:arch` | **219 files / 521 files / 121 source (104 tested, 17 exempt) — pass** |
| `check:guards` | **13 guards held, 5 controls clean** |
| band flip reproduced | SKHY width 5%: CP `borderline` 43.13 → CLMM `out` 39.66; MU no flip at 1–99 |
| field scope at width 5% | 22 inspected, 8 differ, 14 identical |

**Engineering result: clean.** No application code, config, snapshot, fixture, receipt, baseline or formula changed, so no engineering regression is possible.

### 6.2 Data-quality result (G1–G5), reported separately

These are the Phase 0 gate verdicts recorded in `docs/gates.md`; they are **not** re-measured by this task and `gate-facts.ts` was not touched.

| gate | verdict |
|---|---|
| G1 — OHLCV volume is USD | **PASS** |
| G2 — `pool_fee_percentage` populated | **FAIL** (published 0 of 12) |
| G3 — OHLCV depth ≥ 730 days | **FAIL** (published best 625) |
| G4 — tokenized-stock pools usable | **PASS** |
| G5 — `trades/range` usable | **PASS** |

**Known divergence (deferred, unchanged):** a live run measures G2 `0 of 10` and G3 best depth `220`, while `gate-facts.ts` publishes `0/12`, `625`, `183`. That is a **data-quality** discrepancy, not an engineering failure, and it is out of scope here. This task neither fixes nor worsens it.

**The separation:** engineering is green; data quality is mixed (G2 and G3 fail). Neither is allowed to stand in for the other.

### 6.3 Scope compliance

- No source, config, snapshot, fixture, receipt, baseline or formula modified. **Measured:** the only new file is this document; the 33 tracked modifications predate this session.
- No `resultHash`, `snapshotHash`, `engineVersion` or `config.version` change. **Measured:** `engineVersion` is still `1.0.0`; the fixture still verifies.
- No registry, Stage A or Stage B implemented.
- No Phase 3.3/3.4/3.5 document modified.
- A24a not reopened; `gate-facts.ts` not touched; `scripts/stamp.mjs` not run; `LICENSE` skipped; Sandiwara untouched.
- No commit.

### 6.4 Decisions to ratify

Nothing below is approved. Each needs an explicit yes/no.

| # | decision | recommended |
|---|---|---|
| D1 | Adopt **Standard S** as the classification standard, with D as supporting provenance only | **yes** |
| D2 | Require a committed decode artifact + predicate for `verified-*`; external probes alone stay `unresolved` | **yes** |
| D3 | Registry is a committed, versioned, reviewed file; **not** tamper-proof, **not** receipt-bound | **yes** |
| D4 | Separate `registryFileReproducible` from `externalEvidenceReproducible` | **yes** |
| D5 | Three classification states + five availability states; `unsupported-version` is a decoder gap, not invalid identity | **yes** |
| D6 | Retry only `retryable-unreachable`; one paced re-check for `invalid-absent`; no RPC failure becomes a classification | **yes** |
| D7 | Under S today, all six pools are `unresolved`; no receipt for any of them until artifacts are committed | **yes, and say so in the pitch** |
| D8 | Withhold the 8 IL-derived fields for every non-supported state | **yes** |
| D9 | Withhold the 5 indirect surfaces (risk sentence, cost-threshold line, resolution Net, diagnosis, venue Net) | **yes** |
| D10 | Withhold the band unconditionally for non-supported states, because of the width-5% flip | **yes** |
| D11 | Keep the 14 model-independent fields with their assumption lines, and never call them economically validated | **yes** |
| D12 | No receipt for non-supported states; Stage B (`poolType`/`dex` optional, snapshot-backed) later | **yes** |

If D1 is rejected in favour of Standard D, the consequences change completely: the two Raydium pools could be `verified-supported` on documentation alone, Orca and Pancake stay `unresolved`, and the Meteora pools stay `unresolved` unless the external program reading is admitted. That is a different product and should be chosen deliberately, not by default.

### 6.5 Implementation sequence (after ratification; not authorized by this document)

1. **Record evidence artifacts** for the pools the product wants to support: recorded `getAccountInfo` responses (bytes, owner, space, slot, commitment) committed under a new evidence directory. This is the unblock for D7.
2. **Write the decode predicates** and the registry file; run them against the committed bytes; pin the outputs in tests.
3. **Add the capability records** (`clmm: modelAvailable=true`, `dlmm: modelAvailable=false`) and the `economicallyValidated: false` field.
4. **Implement the classification/availability derivation** as a pure function over snapshot + registry; no engine change.
5. **Implement the withheld-figure render kind** (`{ kind: "withheld", reason }`) and gate the 5 indirect surfaces. This is a UI change, not an engine change.
6. **Add the guard and tests** (Phase 3.4 §7.2, Phase 3.5 §5.5): committed-pool allowlist, capability totality, no receipt for non-supported, band-insensitivity pinned as a defect, receipt cross-check.
7. **Only then** consider a receipt for the supported pools. `resultHash` is unchanged by steps 1–6 because the engine is untouched.

The `engineVersion` bump and the DLMM model (Stage C) remain out of scope until the evidence gaps close. No bump in this task.

### 6.6 What this document does not authorize

- It does not authorize implementing the registry, Stage A or Stage B.
- It does not authorize changing the engine, a formula, a hash, a snapshot, a fixture or a receipt.
- It does not authorize a version bump.
- It does not authorize touching `gate-facts.ts`, reopening A24a, running `scripts/stamp.mjs`, or modifying Sandiwara.
- It does not commit anything.

---

## Appendix A — evidence ledger

| claim | label |
|---|---|
| `pool.type` is `inferPoolType(dex)` | **measured** (code read) |
| 0 of 9 snapshots contain program/layout/selector | **measured** (repo scan) |
| types: `clmm` × 7, `unknown` × 2, `cp` × 0 | **measured** |
| 6 distinct pools, 9 snapshot files, 4 DEX ids | **measured** |
| program IDs and layout signatures per pool | **measured-external** (Phase 3.4 probes; not in repo) |
| `meteora` spans 26 DLMM + 1 DAMM v1 | **measured** (Phase 3.4) |
| `PoolState` spans five programs | **measured** (Phase 3.4) |
| Orca Splash shares program + layout, differs by `tickSpacing` | **documented**; selector **unverified** |
| 8 of 22 fields move under CP/CLMM at width 5% | **measured** (this session) |
| `health.band` flips at width 5% on SKHY/USDC | **measured** (this session) |
| MU/USDC never flips at 1–99 | **measured** (this session) |
| none of the kept fields is economically validated | **inferred** from the absence of a realised-P&L dataset |
| registry is hash-neutral | **measured** (hash payloads) |
| registry is not bound to receipts | **measured** (hash payloads) |
| `resultHash` is recomputable, not tamper-proof | **measured** (tamper probes, Phase 3.4/3.5) |
| Standard S is the only standard consistent with the prohibition | **inferred** from §1.3 |
| all six pools are `unresolved` today under S | **inferred** from the 0-of-9 measurement |

## Appendix B — reproduction commands

```
# fixture verification
cd "D:\Hackathon Project\ambang"
node scripts/verify.mjs tests/fixtures/receipt-sample.json

# engineering battery
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js .
node scripts/check-arch.mjs
node scripts/check-guards.mjs

# read-only probes used by this document (outside the repo)
cd "D:\Hackathon Project"
node --import ./ambang/scripts/lib/ts-resolve.mjs p36-band-sweep.mjs
node --import ./ambang/scripts/lib/ts-resolve.mjs p36-fixture-baseline.mjs
```

**Nothing in this document is approved. Every recommendation is pending explicit review.**
