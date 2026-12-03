# Session 21a — Fee provenance, and the key that did nothing

## What shipped

Session 19 ended with a finding and session 20 ended with it still open: two of
three tracked pools rendered `fee tier —`. The first fix attempted here was a
one-line config edit. It changed nothing on screen, and the reason it changed
nothing is the substance of this session.

Two things were wrong, and only one of them was the key.

## Finding 1 — `dexDefaults` was keyed by brand name, not by DEX id

`config/config.json` had `raydium`, `orca`, `meteora`, `pumpswap`. The API reports
the tracked Raydium pool as `raydium-clmm` and the PancakeSwap pool as
`pancakeswap-v3-solana`. `raydium` (constant product) and `raydium-clmm`
(concentrated) are genuinely different venues with different Coingecko ids, so
this was not a typo — the table was simply missing a row.

Adding `"raydium-clmm": 0.0025` fixes it. **But the screen did not change**, and
that is finding 2.

## Finding 2 — the fee is inside the snapshot hash, so config cannot reach it

`feeTier` is part of `snapshot.pool`, and `snapshot.pool` is inside the payload
that `canonicalHash` covers. The committed files froze `feeTier: null` on
2026-12-02, before the `raydium-clmm` row existed. Rebuilding them would produce
different hashes; hand-editing them would break the one property that makes a
snapshot worth trusting.

So the pre-fill cannot be baked into the file. It has to be resolved when the file
is **read**, from the same table the builder used:

```ts
export function prefillFeeTier(snapshot: Snapshot): FeeTier | null {
  const recorded = snapshot.pool.feeTier;
  if (recorded !== null) return recorded;
  return typicalTier(snapshot.pool.dex, APP_CONFIG.feeTier);
}
```

A recorded value wins outright, because a measurement outranks a table. `null`
survives to the screen when nobody recorded anything, and the field says why.

## Finding 3 — no venue here has "a DEX default"

The wording in three places said `from the DEX default`. Checked against the
venues' own documentation on 2026-12-03:

| Venue | Published tiers | Source |
|---|---|---|
| Raydium CLMM | **4** — 0.01%, 0.05%, 0.25%, 1%, each bound to an `AmmConfig` chosen at pool creation | <https://docs.raydium.io/products/clmm/fees> |
| Orca | **9** — 0.01% to 2%; "each fee tier for a token pair operates as a separate pool" | <https://docs.orca.so/liquidity/concepts/ticks-and-fees> |
| PancakeSwap v3 (Solana) | **17** — 0.01% to 4% | <https://docs.pancakeswap.finance/welcome-to-pancakeswap/how-to-guides/get-started-sol/solana-faq> |

There is no such thing as the DEX default for a concentrated pool. A
`dexDefaults` entry is one tier a venue *commonly* uses. Calling it a default told
the user their number was the pool's number, which is exactly the claim this
product exists not to make.

The wording is now `a typical tier for this venue, not your pool's tier`, built
once in `core/format/fee-source.ts` and consumed by the three places that print
it. The wire value stays `"dex-default"`: it is in committed snapshots and in
receipts already stamped, so renaming it would be a format change dressed as a
copy edit.

PancakeSwap deliberately has **no** row. Its tier is pair-specific and no
measurement for the tracked USDT/USDC pool exists, so the product asks the user
instead of inventing a number. That is what `—` with a reason is for.

## Files

| File | Effective lines | Responsibility |
|---|---|---|
| `core/fee/typical-tier.ts` | 10 | the venue-typical lookup, shared by builder and browser |
| `core/format/fee-source.ts` | 11 | the only place the provenance wording exists |
| `app/src/state/app-config.ts` | 4 | the config, parsed once for both screens |
| `app/src/state/fee-prefill.ts` | 9 | read-time pre-fill: recorded, then typical, then null |
| `app/src/pages/configurator/FeeTierField.tsx` (modified) | 61 | the note under the fee field |
| `app/src/pages/pool-picker/PoolRow.tsx` (modified) | 113 | the fee cell, now through the pre-fill |
| `adapters/coingecko/mappers/fee-tier.ts` (modified) | 31 | the chain; step 3 delegates instead of duplicating |
| `core/format/assumptions.ts` (modified) | — | em-dash join; caveat only for `user` |
| `core/types/config.ts` (modified) | — | why the table cannot be a claim about a pool |

Tests, mirroring the source tree:

