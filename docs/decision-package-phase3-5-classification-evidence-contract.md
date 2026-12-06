# Decision package — Phase 3.5: classification evidence contract and Stage A readiness

**Status:** read-only design validation. **Nothing in this document is approved.**
By this task, no application source, configuration, snapshot, fixture, receipt, baseline or
formula was changed. The Phase 3.4 document is preserved unchanged. This is the only new file.

**Date:** 2026-12-06. **HEAD:** `78600d8967594238add50a3a92d3796c5d6064ac`.

**Evidence labels used throughout:** **measured** (reproduced from committed artifacts or a
read-only probe run this session), **documented** (stated by an external source, not reproduced
here), **inferred** (a conclusion from evidence that does not uniquely determine it),
**hypothetical** (does not exist), **unverified** (asserted but not checked).

---

## 1. Resolving the four-state classification contradiction

### 1.1 What Phase 3.4 actually committed to

Phase 3.4 contains two incompatible derivations of the same state:

- §4.1 defines `verified-supported` as "program, layout and mechanism selector resolve to
  exactly one mechanism, **and** the repo has a validated formula for it", decided by
  "deterministic table lookup on all three". *(quoted)*
- §4.3 then says the state is derived from `snapshot.pool.type` plus a capability table
  (`cp → supported`, `clmm → supported`, `unknown → not supported`). *(quoted)*

These are different functions. The first reads program, layout and selector. The second reads a
single field that none of those three produced. **§4.3 cannot implement §4.1**, and the gap is
not cosmetic: it is the same shape of error as A5, one level up.

### 1.2 Six evidence layers that must not be conflated

| # | layer | what it is | where it lives | status for committed pools |
|---|---|---|---|---|
| 1 | **venue identity** | Coingecko `dex` id from `relationships.dex.data.id` (`orca`, `meteora`, `pancakeswap-v3-solana`, …) | inside the snapshot (`pool.dex`), inside `snapshotHash` | **measured** at fetch time |
| 2 | **program identity** | owner program pubkey from `getAccountInfo` | **nowhere in the repo** (measured: 0 of 9 snapshots contain `programId`, `owner` or `tickSpacing`) | **measured externally** in Phase 3.4 probes only |
| 3 | **account layout** | `space` + first 8 bytes (Anchor discriminator) | **nowhere in the repo** | **measured externally** |
| 4 | **mechanism selector** | the account field that picks the mechanism (`tickSpacing`, `curve_type`, DAMM v2 flags, bin step) | **nowhere in the repo** | **not measured for any committed pool** |
| 5 | **model support** | does `core/engine/il/` contain a formula validated for that mechanism | repo code | `cp` and `clmm` exist; DLMM does not |
| 6 | **evidence provenance/freshness** | when and where layers 1–5 were observed, and whether the observation is reproducible from the repo | only the Coingecko `provenance` array is recorded; it covers API calls, not chain reads | **absent** for layers 2–4 |

`pool.type` is a projection of layer 1 plus a coarse guess about layer 5. It is **not** layer 2,
3 or 4.

### 1.3 Why `pool.type` + a capability table is not a state derivation

**Measured** (read of `adapters/coingecko/mappers/pool.ts`): `mapPool` sets
`type: inferPoolType(dex, poolTypeByDex)`, and `inferPoolType` returns `clmm` if the DEX id is in
`config.poolTypeByDex.clmm`, `cp` if it is in `.cp`, else `unknown`. There is no program read, no
account read, no selector read.

Consequences:

1. A pool with `dex: "orca"` becomes `type: "clmm"` and, under §4.3, `verified-supported` —
   **without any program, layout or selector evidence**. If the account is a Splash Pool, or if
   the program later serves a third mechanism, the state is wrong with no signal.
2. `type: "unknown"` becomes "not supported" — which is exactly the forbidden collapse
   `unknown → unsupported`. It is the same collapse the four-state machine exists to prevent.
3. A `clmm` type cannot distinguish "we verified the mechanism" from "the DEX id is on a list".
   The capability table answers a *different* question (does a formula exist?) than the state
   machine claims to answer (do we know what this pool is?).

**Therefore §4.3's derivation is a capability lookup on a proxy, not a state derivation.** It is
sufficient only if the proxy is itself verified. It is not, and the snapshots contain nothing
that could verify it.

### 1.4 Strict evidence assessment: Orca and PancakeSwap

#### Orca `Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE` (SOL/USDC, 2 snapshots)

