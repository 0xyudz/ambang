# Ambang — threat model, as built

**Status:** describes the implementation at HEAD `484a0d0` plus the uncommitted Stage C.1
repair and its Stage C.1.1 corrections. It is a statement of what the code does, not of
what it is intended to do.

**What this document is for.** The Stage C independent review returned
`PASS WITH LIMITATIONS — THREAT MODEL MUST BE NARROWED`. This is that narrowing. Every
claim below is one the implementation can support, and every gap is named rather than
left for a reader to infer from an absence.

**What changed in Stage C.1.1.** The independent Stage C.1 review measured two places
where this document was still wider than the instrument: the structural scan credits gate
evidence **per file, not per call** (§8), and the pin guard was not on any routine
verification path (§6). Both are corrected here, and four further Low findings are
recorded as limits rather than repaired (§8.2–§8.4, §6).

**What it is not.** A security proof, a penetration test, or a claim that Ambang is
tamper-proof. It is the set of guarantees a judge should hold us to, and the set of
guarantees they should *not*.

---

## 1. The one-paragraph version

Ambang is a static browser application that simulates an LP position from committed
snapshot data and emits a receipt. **Authorization executes in the browser.** The
verifier checks that a receipt's registry and evidence are *internally consistent* with
what the receipt itself claims — it does not, and cannot, check that those claims are
*authentic*. A reader who runs a modified client can bypass every application-level
check, because there is no server and no signature to enforce anything. What survives a
modified client is recomputation: a receipt's `resultHash` can be re-derived from the
committed snapshot by anyone, offline, with no trust in Ambang's code beyond the
algorithm. Hashes prove **integrity relative to the bytes supplied**, not authorship.

---

## 2. Authorization executes in the browser

This is the load-bearing fact, and Phase 3.12 §11.2 records it as a design decision
rather than an oversight.

`classify()` and `authorizeRun()` run in the page, in the same JavaScript context as the
UI. The gate is real in the sense that matters for *accidental* misuse: every engine
surface carries a `RunGate`, `requireRun` throws on a refused gate, and
`stage-c-no-bypass.test.ts` shows structurally that every production file which reaches
`simulate()` also contains gate evidence, unless it is allowlisted with a stated reason.
That evidence is credited **per file**, not per call expression — §8 says exactly what
that costs. It is a guarantee about the *repository* at that granularity, not a
call-by-call proof.

It is not a guarantee about the *running client*. A reader who opens dev tools, edits the
bundle, or serves a modified copy of the app can call `simulate()` directly. No amount of
client-side structure prevents this, and this document does not pretend otherwise.

**Consequence for judging:** the classification gate is evidence that Ambang's *own code
paths* are disciplined. It is not evidence that a receipt a reader holds was produced by
those paths. Only recomputation speaks to that, and recomputation speaks to the
arithmetic, not the authorization.

---

## 3. Consistency is checked; authenticity is not

These are different properties and the difference is the whole threat model.

| property | checked? | by what |
|---|---|---|
| the snapshot file matches its stored `canonicalHash` | **yes** | `verifyResult`, `scripts/verify.mjs` |
| the receipt's `resultHash` recomputes from the snapshot and params | **yes** | `recomputeReceipt` |
| a legacy receipt's canonical field values were pinned before v2 existed | **yes** | `decideLegacyPin` (P3) |
| the authorization's `registryHash` names a registry the receipt's claims agree with | **partially** — see below | `classify` at issuance time only |
| the registry itself is the registry Ambang published | **no** | — |
| the evidence artifacts are the ones Ambang published | **no** | — |
| the receipt was minted by Ambang's own deployment | **no** | — |
| the receipt's author is who it claims to be | **no** | — |

The "partially" row is the one worth stating carefully. At issuance time, `classify()`
reads the committed registry and evidence and refuses with a named rule when they are
inconsistent. That check is real *at the moment it runs*. But the resulting receipt only
records the **hashes** it was authorized against; a verifier reading the receipt later
compares the receipt to itself. Nothing re-reads the registry and confirms that
`registryHash` is a registry Ambang ever published.

**Why this is not fixable by a client-side change.** Confirming authorship requires
either a server that signs, or a key held somewhere the reader does not control. Ambang
has neither. Stating the gap is the honest option; adding a check that *looks* like it
closes the gap would be worse than the gap.

