# Session 19 — UI shell and pool picker

Read: `docs/brief/04-features.md` sections 1 (P1, P2) and 6, and `docs/brief/00-mission.md`
section 5 for the vocabulary.

Create these files:

```
index.html
vite.config.ts
app/src/main.tsx
app/src/App.tsx
app/src/state/snapshot-store.ts
app/src/components/Layout.tsx
app/src/components/Attribution.tsx
app/src/pages/pool-picker/PoolPickerPage.tsx
app/src/pages/pool-picker/PoolRow.tsx
app/src/pages/pool-picker/usePoolList.ts
app/src/styles/tokens.css
```

Eleven files. That is a lot, but they are small and they are all shell. If you would rather
split it, do the shell and the store now, and the pool picker next session. Say which you
are doing before you start.

## The one architectural rule for the UI

The browser never calls Coingecko. It reads `data/index.json` and
`data/snapshots/**` from the deployed bundle. `eslint.config.js` already bans
`adapters/coingecko/*` imports from `app/`; keep it that way.

If a pool is not in the snapshot set, the UI says so and links to how to add it. It does not
fall back to a live call.

## `index.html` and `vite.config.ts`

- `lang="id"` on the html element. The product surface is Indonesian.
- Title: `Ambang — LP Range Lab`.
- Vite serves `data/` as static assets. Set `publicDir` or copy `data/` into the build. The
  simplest correct option: keep `data/` at the repo root and add a tiny plugin or use
  `import.meta.glob` on `../data/index.json`. Choose one and write a comment explaining it.

## `tokens.css`

Design tokens only, no component styles:

- Dark background, one accent colour, one warning colour, one danger colour.
- Tabular numerals for every number (`font-variant-numeric: tabular-nums`). Numbers that
  jitter while a slider moves look broken.
- A monospace stack for hashes and signatures.
- Indonesian typographic defaults: no ligature tricks, generous line height.

## `snapshot-store.ts`

A plain module with a subscription, not a state library. No dependency.

```ts
export type SnapshotIndexEntry = { pool: string; name: string; dex: string | null; date: string; canonicalHash: string; candles: number; firstTs: number; lastTs: number };
export function loadIndex(): Promise<readonly SnapshotIndexEntry[]>;
export function loadSnapshot(pool: string, date: string): Promise<Snapshot>;
export function subscribe(listener: () => void): () => void;
```

Cache in memory. Handle the "no snapshots yet" case with an explicit empty state, not an
error.

## `PoolPickerPage.tsx`

- Search input filtering by pool address, token symbol, or pool name, client-side over the
  index. No API call.
- A list of `PoolRow`.
- Selecting a pool navigates to the configurator (a route or a state change — your call, but
  no router dependency; a small hash-based switch is enough).

## `PoolRow.tsx`

One row per pool, showing exactly:

```
SOL / USDC · Orca                      TVL $2.4 M
24h volume $1.1 M · 4,812 tx · age 214 days
fee tier 0.30% (a typical tier for this venue) · history 183 days
```

Rules:

- TVL renders from the snapshot's `reserveInUsd` string, formatted for display. Never
  `Number()` it without a comment.
- The fee tier always shows its source, in parentheses, from `FEE_SOURCE_SHORT` in
  `core/format/fee-source.ts`. A `dex-default` tier reads "a typical tier for this venue",
  never "the DEX default": no venue here publishes one tier for all its pools.
- If history is under 30 days, the row is visibly marked and the pool cannot be selected for
  a long lookback. Disabled with a reason, not silently omitted.
- Missing values render `—` with a title attribute giving the reason. Never `0`.

## `Attribution.tsx`

A single small component, rendered in the footer and on any page showing Coingecko data:

```
Data by Coingecko API
```

Linked to `https://www.coingecko.com/en/api`. Follow the attribution guide at
`https://brand.coingecko.com/resources/attribution-guide`.

## `Layout.tsx`

Header with the wordmark **Ambang** and the tagline **Know your threshold before you enter.**
Nav to the five screens. Footer with attribution and the verifier command.

## Copy

All user-facing strings are **English**. Put them inline for now; do not build an i18n layer
for a single language. The wordmark `Ambang` and the memo prefix `ambang:v1` stay as proper
nouns — see `docs/language.md`. Number formatting is `en-US`.

Examples of the tone:

- Empty state: `No snapshots recorded. Run npm run snapshot to fetch data.`
- History warning: `History is only 18 days. Pick a shorter lookback.`
- Missing value: `—` with reason `TVL is not available from the API.`

## Do not

- Do not add React Router, Zustand, TanStack Query, Tailwind, or a chart library.
- Do not fetch anything from the network except the static `data/` files.
- Do not use English labels in the UI, and do not use Indonesian identifiers in code.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build
```

Then `npm run dev` and confirm the pool picker renders from a real snapshot. Paste the
build output.

Suggested commit: `session-19: app shell, design tokens, and pool picker`