| File | Effective lines |
|---|---|
| `tests/unit/fee/typical-tier.test.ts` | 29 |
| `tests/unit/app/fee-prefill.test.ts` | 63 |
| `tests/unit/app/configurator/fee-tier-field.test.tsx` | 60 |
| `tests/unit/app/configurator/configurator-form-prefill.test.tsx` | 71 |
| `tests/unit/format/fee-source.test.ts` | 58 |

## Why `typicalTier` lives in `core/`

The lookup was inside `resolveFeeTier` in `adapters/coingecko/`, which was correct
while the fee was resolved only when a snapshot was written. The browser cannot
import that layer — `APP_FORBIDDEN` in `scripts/lib/arch-rules.mjs` fences it,
because that directory holds the API key.

So the rule had to move below both callers. It now exists once, and
`resolveFeeTier` calls it for step 3 rather than keeping a copy:

```ts
const fromApi = readApiFee(input.raw);
if (fromApi !== null) return { value: fromApi, source: "api" };

const fromOverride = readOverride(input.override);
if (fromOverride !== null) return { value: fromOverride, source: "user" };

return typicalTier(input.dex, input.config);
```

Two copies of this rule would be two answers to "what is this pool's fee", and the
list and the simulation could disagree about the same pool.

## The empty field blamed the user

Measured on PancakeSwap, the note under the empty fee field read
`Fee tier is required.` That is a rejection of a user who has done nothing wrong.
The truth is that nobody recorded which of seventeen tiers this pool uses.

The note now distinguishes the two cases:

```ts
const untouchedEmpty = raw.trim() === "" && source === null;
if (error !== null && !untouchedEmpty) return error;
```

An untouched empty field gets the reason and what to put there. A field the user
*emptied after typing* keeps the rejection, because that is a different event.

## Two sabotages survived, and both were real

| Sabotage | First run | After |
|---|---|---|
| The form reads `snapshot.pool.feeTier` directly again | **SURVIVED** | killed 2 |
| An untouched empty field blames the user again | **SURVIVED** | killed 2 |

The first survived because nothing rendered `ConfiguratorForm` in a test. The
component was only covered indirectly, through its leaf fields, so reverting the
wiring broke no assertion. `configurator-form-prefill.test.tsx` now renders the
whole form from a snapshot with 120 candles and asserts the fee input's `value`
attribute and the `fee=` parameter of the result link.

The second survived because my test passed `error: null`, so the `untouchedEmpty`
guard was never reached — the test asserted a branch it did not exercise. It now
passes the `"Fee tier is required."` error the browser actually produces.

Both are the same lesson as session 20's fee-bound sabotage: a test that passes for
the wrong reason is indistinguishable from a passing test until something breaks.

## Verification

```
lint        clean
typecheck   clean
test        1165 passed (69 files)   — 1141 before this session
check:arch  layer purity 67 files / file size 170 files, largest 322 /
            test coverage 48 source files, 42 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
build       71 modules
            dist/index.html                 0.55 kB │ gzip:  0.35 kB
            dist/assets/index-BC-ZvK7t.css  8.59 kB │ gzip:  2.19 kB
            dist/assets/index-CLAFgHcs.js 259.71 kB │ gzip: 80.82 kB
            dist/engine.mjs preserved, dist/data 5 files
```

## Browser check — `vite preview`, production bundle

Pool list, all three committed snapshots:

```
SOL / USDC · Raydium CLMM     fee tier 0.25% (a typical tier for this venue) · history 216 days
SOL / USDC · Orca             fee tier 0.30% (a typical tier for this venue) · history 215 days
USDT / USDC · PancakeSwap v3  fee tier — · history 511 days
```

The PancakeSwap dash carries its reason:
`No fee tier from the API and no typical tier recorded for this venue. Open the pool to enter its tier.`

Configurator, fee input as the browser receives it:

| Pool | `#fee` value | Note |
|---|---|---|
| Raydium CLMM | `0.25` | `Pre-filled with a typical tier for this venue. Check your pool: it may charge a different one.` |
| Orca | `0.3` | same |
| PancakeSwap v3 | `""` | `No fee tier from the API and no typical tier recorded for this venue. Enter the tier this pool charges — it is the largest input to the fee figure.` |

The result link carries the fee as a fraction: `...&fee=0.0025&costs=1`.

In-app navigation PancakeSwap → Orca with no reload: fee goes `""` → `0.3`, note
switches to the typical-tier sentence. Zero console errors, no error overlay.

## Not done here

The result page itself is still a placeholder. This session fixed the number it
will have to explain; `#/result` is next.