---

## 4. A modified client can bypass application-level enforcement

Stated plainly because it is the single most likely misreading of Stage C.

Every control described in §2 and §3 is enforced by JavaScript the reader's browser is
running. That JavaScript is served from a static host and is not signed. Therefore:

- A reader who edits the bundle removes the gate.
- A reader who writes their own script against `dist/engine.mjs` calls `simulate()` and
  `buildIssuanceReceipt()` directly, with any authorization they like.
- A reader who serves a copy of the app can produce receipts indistinguishable in shape
  from Ambang's.

**What still holds against such a reader:** the *arithmetic*. A receipt they produce
either recomputes from the committed snapshot or it does not. `scripts/verify.mjs` answers
that question without trusting the app, without a key, and without a network call. That is
the claim Ambang is entitled to make, and it is the one the UI makes.

**What does not hold:** that the receipt was authorized. See §5.

---

## 5. Hashes prove integrity relative to supplied bytes, not authorship

Every digest in this project answers one question: *do these bytes match that digest?*

- `snapshotHash` — do the snapshot bytes match?
- `resultHash` — does the engine, run on those bytes with those params, produce this hash?
- the full-receipt pin — do the receipt's **canonical field values** match a digest
  committed before v2 existed? The digest is taken over the canonical form of the
  receipt's seven non-`resultHash` keys, not over the file's bytes on disk. Re-indenting
  or minifying a receipt does not change its pin; changing one character of one field
  value does.

None of them answers *who produced the bytes*. A hash is a function of its input; anyone
holding the same input produces the same hash. That is what makes verification possible
offline, and it is exactly why a hash cannot establish authorship.

**The pin set does not change this.** P3 rejects a legacy receipt whose canonical field
values are not in `data/receipts/legacy-pins.json`. That is a commitment made by the
repository, and it is protected by repository review — see §6. It is not a signature.

**The measured limit, restated.** Phase 3.10 §2.2 measured it: a receipt re-minted with
the fixture's own `resultId` **and** `createdAt` has the same canonical field values, so it
carries the same pin. No pin can separate two receipts whose fields are identical. The pin
set limits the blast radius of replays; it does not close the issuance question. The type
split (`IssuanceAuthorization` is not constructible from a legacy receipt) is the closure,
and it too is a compile-time and runtime control inside the client.

---

## 6. The pin set is protected by review, not by cryptography

`data/receipts/legacy-pins.json` is append-only by policy (P4). What enforces that:

| control | what it does | what it does not do |
|---|---|---|
| `scripts/check-pins.mjs` (`npm run check:pins`) | fails if a pin was removed, changed, or added without amending `FROZEN_PINS` | detect an edit that changes both files together |
| `scripts/check-guards.mjs` (`npm run check:guards`) | runs `check:pins` as part of the guard battery, so `npm test` fails on a pin edit too | detect an edit that changes both files together |
| `tests/unit/scripts/legacy-pin-policy.test.ts` | proves the guard reports each of those cases | prove the committed file is the reviewed one |
| repository review | a human reads the diff | — |

**How the check reaches the routine workflow.** `check:pins` is a standalone script, and
for a while it was *only* that: nothing in `npm test`, `npm run check:guards`, or the
RUNBOOK battery called it, so a smuggled pin left the whole suite green. It is now a step
inside `scripts/check-guards.mjs`, which the RUNBOOK battery already runs after every
session. A pin that was removed, changed, or added without a matching `FROZEN_PINS`
amendment therefore fails `npm run check:guards` and `npm test`. That is a wiring change,
not a new cryptographic control: it closes the "nobody remembered to run it" gap, not the
"edit both files" gap.

**The trusted assumption, stated exactly:** the pin set is trustworthy because the
repository is trustworthy. Both the pin file and the frozen list live in the same
repository, so whoever can edit one can edit the other. The guard raises the cost of a
silent edit from "one file" to "two files that must move together in one diff", and that
is all it does.

**What a pin entry's `resultId` is, and is not.** Each entry carries a `resultId` beside
its digest. That label is **descriptive only**: the membership test compares digests, and
nothing checks the label against the receipt's own `resultId`. A pin whose label reads
`SOMEONE-ELSE` still accepts the fixture (measured). The label exists so a human reading
the diff can tell which receipt a pin belongs to; it is not an identity field and must not
be treated as one.

