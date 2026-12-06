# Proposal — engine 1.1.0: A5/A6 label correction and A24 cost-line correction

**Status:** proposal only. Nothing in this document has been implemented.
`config.version` is still `1.0.0`, `tests/fixtures/receipt-sample.json` is
untouched, and `npm run verify` still reports **MATCH**.

**Why this exists:** A5/A6 and A24 both move `resultHash`. The standing rule for
this stage is that a hash-moving change is proposed, not made. This is that
proposal, with the measured cost of the move.

---

## 1. What is already fixed, and why it cost nothing

A5 was reported as "the UI calls a possibly-understated IL figure a conservative
estimate". The *wording* lives in `core/format/assumptions.ts` as
`UNDERSTATEMENT_CAVEAT`, which is **outside** `resultHash` — the hash covers
`result`, and the caveat is a format string rendered from `result`, not part of
it. So the wording was corrected in this stage:

- `"conservative estimate"` → `"may understate IL"`
- `select-model.ts` docstrings rewritten to say the flag means "may understate"

**No hash moved.** Verified: `npm run verify -- tests/fixtures/receipt-sample.json`
→ `MATCH`, `resultHash sha256:c7ade67e…bbd5b2` unchanged.

What was *not* changed, because it is hashed: the field name `isConservative`
and the `reason` strings inside `ModelChoice`. `reason` is inside `result` and
therefore inside `resultHash`, even though **nothing renders it** — it is a
string that costs a hash and shows nothing. That is the A6 defect.

---

## 2. The three changes, ranked by what they cost

| # | change | moves `resultHash`? | moves a figure on screen? | reverifiable offline? |
|---|---|---|---|---|
| A5 | wording "conservative estimate" → "may understate IL" | **no** | no (label only) | n/a — done |
| A6 | drop `ModelChoice.reason` from `result` | **yes** | no (it was never rendered) | yes |
| A24 | cost line uses `params.feeTier`, not `config.costs.swapFee` | **yes** | **yes** — `entryCost`, `exitCost`, `rebalanceCost`, `netUsd` | yes |

A6 is the expensive one relative to its benefit: it removes a string nobody sees
and moves every hash to do it. It is worth doing **only** as part of the same
engine bump as A24, never on its own.

---

## 3. The proposal

### 3.1 Version

```
config.version: "1.0.0"  ->  "1.1.0"
```

`engineVersion` is inside `resultHash`, so this alone moves every hash — which is
the point. A receipt stamped `1.0.0` and a receipt stamped `1.1.0` must not be
able to produce the same digest, because they were produced by different
arithmetic. The verifier already refuses a version mismatch
(`application/verify-result.ts:109-113`), so old receipts fail loudly rather than
verifying against new arithmetic and appearing to still hold.

### 3.2 A24 — the cost line

`core/engine/simulate.ts`:

```diff
 const swapCost = computeSwapCost({
   sizeUsd: params.size,
-  swapFee: input.config.costs.swapFee,
+  swapFee: params.feeTier,
   slippagePct,
   gasUsd: params.gasUsd,
   swappedFraction: params.swappedFraction,
 });
```

`config/config.json`: delete `costs.swapFee`. `core/types/config.ts`: delete the
field from `CostsConfig`.

Measured effect on the six committed snapshots, $10,000, ±10%, 30 candles:

| pool | tier | entryCost before | entryCost after | Δ net |
|---|---|---|---|---|
| 13MEx6gj (meteora) | 0.30% | $30.2669 | $32.7669 | −$20.00 |
| 3ucNos4N (raydium-clmm) | 0.25% | $21.8270 | $21.8270 | $0.00 |
| Czfq3xZZ (orca) | 0.30% | $15.3340 | $17.8340 | −$10.00 |
| DPAU7wDy (meteora) | 0.30% | $34.5100 | $37.0100 | −$25.00 |
| FjuBy7jj (raydium-clmm) | 0.25% | $32.1834 | $32.1834 | $0.00 |
| 4sC7TFsm (pancake) | *none* | — | — | blocked, see 3.4 |

Pools at exactly 0.25% are unchanged, which is why this defect survived: the
constant was set to the most common tier. The error is at both ends — 0.01% pools
are overcharged 25×, 1% pools undercharged 4×.

**Note the direction.** For every pool whose tier is above 0.25%, the corrected
figure is **worse** (higher cost, lower net). A correction that makes the product
look less attractive is the one most worth making, because it cannot be motivated
by flattery.

### 3.3 A6 — remove the unrendered reason

