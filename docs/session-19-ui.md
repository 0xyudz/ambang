# Session 19 — App shell, design tokens, pool picker, and the switch to English

## What shipped

The first browser surface: a shell with the wordmark and tagline, a five-screen
nav, an attribution footer, a static data store, and a pool picker that renders
from the three committed snapshots. Every figure on the screen comes from
`data/index.json` and `data/snapshots/**`; the browser calls no API and holds no
key.

The session also carries a product decision that changes earlier sessions: the
surface is now **English** with `en-US` numbers, and the artifact formerly called
a *nota* is now a **receipt** everywhere. Both are recorded below.

## Files

| File | Effective lines | Responsibility |
|---|---|---|
| `index.html` | 16 | entry document, `lang="en"`, product title |
| `vite.config.ts` | 25 | React build + `data/` copy plugin, `emptyOutDir: false` |
| `app/src/main.tsx` | 12 | mount, stylesheet imports |
| `app/src/App.tsx` | 77 | hash routes, pending-screen table |
| `app/src/state/snapshot-store.ts` | 82 | index/snapshot fetch, cache, subscription |
| `app/src/state/snapshot-shape.ts` | 66 | the shape checks that gate a file before render |
| `app/src/components/Layout.tsx` | 39 | shell, nav, footer, verifier command |
| `app/src/components/Attribution.tsx` | 12 | the required Coingecko credit |
| `app/src/pages/pool-picker/PoolPickerPage.tsx` | 65 | search, empty, no-match states |
| `app/src/pages/pool-picker/PoolRow.tsx` | 111 | one row, every figure or a dash with a reason |
| `app/src/pages/pool-picker/usePoolList.ts` | 48 | store + snapshot details as one view |
| `app/src/pages/pool-picker/pool-selection.ts` | 28 | latest-per-pool and search, as pure functions |
| `app/src/styles/tokens.css` | 53 | design tokens |
| `app/src/styles/app.css` | 201 | shell and component styles |

Two files beyond the eleven the contract listed: `snapshot-shape.ts` and
`pool-selection.ts`. Both exist because the alternative was untested logic inside
a component. The contract's own rule is that a rule nobody can test is a rule
that quietly stops being true.

## Why `data/` is copied, not bundled

`vite.config.ts` keeps `data/` at the repo root and copies it to `dist/data/` in
`closeBundle`. The snapshots are evidence a judge can fetch and inspect, so they
stay readable files at stable URLs (`/data/index.json`,
`/data/snapshots/{pool}/{date}.json`) rather than opaque chunks inside a module.
`import.meta.glob` would have inlined them and made the URLs unguessable, which
would defeat the point of publishing them.

`emptyOutDir: false` is load-bearing: `dist/` also holds `engine.mjs` from
`npm run build:engine`, and a web build must not delete the verifier bundle.

Measured build:

```
dist/index.html                   0.55 kB │ gzip:  0.35 kB
dist/assets/index-CXWVaRs0.css    4.48 kB │ gzip:  1.50 kB
dist/assets/index-Aez6gAup.js   235.77 kB │ gzip: 73.80 kB
✓ built in 1.60s
```

`dist/` after the build: `assets`, `data`, `engine.mjs`, `index.html`, and 5
files under `dist/data`.

## The row's honesty rules

The picker is the first place the product's no-fabrication rule is visible, so it
is the first place it can be broken. Each figure has exactly one source:

| Figure | Source | When absent |
|---|---|---|
| TVL | `snapshot.pool.reserveInUsd` | `—`, "TVL is not available from the API." |
| 24h volume | last candle's `[5]` | `—`, "The snapshot has no candle." |
| Transaction count | nothing stores it | `—`, "The transaction count is not stored in the snapshot." |
| Pool age | `poolCreatedAt` to `fetchedAt` | `—`, "Pool age is not available from the API." |
| Fee tier | `snapshot.pool.feeTier` | `—`, "No fee tier from the API and no DEX default for this venue." |
| History depth | `index.candles` | never absent; the row is refused under 30 days |

The volume is labelled as the last stored day, not as a live figure, because the
snapshot is a recording. The transaction count renders as a dash on all three
pools: `data/index.json` does not carry it and neither does the snapshot, and the
honest response to "the brief asks for it" is to name the gap rather than print a
zero.

A pool with fewer than 30 days of history is rendered as a disabled row with a
visible badge and a title that states the count. It is not silently omitted, and
it is not linked. Exactly 30 days stays selectable, because the threshold is a
minimum.

## The store's three promises, and their tests

`tests/unit/app/snapshot-store.test.ts` stubs `fetch` and asserts:

1. a 404 on `data/index.json` is an **empty catalogue**, not an error — a fresh
   clone has no snapshots and an error screen there would be a lie;
2. any other bad response is an error naming the URL and the status;
3. a snapshot is fetched once and then served from memory, and a **failure is not
   cached**, so a retry fetches again.

`vi.resetModules()` before each import is deliberate: the store caches the index
promise at module scope, so a reused module would let a later test pass against
an earlier test's data.

`tests/unit/app/snapshot-shape.test.ts` covers the gate itself, including the
cases that matter most — a snapshot with no `pool`, a fee tier with an invented
source, a candle that is five numbers, a candle with a string volume. A check
that only inspected `series.day` would accept all four and then throw inside the
row, turning a missing-data case into a blank page.

## The switch to English

The surface is now English with `en-US` numbers. Recorded in `docs/language.md`,
`AGENTS.md`, `docs/brief/00-mission.md`, `docs/brief/04-features.md` and
`docs/prompts/PRELUDE.md` so a later session cannot re-introduce the old rule.