**Phase 3.12 §8.4 proposed a release manifest** recording `legacyPinsDigest` so a reviewer
can confirm the pins they read are the pins that were reviewed. **That manifest does not
exist.** It is not implemented here, and this document must not be read as claiming it.

---

## 7. U3 and U9 remain unimplemented

Phase 3.12 §11.2 lists the unimplemented items. Two matter for this threat model.

| id | what it would provide | status |
|---|---|---|
| **U3** | on-chain attestation of a receipt, so authorship is checkable | **not implemented** |
| **U9** | a cryptographic link between a receipt and the deployment that issued it | **not implemented** |

`scripts/stamp.mjs` writes a memo to chain when run, and it has **never been run** for
this submission. No on-chain memo exists, so no receipt in this repository has an
authenticity link. `scripts/verify.mjs --signature <sig>` reads a memo when one is
supplied and reports it; with no memo, it reports the chain check as not performed. That
is a reader-supplied input, not an Ambang guarantee.

---

## 8. What the Stage C.1 controls do and do not establish

| control | establishes | does not establish |
|---|---|---|
| P3 pin enforcement | an unpinned legacy receipt is refused, so a v2 receipt stripped to legacy shape does not verify | that a *pinned* receipt was authorized |
| P4 append-only guard | a pin edit fails the routine verification battery, so it cannot be silent | that the pin file cannot be edited |
| P6 legacy label | a legacy receipt is not presented as a current verified result | that a legacy receipt's numbers are wrong (they recompute) |
| F4 structural scan | every production **file** that reaches the engine also contains gate evidence, for the shapes and the granularity the analyzer understands | that every **call** is gated; that no bypass exists |
| F2 wording | the builder's guard is described as a **structural** check | that the authorization is authentic |

### What the analyzer does catch

`scripts/lib/source-scan.mjs` parses with the TypeScript compiler and resolves bindings, so
it catches aliased imports, re-exports, comment-only gates and discarded gate results.
`tests/integration/stage-c-scan-controls.test.ts` measures that reach with one negative
control per previously demonstrated bypass. The six, all still held:

| # | control | how it is caught |
|---|---|---|
| 1 | `import { simulate as runEngine }` then `runEngine(x)` | binding resolution: the alias is known to name the engine |
| 2 | `import { buildIssuanceReceipt as mint }` then `mint(f)` | same resolution, against the issuance module |
| 3 | `export { buildIssuanceReceipt as mint } from …` | a re-export is reported even though nothing is called |
| 4 | `// requireRun covers this path` | comments do not exist in an AST |
| 5 | `const g = gateRun(x);` with `g` unused | recorded as *discarded*, not as a check |
| 6 | `export { simulate as go }` then `import { go }` elsewhere | the export fixpoint follows the chain to the real caller |

### The scanner's unit is the file, not the call

This is the most consequential limitation and it was understated until the Stage C.1
review measured it. `scripts/lib/source-scan.mjs` answers, for one file: *does this file
contain an engine call?* and *does this file contain a gate whose result is used?* If the
first answer is yes and the second is yes, the file is recorded as gated — **once**, for
the whole file.

So the guarantee is:

> **every production file that reaches the engine also contains gate evidence, or is
> allowlisted with a stated reason.**

It is **not**:

> every call to the engine is preceded by a gate check.

Concretely, all of the following are recorded as `gated=true` with **zero violations**,
because each file contains one used gate and one or more engine calls (all measured against
the real analyzer):

| shape | what the file contains | why it passes |
|---|---|---|
| same-file multiple calls | one `requireRun` + two `simulate()` calls | the second call is credited by the first call's gate |
| gate after the call | `simulate(x)` then `requireRun(gate)` | **ordering is not modelled**; only presence |
| unreachable gate | `if (false) { requireRun(gate); } simulate(x)` | **control-flow reachability is not modelled**; a syntactically present gate counts |
| gate stored, not tested | `const box = { gate: gateRun(x) }; simulate(y)` — likewise an array, a call argument, or `void gate` | the gate's result is *referenced*, which the analyzer reads as "used" |
| gate in another function | `function check(x) { const g = gateRun(x); return g; } function go(y) { return simulate(y); }` | per-file credit: the gate exists in the file, the call exists in the file |