| layer | finding | label |
|---|---|---|
| recorded type | `clmm` | **measured** (snapshot) |
| program | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` — from a live probe, **not in the snapshot** | **measured externally** |
| layout | `space 653`, discriminator `3f95d10ce1806309` — from a live probe, **not in the snapshot** | **measured externally** |
| mechanism | `Whirlpool` and Splash Pool share the program and the layout; the only discriminator is `tickSpacing` (32896 for Splash), which is **not recorded** | **unverified** |
| model | `clmm` formula exists | **measured** (repo) |

**Proposed state under a strict standard:** `unresolved` — the selector is absent, so the
mechanism is not resolved to one answer. It becomes `verified-supported` only after
`tickSpacing` is decoded and confirmed not to be 32896, and that reading is committed to an
artifact.

#### PancakeSwap `4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy` (USDT/USDC, 2 snapshots)

| layer | finding | label |
|---|---|---|
| recorded type | `clmm` | **measured** (snapshot) |
| program | `HpNfyc2Saw7RKkQd8nEL4khUcuPhQ7WwY1B2qjx8jxFq` — live probe only | **measured externally** |
| layout | `space 1544`, discriminator `f7ede3f5d7c3de46` (`PoolState`) — live probe only | **measured externally** |
| mechanism | `PoolState` is shared by five programs including Raydium CPMM (constant product) and LaunchLab, so layout identity does **not** prove CLMM. PancakeSwap V3 has no public source repository *(Phase 3.3, documented)* | **inferred** |
| model | `clmm` formula exists | **measured** (repo) |

**Proposed state under a strict standard:** `unresolved`. The mechanism rests on layout identity
plus the DEX name, and layout identity is explicitly not mechanism proof.

### 1.5 Every committed pool under a strict standard

Nine snapshot files, six distinct pools, four DEX ids. **Measured:** types are `clmm` × 7 and
`unknown` × 2; no committed pool is `cp`.

Program evidence below is **measured externally** in Phase 3.4 probes; it is not reproducible
from this repo's committed artifacts. Mechanism evidence is what the repo can show.

| pool | snapshots | recorded type | program evidence (external) | mechanism evidence in repo | model capability | evidence quality | state under strict evidence | missing to upgrade |
|---|---|---|---|---|---|---|---|---|
| `3ucNos4N…Uxv` SOL/USDC | 2026-12-02, 2026-12-04 | `clmm` | `CAMMCzo5…` | none (no program/layout/selector in snapshot) | `clmm` | program **measured-external**; mechanism **documented**; selector **absent** | `unresolved` | selector bytes + committed program/layout record |
| `FjuBy7jj…Jza` SPCX/USDC | 2026-12-04 | `clmm` | `CAMMCzo5…` | none | `clmm` | same | `unresolved` | same |
| `4sC7TFsm…nQy` USDT/USDC | 2026-12-02, 2026-12-04 | `clmm` | `HpNfyc2S…` | none; layout identity is non-discriminating | `clmm` | program **measured-external**; mechanism **inferred** | `unresolved` | selector bytes + authoritative source |
| `Czfq3xZZ…4zE` SOL/USDC | 2026-12-02, 2026-12-04 | `clmm` | `whirLbMi…` | none; `tickSpacing` absent, Splash ambiguity open | `clmm` | program **measured-external**; mechanism **unverified** | `unresolved` | `tickSpacing` + committed layout |
| `13MEx6gj…YF5` MU/USDC | 2026-12-04 | `unknown` | `LBUZ…` | none; DLMM is **documented** | none (DLMM) | program **measured-external**; mechanism **documented**; model **absent** | `verified-unsupported` **only if** external program evidence is admitted; otherwise `unresolved` | committed program + mechanism record |
| `DPAU7wDy…hgi` SKHY/USDC | 2026-12-04 | `unknown` | `LBUZ…` | none; DLMM is **documented** | none (DLMM) | same | same | same |

**Two standards, stated rather than assumed:**

- **Standard S (strict, selector-required):** a state is `verified-supported` only when program,
  layout and selector are recorded and reproducible. Under S, **zero committed pools are
  `verified-supported`**; the two Meteora pools are `verified-unsupported` if the external
  program reading is admitted, and `unresolved` if only the repo is admissible.
- **Standard D (documented single-mechanism program):** an authoritative vendor statement that a
  program implements exactly one mechanism counts as resolution. Under D, the two Raydium pools
  are `verified-supported`; Orca and Pancake remain `unresolved`; the two Meteora pools remain
  `verified-unsupported`.

The choice between S and D is a product-owner decision (Q3.5-1). It is not made here.

### 1.6 The contradiction, stated once

> Phase 3.4 §4.1 requires program + layout + selector. §4.3 derives the state from `pool.type`,
> which is a DEX-id lookup. No committed snapshot contains program, layout or selector. Therefore
> §4.3 cannot produce the state §4.1 defines, and the four-state machine is **not** derivable
> from the current snapshots.

---

## 2. A classification evidence registry

### 2.1 Does Stage A require one?

**Yes.** The current artifacts cannot distinguish `verified-supported` from `unresolved`, because
they contain only layer 1 and a coarse projection to layer 5. A registry is the smallest artifact
that can hold layers 2–4 and layer 6 without changing `snapshotHash`.

A registry keyed **only by pool address** is the wrong shape: it is an allowlist that cannot
classify a new pool. A registry keyed by **program + layout + selector rule**, with a per-pool
observation record, is more general and degrades safely (an unobserved pool is `unresolved`, not
`supported`).

### 2.2 Conceptual schema (not implemented)

```
Registry {
  registryVersion: string
  programs: {
    programId: string
    network: "solana"
    venueLabel: string
    documentedMechanisms: MechanismId[]   // may be > 1
    source: EvidenceSource[]
  }[]
  layouts: {
    programId: string
    space: number
    discriminator: string                  // hex, 8 bytes
    accountType: string                    // e.g. "Whirlpool", "PoolState", "LbPair"
    selectorFields: { name: string; kind: "u16" | "u8" | "enum"; values?: Record<string, MechanismId> }[]
    source: EvidenceSource[]
  }[]
  capabilities: {
    mechanismId: string
    model: "cp" | "clmm" | null            // null = no validated model
    formulaPath: string | null
    validated: boolean
    source: EvidenceSource[]
  }[]
  pools: {
    poolAddress: string
    network: "solana"
    observedProgramId: string
    observedSpace: number
    observedDiscriminator: string
    selectorReadings: { field: string; value: string; source: EvidenceSource }[]
    mechanism: MechanismId | null
    mechanismStatus: "verified" | "documented" | "inferred" | "unresolved"
    modelSupport: "supported" | "unsupported" | "none"
    unresolvedReasons: string[]
    supersedes?: string
    expiresAt?: string                    // optional freshness bound
  }[]
}