`core/engine/il/select-model.ts`: drop `reason` from `ModelChoice` and from all
five return sites. Nothing in `app/`, `core/format/` or `application/` reads it —
verified by grep, zero consumers.

This is a **net deletion**: four string constants, one field, and one reason the
hash can move when a docstring changes. The methodology page can carry the
explanation as static text instead, which is where a reader actually looks for it.

If the reviewer prefers the smaller diff, A6 can be dropped entirely and A24
shipped alone. They are independent; only the version bump is shared.

### 3.4 The unresolved-tier case — the part that needs a decision

`feeTier.dexDefaults` has no entry for `pancakeswap-v3-solana`, and both
committed PancakeSwap snapshots record `feeTier: null`. With A24 applied and no
tier, `params.feeTier` is whatever the user typed — and if the user typed nothing,
there is no pool fee at all.

Three options:

| option | behaviour | cost |
|---|---|---|
| **A (recommended)** | Refuse the run: "this venue's fee tier is unknown; enter it" | One extra field on two snapshots; the product never prints a cost it cannot source |
| B | Add `pancakeswap-v3-solana: 0.0005` to `dexDefaults` | One config line; but 0.05% is a *choice*, and PancakeSwap v3 lists seventeen tiers |
| C | Keep 0.25% as a fallback | Reintroduces the exact defect for exactly the pools with no data |

**A** is recommended because it is the only option that does not print a number
nobody measured. The product's whole premise is that a missing value renders `—`
with a reason rather than `0`, and a fee tier is a missing value.

**This is the decision that blocks A24.** Everything else in this proposal is
mechanical.

---

## 4. Receipt migration

### 4.1 What breaks

- Every stored receipt with `engineVersion: "1.0.0"` fails `verify-result.ts`
  with "receipt engineVersion 1.0.0 differs from this verifier's 1.1.0".
- `tests/fixtures/receipt-sample.json` fails `npm run verify`.
- The on-chain memo, if one has been stamped, names a `resultHash` that the new
  engine will not reproduce.

### 4.2 What to do about it

**Do not rewrite the fixture.** It is evidence that a specific arithmetic
produced a specific hash. Rewriting it would destroy the only proof the verifier
works.

Instead:

1. **Keep `receipt-sample.json` as a version-1 receipt.** The verifier already
   carries `receipt.engineVersion` through to the recomputation, so a verifier
   built at 1.1.0 cannot verify it. That is correct behaviour and should be
   documented rather than worked around.
2. **Add `tests/fixtures/receipt-sample-v110.json`** — the same snapshot and
   params, recomputed at 1.1.0, with the new `resultHash`. Two fixtures, two
   versions, both verifiable by the engine that produced them.
3. **`scripts/verify.mjs` gains a `--engine 1.0.0` flag** that pins the version
   the receipt was stamped with, so the old fixture stays checkable after the
   bump. Without this, bumping the version silently retires the one artifact that
   proves reproducibility.
4. **If a memo was stamped**, it is not re-stamped. A memo is a permanent public
   claim about a past computation; the honest response to "the engine changed" is
   a second memo at the new version, not an edit to the old one.

### 4.3 What must be true before the bump ships

- [ ] `npm run verify -- tests/fixtures/receipt-sample.json --engine 1.0.0` → MATCH
- [ ] `npm run verify -- tests/fixtures/receipt-sample-v110.json` → MATCH
- [ ] every integration test that pins a literal `entryCost`/`netUsd` is
      re-measured, not re-baselined: a changed number must be explained by the
      tier difference, not accepted because it changed
- [ ] `docs/methodology.md` §3.6 shows the corrected formula and names the source
      of each cost term
- [ ] the assumption line prints pool fee, slippage estimate and gas separately,
      and states that routing and priority fees are not modelled

---

## 5. Why not do it now

The rule for this stage is "no new features, and no hash moved without explicit
approval". A24 is not a feature — it is a correctness fix — but it moves every
number on the result page, and it needs the unresolved-tier decision in §3.4
before it can be written at all.

Shipping it without that decision would mean either inventing a PancakeSwap tier
or keeping the 0.25% fallback, and both are the defect being fixed.

---

## 6. What I would do next, on approval

1. Implement §3.4 option A (refuse an unresolved tier).
2. Apply the A24 one-line change and delete `config.costs.swapFee`.
3. Apply A6 if approved; skip it otherwise.
4. Bump `config.version` to `1.1.0`.
5. Add the version-pinned verify flag and the second fixture.
6. Re-measure every pinned literal in the integration suite, explaining each
   delta by tier.
7. Update `docs/methodology.md` §3.6 and the assumption table.
8. Re-run the full gate set.