A discarded gate *is* caught — `const g = gateRun(x);` with `g` never referenced produces
`computes a gate but discards it` — but only that exact shape. The `void gate` variant
defeats it, because the identifier appears in an expression.

Every row of that table is pinned by a test in
`tests/integration/stage-c-scan-granularity.test.ts`, which asserts that the scan reports
**zero violations** for the shape. If a later change makes the analyzer catch one, that
test fails — and the right response is to delete the row from this document and the case
from the test, not to weaken the analyzer to keep the table true. The file also carries the
positive control (a gate discarded with no reference at all **is** reported), so a broken
instrument that returned "clean" for everything cannot pass it.

The current tree is nevertheless clean **by manual inspection, not by the scan alone**:
all nine caller files were read one by one, and each engine call is either preceded by a
`requireRun` on the same request's gate, or belongs to an allowlisted file whose reason
still holds. §8.1 records that inspection.

### 8.1 Manual confirmation of every current caller

Measured over the 372 production files the scan walks (`core`, `adapters`,
`application`, `app/src`, `scripts`, `config`): **9 caller files, 10 engine call
expressions, 2 issuance sites, 0 builder re-exports, 0 violations, 0 stale allowlist
entries.**

| file | calls | gate evidence | how the call is actually gated |
|---|---|---|---|
| `core/engine/rolling/outcomes.ts` | 1 | `requireRun(gate)` at line 61 | `computeOutcomes` takes a `RunGate` and checks it before enumerating windows; `outcomeAt` is a local helper only reachable from there |
| `core/engine/stability/stability-row.ts` | 1 | `requireRun(input.gate)` at line 54 | `computeRow` requires the gate on its own input, not from a caller, so a direct call is still gated |
| `application/compare-venues.ts` | 1 | `requireRun(request.gate)` at lines 84 and 180 | checked at the request boundary *and* inside `trySimulate`, immediately before the call |
| `application/compute-resolution-gap.ts` | 1 | `requireRun(request.gate)` at line 87 | checked at the request boundary before any arithmetic |
| `application/run-simulation.ts` | 1 | `gateRun` at line 150, refusal thrown at 159 | the authorization is computed from evidence, and `simulate` at 109 runs after it |
| `app/src/pages/judge-lab/check-fee.ts` | 2 | `requireRun(target.gate)` at line 100 | checked at the boundary of the loop that contains both calls |
| `app/src/pages/judge-lab/check-hash.ts` | 1 | `requireRun(target.gate)` at line 132 | checked immediately before the call, and its return value is used |
| `application/verify-result.ts` | 1 | **allowlisted** | replays a receipt that already carries an authorization; issuance is a different question |
| `scripts/verify.mjs` | 1 | **allowlisted** | the offline CLI; it mints nothing and its input is a receipt file |

The two allowlist entries are the only ungated callers, and both are verifiers rather than
issuance paths. `staleAllowlistEntries` is empty, so neither exemption is a leftover.

### The shapes the analyzer does not see at all

Beyond the granularity limits above, these are invisible:

1. a call through a computed key: `mod["sim" + "ulate"](…)`,
2. a call assembled by `eval` or `new Function`,
3. a value reached through an object literal: `const fns = { simulate }; fns.simulate(…)`,
4. a re-export of a **default** export,
5. a CommonJS `require`,
6. a **static** `import … from "dist/engine.mjs"` in a `.mjs` file: `dist/` is outside the
   scanned tree, so such a file is not a caller at all. No production file does this today
   (verified: zero static `dist/` imports under the production directories). The dynamic
   form `import(pathToFileURL(...))` that `scripts/verify.mjs` uses **is** caught.

Items 1–5 are the five limitations the Stage C review already recorded, and they are
unchanged. Item 6 is the Stage C.1 finding.

A green scan means *no bypass of the shapes the analyzer understands, at the granularity
of a file*. It is **not** a proof that no bypass exists, and no report or page may describe
it as one.

### 8.2 The legacy label exists but is not reachable today