EvidenceSource {
  kind: "rpc-getAccountInfo" | "vendor-doc" | "source-code" | "coingecko-api"
  url?: string
  artifactPath: string | null             // null = not reproducible from this repo
  observedAt: string                      // ISO8601
  verificationStatus: "verified-in-repo" | "measured-external" | "documented-external" | "inferred"
}
```

The load-bearing fields are `artifactPath: null` and `verificationStatus`. They make the
difference between "we measured this once" and "a judge can check this" visible in the data
rather than in a comment.

### 2.3 Risks of a static allowlist

| risk | why it bites here | mitigation |
|---|---|---|
| **stale classification** | Orca's Splash Pool is the proof that one program can serve two mechanisms; a classification recorded before the mechanism existed is silently wrong | `observedAt` + optional `expiresAt`; default-deny on expiry; re-read selector when available |
| **pool address reuse / wrong identity** | an address is unique on one cluster, but a typo or a mislabelled snapshot binds evidence to the wrong pool; testnet and mainnet share address space | include `network`; bind by program+layout+selector, not address alone; cross-check `snapshot.pool.address` |
| **evidence drift** | vendor docs change; a program upgrade adds a mechanism | `registryVersion`; `supersedes`; treat `documented` as weaker than `verified`; re-verify on version change |
| **new pools** | an allowlist misses them | default state is `unresolved`; resolve through program/layout/selector, not per-address entries |
| **RPC outages** | cannot refresh a reading | serve the last committed reading with a `stale` flag; **never** upgrade a state on a failed read; never let a timeout become `supported` or `unsupported` |
| **unsupported account versions** | layout changes, decode fails | `unresolved` / availability `unsupported-version`; never fall back to `supported` |

The single most important mitigation is **default-deny**: absence of evidence is `unresolved`,
never `verified-supported`. Phase 3.4 §4.1 says this; the registry must enforce it structurally.

### 2.4 Hash-neutrality without pretending cryptographic binding

**Measured:** `snapshotHash` covers the snapshot minus `canonicalHash`; `resultHash` covers
`{engineVersion, snapshotHash, params, result}`. The registry is in neither. Changing a registry
entry moves neither hash.

That has two consequences, and both must be stated:

1. **It is hash-neutral.** The registry can gate presentation (which figures render, which state
   the page claims) without touching the arithmetic or any receipt.
2. **It is not bound to receipts.** A receipt does not commit to the registry, so a verifier
   cannot prove which registry entry produced the UI state. A tampered registry changes what is
   shown, not what is computed. **Do not describe the registry as tamper-proof or as receipt
   provenance.**

If binding is wanted without moving `resultHash`, the only honest route is a separate
`classificationRegistryHash` written **outside** the hash and cross-checked against a committed
registry file — the same pattern Stage B proposes for `poolType`/`dex`. That is still
consistency, not authenticity. Putting the registry **inside** the snapshot would move
`snapshotHash` and require re-recording every snapshot; that cost has not been approved.

The strongest honest sentence is: *"The registry is a reviewed, versioned, human-maintained
artifact. It is reproducible from the repo. It is not cryptographically bound to any receipt."*

---

## 3. Reconciling Stage A with the four-state machine

### 3.1 Exact derivation per state

The state must be a function of the registry and the snapshot, in this order:

1. **Availability first.** Load the snapshot. If `snapshot.pool` is missing or unusable, the
   availability axis (3.4) decides; no classification state is produced.
2. **Resolve identity.** Look up `snapshot.pool.address` (and `network`) in the registry. If no
   entry exists → `unresolved`, reason `no-evidence-record`. **Never** fall back to `pool.type`.
3. **Resolve mechanism.** If the entry has a program, a layout and selector readings that map to
   exactly one `MechanismId` → resolved. If the selector is absent, or maps to more than one
   mechanism → `unresolved`, reason `selector-absent` or `selector-ambiguous`.
4. **Check capability.** If resolved and `capabilities[mechanism].validated` → `verified-supported`.
   If resolved and no validated model → `verified-unsupported`.
5. **Check freshness.** If the entry is expired or marked `inferred` under a standard that
   requires `verified` → `unresolved`, reason `stale-evidence` or `evidence-below-standard`.
6. **Cross-check, never derive.** If `snapshot.pool.type` conflicts with the resolved mechanism
   family (`clmm` vs `cp`), emit a conflict finding and downgrade to `unresolved`. `pool.type` is
   a cross-check only; it is never the sole input.

This is the only derivation that satisfies §4.1. It cannot be implemented from `pool.type` alone.

### 3.2 Do current snapshots contain enough evidence?

**No.** **Measured:** 0 of 9 committed snapshots contain `programId`, `owner`, `tickSpacing` or
any selector field. `snapshot.pool` keys are exactly `address, name, dex, type, reserveInUsd,
poolCreatedAt, feeTier`. The `provenance` array records Coingecko API calls only; it does not
record chain reads.

So the current snapshots can support **one** distinction: the recorded `pool.type` (`clmm` /
`cp` / `unknown`). They cannot support the four-state machine, because they cannot distinguish
`verified-supported` from `unresolved`. Stage A as "snapshot + capability table" is therefore not
derivable from the current snapshots.

### 3.3 No silent `unknown → unsupported`

`type: "unknown"` means **the repo has no classification evidence**. That is `unresolved`, not
`verified-unsupported`. `verified-unsupported` requires positive evidence of a specific
unsupported mechanism (program + mechanism documented + no model). Collapsing the two repeats
A5's error at the state level: it tells the user "we know this is unsupported" when the truth is
"we do not know".

Concretely: from the repo alone, MU/USDC and SKHY/USDC are `unresolved`. They become
`verified-unsupported` only when the external program reading (`LBUZ…`) and the DLMM
documentation are admitted as evidence. That admission is a decision, not a fact.

### 3.4 A separate availability axis is required

`invalid-or-unavailable` is doing two jobs. They have different permanence, different retry
behaviour and different UI. Split it:

| condition | permanence | retry? | classification state | UI |
|---|---|---|---|---|
| account absent | permanent for this address at this moment (could be a wrong address) | one re-check, then stop | none | `invalid` |
| bytes present, decode fails (`malformed`) | permanent until decoder updated | no | none | `invalid` |
| owner/space known, layout version unknown (`unsupported-version`) | permanent for this build | no | none | `invalid` (evidence gap) |
| RPC timeout / rate limit (`unreachable`) | **temporary** | **yes, with backoff** | **none** | `retryable` — must not become a fact about the pool |
| mechanism unresolved | evidence gap; may be fixable | re-read when selector available | `unresolved` | `research-unavailable` |

**Answer to the brief's question:** a **separate retryable availability status** is required.
A rate limit is not a property of the pool. Encoding it as `invalid-or-unavailable` lets a
throttled RPC produce a confident wrong answer, which Phase 3.4 §4.1 itself warns against.

### 3.5 State × availability

The UI needs two orthogonal values, not one enum:

- `classification ∈ {verified-supported, verified-unsupported, unresolved}`
- `availability ∈ {ok, invalid-absent, invalid-malformed, invalid-unsupported-version, retryable-unreachable}`

`invalid-or-unavailable` from Phase 3.4 is the union of the last four; it should not be a single
classification state.

---

## 4. Audit of the 13 allegedly model-independent fields

### 4.1 What Phase 3.4 measured, and the limit of the claim

Phase 3.4 says switching `cp → clmm` on MU/USDC and SKHY/USDC changes **six of nineteen**
inspected fields and leaves thirteen byte-identical, including `health.band`. **Measured this
session** (re-run of the read-only model-scope probe, size $10,000, width 10%, 90 days): the
six/ thirteen split reproduces exactly.

But "byte-identical under this switch at these parameters" is not "model-independent". The
thirteen are **invariant under this specific switch**, not **independent of the IL model**. The
distinction matters most for the band, which is a function of the score, which is a function of
`ilPct`.

### 4.2 The thirteen fields, classified

Legend: **I** = invariant under this specific switch (measured); **G** = genuinely independent of
the IL model (by code path); **D** = dependent on other assumptions or data quality; **E** =
economically validated; **N** = not economically validated.

| field | I | G | D | E | N | why |
|---|---|---|---|---|---|---|
| `fee.low` | ✓ | ✓ | ✓ | | ✓ | computed from candles, fee tier and TVL band; never reads the IL model. Depends on one TVL snapshot and a default/user fee tier. |
| `fee.mid` | ✓ | ✓ | ✓ | | ✓ | same |
| `fee.high` | ✓ | ✓ | ✓ | | ✓ | same |
| `timeInRange` | ✓ | ✓ | ✓ | | ✓ | `fractionInRangeSeries(candles, bounds)`; independent of IL, dependent on the uniform-intraday assumption and the chosen width |
| `entryCost` | ✓ | ✓ | ✓ | | ✓ | slippage estimate + swap fee + gas + `swappedFraction`; independent of IL, dependent on the cost model and reserve depth |
| `exitCost` | ✓ | ✓ | ✓ | | ✓ | same |
| `rebalanceCount` | ✓ | ✓ | ✓ | | ✓ | `countExits(candles, bounds)`; independent of IL, dependent on the exit rule |
| `rebalanceCost` | ✓ | ✓ | ✓ | | ✓ | `computeRebalanceCost(swapCost, count)`; derived from the two above |
| `exitCount` | ✓ | ✓ | ✓ | | ✓ | alias of `rebalanceCount` in `assembleSummary` |
| `entryPrice` | ✓ | ✓ | | | ✓ | `candles[0].close`; a data input, not a model output; still not "validated" |
| `bounds.lower` | ✓ | ✓ | | | ✓ | `entryPrice × (1 − width)`; user-chosen width |
| `bounds.upper` | ✓ | ✓ | | | ✓ | `entryPrice × (1 + width)` |
| `health.band` | ✓ **at 10%/20% only** | **✗** | ✓ | | ✓ | band = f(total); total includes `scoreDrawdown(ilPct)`, which is model-dependent. See 4.3. |

**None of the thirteen is economically validated.** There is no independent realised-P&L dataset
in the repo, and no field has been checked against a real LP position. "Model-independent" and
"correct" are different claims; this document does not make the second.

### 4.3 The band counter-example (measured this session)

`computePositionHealth` builds four components; one is `scoreDrawdown(summary.ilPct)`. The band
is `safe ≥ 70`, `borderline ≥ 40`, else `out`. Because `ilPct` moves with the model, the band can
move whenever the total crosses a threshold.

Sweeping width 1–99% on SKHY/USDC (size $10,000, 90 days), **measured**:

| width | CP band | CP total | CLMM band | CLMM total | flip |
|---:|---|---:|---|---:|---|
| 3% | out | 36.99 | out | 33.36 | |
| **5%** | **borderline** | **43.13** | **out** | **39.66** | **yes** |
| 7% | borderline | 51.71 | borderline | 48.42 | |
| 10% | borderline | 60.45 | borderline | 57.43 | |
| 20% | safe | 73.08 | safe | 71.15 | |

MU/USDC did not flip at any width tested (the totals stay on the same side of every threshold).

**Consequence:** the Phase 3.4 sentence "the other thirteen … including `health.band` … are
byte-identical between the two models" is true at 10% and 20% and **false in general**. The band
is not a model-independent field; it is a model-dependent field that happened not to cross a
threshold at the tested parameters. This strengthens, rather than weakens, Phase 3.4's Q1
recommendation: a `safe` badge over an unsupported IL carries no signal about the defect, and at
some widths it is not even stable.

### 4.4 What may remain visible in `verified-unsupported` research output

Only fields that (a) do not read the IL model and (b) carry their own assumption line:

| keep visible | required disclosure |
|---|---|
| fee band (low/mid/high) | "TVL assumed constant at one snapshot; fee tier is a venue default or user input, not this pool's tier" |
| `timeInRange` | "assumes the day's volume is spread evenly across its price range" |
| `entryPrice` | "first candle close; the range is centred here, not on spot" |
| `bounds.lower/upper` | "user-chosen width; not a recommendation" |
| `entryCost`, `exitCost`, `rebalanceCost` | "depth-based slippage estimate, capped; swap fee and gas are configured inputs" |
| `rebalanceCount` / `exitCount` | "counts range exits under the exit rule; not a trading instruction" |
| `daysSimulated`, `interval` | "candle count and measured resolution" |

### 4.5 What must be withheld that Phase 3.4 did not list

Phase 3.4 lists IL, net, vs-HODL, cost threshold, band, Stability and Rolling. **Measured reads
of `app/src` and `core/` add three surfaces that also consume IL-derived fields:**

1. **The risk sentence under the verdict** (`core/verdict/risks.ts`). `lostMoney` reads
   `netUsd`, `feesNeverCoveredCosts` reads `breakEvenDay`, `slowCostThreshold` reads
   `breakEvenDay`. All three are IL-derived. It must be withheld or reduced to the
   model-independent rules (`timeOutsideRange`, `manyRebalances`) with a disclosure.
2. **The resolution panel** (`core/engine/resolution/resolution-gap.ts`) uses
   `summary.netUsd` and reports `netSignFlip`. It is IL-derived.
3. **The score audit / diagnosis panel** (`core/types/diagnosis.ts`, `core/engine/diagnosis/`)
   audits the health score, which contains `scoreDrawdown(ilPct)`. Its sentences inherit the
   defect.

There is no chart in `app/src` reading `DailyRow.ilPct` or `valueUsd` (**measured**: zero matches
outside `core/`), so the daily series is not currently rendered and needs no withholding. If a
chart is added later, its `ilPct`/`valueUsd` rows are IL-derived and must be gated too.

---

## 5. Strengthening Stage B

### 5.1 Required vs optional

`poolType` and `dex` must be **optional**. Making them required would reject every receipt written
before the change, including `tests/fixtures/receipt-sample.json`, and would turn a provenance
improvement into a breaking change for no gain. New receipts should include them; old receipts
should verify as before.

### 5.2 Missing-field behaviour

| receipt state | verifier result | finding |
|---|---|---|
| both absent | `MATCH` | none; optional note "receipt predates classification fields" (not a finding) |
| both present and equal to snapshot | `MATCH` | note "classification metadata consistent with snapshot" |
| one or both present and different | `MISMATCH` | finding naming both values; exit code non-zero |
| present with wrong type | `MISMATCH` | finding from `describeReceiptProblems` (shape check) |

### 5.3 Consistency, not truth

Cross-checking `receipt.poolType` against `snapshot.pool.type` proves **the receipt and the
snapshot agree**. It does **not** prove the mechanism, because `snapshot.pool.type` is itself
`inferPoolType(dex)`. Stage B upgrades "asserted, undetectable lie" to "asserted, and consistent
with committed data". That is real progress and it is not mechanism truth. The verifier must say
"consistent", never "correct".

### 5.4 What `resultHash` does and does not prove

`resultHash` is a **recomputable content hash**, not a signature. **Measured:** a receipt with
`poolType: "cp"` (a lie) still prints `MATCH`; repointing `pool` to another pool prints
`MISMATCH` only because the snapshot hash changes. Anyone can edit a snapshot and recompute a
matching hash. So:

- it proves the engine reproduces the result from the named snapshot and params;
- it proves internal consistency;
- it does **not** prove authenticity, authorship, immutability or mechanism truth.

Only an external anchor (the on-chain memo that `scripts/stamp.mjs` would write, never run here)
would add tamper-evidence. Do not call `resultHash` tamper-proof.

### 5.5 Acceptance criteria for a future Stage B implementation

1. `Receipt` gains `poolType?: PoolType` and `dex?: string | null`.
2. `buildReceipt` copies them from `snapshot.pool`, not from `params` or `result`.
3. The hash payload stays exactly `{engineVersion, snapshotHash, params, result}`.
4. `describeReceiptProblems` accepts absence; if present, requires the correct type.
5. The verifier compares present values to `snapshot.pool.type` / `.dex`; a difference is a
   finding and a non-zero exit.
6. Absence produces no finding and does not change `MATCH`.
7. `tests/fixtures/receipt-sample.json` is unchanged and still verifies `MATCH` with no finding.
8. Tests cover: present-match, present-mismatch (each field), absent, wrong-type.
9. No `programId`, `mechanism`, `modelSupport` or `tickSpacing` field is added.
10. The UI renders classification from the snapshot, not from the receipt (single source).
11. The docs and the verifier wording say "consistent with the snapshot", not "proven".

---

## 6. `engineVersion` semantics

### 6.1 What it is today (measured)

- `simulate` sets `engineVersion: input.config.version` (`core/engine/simulate.ts`).
- `buildReceipt` hashes `engineVersion` into `resultHash`.
- The verifier reports a finding when `receipt.engineVersion !== config.version`
  (`scripts/lib/verify-report.mjs`).

So `engineVersion` is **the config file's version string**, used simultaneously as the engine
identity and the config schema version. That conflation is the root of the ambiguity.

### 6.2 Proposed scope

| concern | covered by `engineVersion`? | why |
|---|---|---|
| simulation arithmetic (IL, fee, cost, score) | **yes** | changes the output for the same input |
| model-selection logic (`selectModel`) | **yes** | changes which formula runs |
| economic assumptions baked into code | **yes** | changes the output |
| `config.json` defaults | **yes, today**, because `engineVersion = config.version`; this is the conflation to fix | a default change alters output |
| classification evidence / registry | **no** | outside the engine; gates presentation only |
| receipt serialization | **only if** it changes the hash payload or canonicalization | otherwise no |
| presentation-only logic (copy, render state, withheld figures) | **no** | does not change `result` |

Recommended split (not implemented, no bump):

- `engineVersion` = semver of the arithmetic + model-selection core.
- `configVersion` = the config schema/defaults version (already `1.0.0` in `config.json`).
- `classificationRegistryVersion` = the registry version, outside both hashes.

### 6.3 Invalidate vs do not invalidate

**Must invalidate existing receipts:** any change to `simulate` arithmetic, `selectModel`, the
hash payload, the canonicalization, or a default that changes output. These change the number a
receipt claims.

**Must not invalidate:** UI copy, render states, withheld figures, the registry, verifier
findings that do not alter recomputation, documentation.

**Do not bump the version in this task.** Phase 3.4 Q9 already recommends one coordinated bump at
the end of Stage C, if Stage C ever happens.

---

## 7. Final decision matrix and readiness

### 7.1 Pool by pool

"Strict" = Standard S from §1.5 (selector required). "LP simulation" means full `simulate` with
IL, net, band and receipt. "Research analytics" means the model-independent figures in §4.4.

| pool | current state (Phase 3.4) | state permitted under strict evidence | LP simulation allowed? | research analytics allowed? | missing evidence | receipt allowed? |
|---|---|---|---|---|---|---|
| `3ucNos4N…` SOL/USDC | `verified-supported` | `unresolved` | **no** (strict) / yes under Standard D | no under Phase 3.4 policy; the figures exist and are model-independent | selector + committed program/layout | **no** (strict) / yes under D |
| `FjuBy7jj…` SPCX/USDC | `verified-supported` | `unresolved` | **no** (strict) / yes under D | same | same | **no** (strict) / yes under D |
| `4sC7TFsm…` USDT/USDC | `verified-supported` | `unresolved` | no | no | selector + authoritative source | no |
| `Czfq3xZZ…` SOL/USDC | `verified-supported` | `unresolved` | no | no | `tickSpacing` + committed layout | no |
| `13MEx6gj…` MU/USDC | `verified-unsupported` | `verified-unsupported` (registry) / `unresolved` (repo only) | no | **yes** (model-independent only) | committed program + mechanism record | no |
| `DPAU7wDy…` SKHY/USDC | `verified-unsupported` | same | no | **yes** (model-independent only) | same | no |

Note the asymmetry the matrix exposes: under strict evidence **no pool may produce a receipt**,
including the two the product currently demonstrates. That is the honest consequence of Standard
S, and it is why the standard itself must be decided before Stage A is built.

### 7.2 Is Stage A implementation-ready?

**No.**

The hash-neutral UI mechanics are ready in principle: the state can be derived without moving
`resultHash`, and withholding is a render-layer change (Phase 3.4 §5.3). But the *state function*
is not ready, because the evidence it needs is not in the artifacts, and two Phase 3.4 premises
are now known to be weaker than stated.

### 7.3 Exact blockers

1. **No program/layout/selector evidence in any committed artifact.** Measured: 0 of 9 snapshots
   contain them. Stage A cannot distinguish `verified-supported` from `unresolved`.
2. **`pool.type` is a DEX-id inference.** The §4.3 capability-table derivation cannot implement
   the §4.1 definition; using it would reintroduce A5 at the state level.
3. **The evidence standard is undecided.** Standard S yields zero supported pools; Standard D
   yields two. Stage A's behaviour changes completely between them.
4. **The registry has no owner, schema sign-off or versioning decision.** Without default-deny
   and `verificationStatus`, it becomes a second hand-maintained allowlist.
5. **The availability axis is not designed.** A rate limit must not become a classification fact.
6. **`health.band` is not model-independent in general.** Measured flip at width 5% on
   SKHY/USDC. The "keep the band" option is unsafe; Q1 must be answered, and the answer affects
   the whole policy.
7. **Three IL-derived surfaces are missing from the Phase 3.4 withhold list:** the risk sentence,
   the resolution panel, the score-audit panel.
8. **Stage B acceptance criteria are unsigned.**
9. **No decision on where program evidence lives:** a committed registry (hash-neutral,
   not bound) or new snapshot fields (moves `snapshotHash`, re-record required).

### 7.4 Minimum to close

- Decide **S vs D** (Q3.5-1).
- Approve the registry schema, default-deny, and `verificationStatus` semantics.
- Approve the availability axis and the retry policy.
- Approve withholding the band **and** the three extra IL-derived surfaces.
- Approve the Stage B acceptance criteria in §5.5.
- Decide whether program evidence is a committed registry or a snapshot change.
- Answer Phase 3.4 Q1–Q10, especially Q1 (may a `safe` band appear over an unsupported IL?).

None of these is an implementation approval.

---

## 8. Verification report

### 8.1 Engineering status (this task)

| check | result |
|---|---|
| HEAD | `78600d8967594238add50a3a92d3796c5d6064ac` |
| working tree | **33 modified tracked files, 21 untracked** (20 pre-existing + this document). The 33 modifications are pre-existing (latest mtime `2026-12-05 21:37`, before this session); this task changed none of them. |
| files changed by this task | **one new file only:** `docs/decision-package-phase3-5-classification-evidence-contract.md` |
| Phase 3.4 document | untouched (mtime `2026-12-06 00:48:07`, before this session) |
| tests | **3089 passed / 211 files** (74.73s) |
| `tsc --noEmit` | **EXIT 0** |
| eslint | **EXIT 0** |
| architecture | **219 files / 521 files / 121 source (104 tested, 17 exempt) — pass** |
| guards | **13 held, 5 controls clean** |
| receipt verify | **MATCH**, `snapshotHash cf751e6a…`, `resultHash c7ade67e…` |
| tamper probes | extra `poolType:"cp"` + `dex:"meteora"` + `programId` → **MATCH** (extras ignored); repoint pool → **MISMATCH** (exit 1) |

### 8.2 Data-quality status (G1–G5)

These are the Phase 0 gate verdicts recorded in `docs/gates.md`; they are **not** re-measured by
this task and `gate-facts.ts` was not touched.

| gate | verdict | evidence (documented) |
|---|---|---|
| G1 — OHLCV volume is USD | **PASS** | ratio 1.0340 |
| G2 — `pool_fee_percentage` populated | **FAIL** | 0 of 12 pools, 7 DEXes |
| G3 — OHLCV depth ≥ 730 days | **FAIL** | best 625 candles; typical 183 |
| G4 — tokenized-stock pools usable | **PASS** | 20 pools > $50k, ≥ 90 candles |
| G5 — `trades/range` usable | **PASS** | 300/300 trades with USD volume |

**Known divergence (deferred, unchanged):** a live run measures G2 `0 of 10` and G3 best depth
`220`, while `gate-facts.ts` publishes `0/12`, `625`, `183` pinned to `docs/gates.md` by
`tests/unit/app/methodology/gate-facts.test.ts`. This is a **data-quality** discrepancy, not an
engineering failure, and it is out of scope here.

### 8.3 The separation

Engineering status is **green**: tests, types, lint, architecture, guards and the receipt
verifier all pass, and no tracked file moved. Data-quality status is **mixed**: G2 and G3 still
fail, and the published gate facts disagree with the latest live run. Neither result is allowed
to stand in for the other.

---

## 9. Evidence discipline

### 9.1 Material claims and their labels

| claim | label |
|---|---|
| `pool.type` is `inferPoolType(dex)` | **measured** (code read) |
| 0 of 9 snapshots contain program/layout/selector | **measured** (repo scan) |
| types: `clmm` × 7, `unknown` × 2, `cp` × 0 | **measured** |
| program IDs per pool | **measured externally** (Phase 3.4 probes; not in repo) |
| Orca Splash shares program + layout, differs by `tickSpacing` | **documented** (Phase 3.4), selector **unverified** |
| `PoolState` spans five programs including a constant-product program | **measured** (Phase 3.4) |
| 13 of 19 fields byte-identical at 10%/20% | **measured** (this session) |
| `health.band` flips at width 5% on SKHY/USDC | **measured** (this session) |
| none of the fields is economically validated | **inferred** from the absence of a realised-P&L dataset |
| registry is hash-neutral | **measured** (hash payloads) |
| registry is not bound to receipts | **measured** (hash payloads) |
| `resultHash` is recomputable, not tamper-proof | **measured** (tamper probes) |
| Stage A is not implementation-ready | **inferred** from 1–9 above |

### 9.2 Prohibitions honoured

- **No program owner or discriminator is treated as mechanism proof.** §1.4 and §1.5 keep the
  distinction; Standard S requires the selector.
- **No model-independent field is called economically validated.** §4.2 marks all thirteen `N`.
- **No receipt hash is called tamper-proof.** §5.4 states what it does and does not prove.
- **No forced-CLMM figure is called a DLMM result.** This document does not use the sensitivity
  figures as DLMM outcomes; it treats them as model sensitivity only.
- **No disclaimer is claimed to make an unsupported result safe.** §4.3 and §7.3 say the band is
  unsafe because it carries no signal, not that a caveat fixes it.
- **Nothing is marked approved.**

---

## 10. Required conclusion

**1. Is the four-state policy logically sound?**
The four states are the right *distinctions*: `verified-supported`, `verified-unsupported`,
`unresolved` and an availability outcome are genuinely different claims, and collapsing
`unresolved` into `unsupported` would repeat A5. The policy is **logically sound but not
internally consistent as written**: §4.1 defines the state by program + layout + selector, while
§4.3 derives it from `pool.type`. Those are different functions. Fix the derivation, keep the
states.

**2. Is Stage A derivable from the current snapshots?**
**No.** The snapshots contain `pool.type` (a DEX-id inference) and nothing about program, layout
or selector. Measured: 0 of 9 snapshots contain those fields. Stage A needs a registry or new
snapshot fields before it can distinguish `verified-supported` from `unresolved`.

**3. Which committed pools are actually `verified-supported` under strict evidence?**
**None**, if strict means selector-required (Standard S). Under a documented-single-mechanism
standard (Standard D), the two Raydium CLMM pools (`3ucNos4N…`, `FjuBy7jj…`) could qualify; Orca
and Pancake remain `unresolved`; MU/USDC and SKHY/USDC are `verified-unsupported` only if the
external program reading is admitted. The choice of standard is a product-owner decision.

**4. Which outputs can remain visible without misleading users?**
Only the fields that do not read the IL model, each with its assumption: the fee band,
`timeInRange`, `entryPrice`, the bounds, the cost terms, and the exit/rebalance counts. IL, net,
vs-HODL, cost threshold, `health.total`, `health.band`, the risk sentence, the resolution panel
and the score-audit panel must be withheld for `verified-unsupported`. "Model-independent" is not
"economically validated"; every kept field still carries its data-quality caveat.

**5. Is Stage B sufficient for the claimed provenance?**
**No, not for mechanism truth.** `poolType` and `dex` are snapshot-backed and can be
cross-checked, which upgrades an undetectable assertion to a consistency check. But the snapshot's
`type` is itself a DEX-id inference, so Stage B proves *agreement with committed data*, not
*correct classification*. It is sufficient for a modest, honest provenance claim and insufficient
for a judge-grade claim that the mechanism was verified.

**6. Is Stage A ready for implementation?**
**No.** The blockers are: no program/layout/selector evidence in committed artifacts; the
`pool.type` derivation cannot implement the state definition; the evidence standard (S vs D) is
undecided; the registry has no approved schema, owner or versioning; the availability axis is not
designed; `health.band` is not model-independent in general (measured flip); three IL-derived
surfaces are missing from the withhold list; and Stage B's acceptance criteria are unsigned.
None of this is an implementation approval, and no implementation should begin until the owner
answers the questions in §7.4.