What changed:

- `index.html` `lang="en"`, tagline **Know your threshold before you enter.**
- `core/format/usd.ts`: `DISPLAY_LOCALE = "en-US"`, `formatNumber` and
  `formatNumberTrimmed` (renamed from `formatNumberId*`, which had become a lie),
  compact units `K`/`M`/`B`.
- `core/format/pct.ts`: uses the shared `DISPLAY_LOCALE` instead of a second
  hardcoded `"id-ID"`.
- `core/format/assumptions.ts`: the three assumption lines are English.
- Routes renamed: `#/cari` → `#/pools`, `#/atur` → `#/size`, `#/hasil` →
  `#/result`, `#/kurva` → `#/curve`, `#/bergulir` → `#/rolling`,
  `#/metodologi` → `#/methodology`, `#/lab-juri` → `#/judge-lab`.

What deliberately did **not** change: the wordmark **Ambang** and the on-chain
memo prefix `ambang:v1`. The first is a proper noun; the second is a wire format,
and changing it would invalidate any receipt already stamped. (The verify command
was later changed from `npx ambang verify` to `npm run verify --`, because the
package is private and unpublished — see `docs/session-24-delivery.md`.)

## The rename `nota` → `receipt`

Applied across the repository, not only the UI:

| Before | After |
|---|---|
| `application/build-nota.ts` | `application/build-receipt.ts` |
| `buildNota` | `buildReceipt` |
| `Nota`, `NotaRef`, `BuildNotaInput` | `Receipt`, `ReceiptRef`, `BuildReceiptInput` |
| `tests/fixtures/nota-sample.json` | `tests/fixtures/receipt-sample.json` |
| `nota-sample-2026-12-03` | `receipt-sample-2026-12-03` |
| verifier output line `nota` | `receipt` |

`ReceiptRef` stays a two-field structural slice because `adapters/` may not
import `application/`; a full `Receipt` remains assignable to it.

The rename was done with a script that replaced compound identifiers before the
bare word and matched with word boundaries, so `notation` in
`core/hash/canonical-number.ts` was never touched. A follow-up pass fixed the
handful of local variables that collided with the new name.

## Deviations from the contract

1. **Two extra modules**, `snapshot-shape.ts` and `pool-selection.ts`, for the
   reason above.
2. **`app.css` is a twelfth file.** `tokens.css` is tokens only, as required;
   component styles had to live somewhere.
3. **`<a>` rows, not `<button>` rows.** A row is a link to `#/size?pool=...`, so
   the browser's own affordances (middle click, copy link, focus ring) work
   without being re-implemented.
4. **The disabled row is a `<div aria-disabled>`, not a disabled `<button>`.**
   There is no action to disable; there is a row that cannot be selected, and a
   link that does nothing is worse than a row that says why.
5. **Numbers go through `core/format`, not a local `Intl`.** Two locales in one
   bundle is one locale too many.
6. **The store's error strings are English.** They are shown to the user, so they
   are product surface.

## Verification

```
lint        clean
typecheck   clean
test        1024 passed (56 files)   — 970 before this session
check:arch  layer purity 57 files / file size 142 files, largest 322 /
            test coverage 45 source files, 39 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
build       37 modules, dist/data present, dist/engine.mjs preserved
verify      node scripts/verify.mjs tests/fixtures/receipt-sample.json -> MATCH, exit 0
```

The verifier still reports `MATCH` after the locale change and the rename, which
is the point: formatting is display, and the hash covers none of it.

## Browser check

Dev server and `vite preview` both load `/data/index.json` and the three
snapshots, with no console errors. Measured rows:

```
SOL / USDC · Raydium CLMM   | $5.6 M  | 24h volume $17 M   · tx — · age 215 days | fee tier — · history 216 days
SOL / USDC · Orca           | $19 M   | 24h volume $78 M   | tx — · age 215 days | fee tier 0.30% (from the DEX default) · history 215 days
USDT / USDC · PancakeSwap v3| $2.2 M  | 24h volume $16.1 M | tx — · age 517 days | fee tier — · history 511 days
```

Search was checked three ways: `orca` narrows to one row, `zzzz` produces the
no-match state with the `config/pools.json` instruction, and selecting a row
reaches `#/size?pool=...` with the pool address in the placeholder.

Two of three pools show `fee tier —`. That is the G2 finding surfacing in the
product: `pool_fee_percentage` is null for every Solana pool sampled, and
`dexDefaults` in `config/config.json` is keyed `raydium`/`orca`/`meteora`/
`pumpswap` while the API reports `raydium-clmm`/`pancakeswap-v3-solana`. The key
mismatch is deliberately unfixed here and needs a product decision: either map
the DEX ids in config or let the configurator's fee input carry the gap.

## Sabotage checks

Backup restored in the same command, markers asserted zero after.

| Sabotage | File | Tests failed |
|---|---|---|
| Locale back to `id-ID` | `core/format/usd.ts` | **45** |
| Compact step-up boundary moved to 1,000 | `core/format/usd.ts` | **3** |
| Missing figure rendered as `0` | `PoolRow.tsx` | **1** |
| Snapshot `pool` shape no longer checked | `snapshot-shape.ts` | **4** |

Earlier in the session, before the language change: latest-per-pool keeps the
first date instead of the latest **1**, search becomes case-sensitive **1**,
sorting removed **1**, 404 treated as an error **1**, snapshot cache removed
**1**, failed snapshot cached **1**, history threshold removed **1**, fee source
label dropped **2**.

The locale sabotage is the loudest at 45 failures, which is the correct shape:
the locale is not a detail, it is every number on the screen.