`ReceiptFooter` renders a `LEGACY RECEIPT` note when `isLegacyReceipt()` is true, and
`verify-report.mjs` prints the banner for a legacy receipt. Neither is reachable from the
shipped application: there is no receipt import path — no file input, no drag-and-drop, no
`FileReader`, no `localStorage` read of a receipt — and the result page only ever renders
`run.receipt`, which `runSimulation` produced as an `IssuedReceipt` (always v2, always
carrying an authorization). `verifyResult` has no production caller outside the tests.

So P6 is implemented and tested, but **dormant**: it will start mattering only if a
receipt-import surface is ever added, which is explicitly out of scope here. Separately,
`isLegacyReceipt()` uses `!Object.hasOwn(receipt, "schema")`, a weaker discriminator than
`readReceiptShape`, so a hybrid receipt (a `schema` with no `authorization`) would render
with no legacy note — the CLI refuses that same receipt earlier, but the app does not run
the CLI.

### 8.3 Build facts describe the working tree

`app/src/state/build-facts.ts` publishes **109 core modules / 246 test files**. Those are
counts of the **working tree**, which at the time of writing contains the uncommitted
Stage C.1 and C.1.1 work. HEAD `484a0d0` contains **91 / 211**. The numbers are not stale
relative to the code a reader can run — `npm run facts` and the `check` commands the
methodology page prints both reproduce 109/246 — but they are not yet true of the commit
history. They move when the working tree is committed, and this document does not claim
otherwise. (The review recorded 109/244 before Stage C.1.1 added two test files; the pair
moves together.)

### 8.4 `dist/data/receipts/receipt-sample.json` survives a rebuild

`vite.config.ts` copies `data/` into `dist/` with `cpSync` and no prune step, and
`vercel.json` publishes `dist/`. A file that existed in `dist/data/receipts/` from an
earlier build therefore persists across rebuilds. One does: `receipt-sample.json` (580 B,
byte-identical to `tests/fixtures/receipt-sample.json`) sits in `dist/data/receipts/` while
`data/receipts/` itself contains only `legacy-pins.json`. Nothing reads it — the verifier
reads `data/`, not `dist/data/` — and it is harmless, but a deploy would serve a receipt
file that is not in the repository. It is a pre-existing build-configuration artifact, not
a Stage C.1 regression.

---

## 9. What a judge can verify, and how

Given a receipt file, offline, with no key and no network:

```bash
npm run build:engine        # builds dist/engine.mjs from source
node scripts/verify.mjs <receipt.json>
```

This re-reads the committed snapshot, re-runs the engine with the receipt's params, and
re-derives `resultHash`. Exit 0 means the arithmetic reproduces. For a legacy receipt it
additionally reports the P3 pin verdict, and refuses with `legacy-receipt-unpinned` when
the receipt's canonical field values were never committed.

**This is the claim Ambang is entitled to make.** It is narrow, it is checkable, and it
does not depend on trusting the browser bundle, the server, or this document.

---

## 10. Summary of guarantees

| # | guarantee | holds? |
|---|---|---|
| G1 | a receipt's `resultHash` recomputes from the committed snapshot, offline | **yes** |
| G2 | a snapshot file matches its own stored hash | **yes** |
| G3 | an unpinned legacy receipt is refused with `legacy-receipt-unpinned` | **yes** |
| G4 | every production **file** that reaches the engine also contains gate evidence, or is allowlisted with a stated reason — for the shapes and the granularity the analyzer sees | **yes**, per file only |
| G5 | a pin cannot be removed or changed without a failing routine check and a visible diff | **yes** (review control) |
| G6 | the authorization was produced by `classify()` in Ambang's deployment | **no** — browser-side |
| G7 | the registry and evidence are the ones Ambang published | **no** — hashes only |
| G8 | the receipt's author is identified | **no** — U3/U9 unimplemented |
| G9 | a modified client cannot produce a receipt | **no** — it can |

G6–G9 are the narrowing the review asked for. They are properties Ambang does not have,
and no client-side change makes them true.

**What this document must never be read as saying.** That the scanner proves the absence of
bypasses (it does not — §8), that the pin is immutable or cryptographically protected (it is
a review control — §6), that a receipt's author is known (G8), or that authorization is
enforced in a client a reader cannot modify (G6, G9). Each of those is named above as a
gap, and the honest version of the claim is the narrow one: the arithmetic reproduces
offline, and the repository is disciplined in the ways this document enumerates.
