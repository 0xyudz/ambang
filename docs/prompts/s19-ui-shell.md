# Session 19 â€” UI shell and pool picker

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
- Title: `Ambang â€” LP Range Lab`.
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
- Selecting a pool navigates to the configurator (a route or a state change â€” your call, but
  no router dependency; a small hash-based switch is enough).

## `PoolRow.tsx`

One row per pool, showing exactly:

```
SOL / USDC Â· Orca                      TVL $2,4 jt
24j volume $1,1 jt Â· 4.812 tx Â· umur 214 hari
fee tier 0,30% (dari default DEX) Â· riwayat 183 hari
```

Rules:

- TVL renders from the snapshot's `reserveInUsd` string, formatted for display. Never
  `Number()` it without a comment.
- The fee tier always shows its source, in parentheses.
- If history is under 30 days, the row is visibly marked and the pool cannot be selected for
  a long lookback. Disabled with a reason, not silently omitted.
- Missing values render `â€”` with a title attribute giving the reason. Never `0`.

## `Attribution.tsx`

A single small component, rendered in the footer and on any page showing Coingecko data:

```
Data by Coingecko API
```

Linked to `https://www.coingecko.com/en/api`. Follow the attribution guide at
`https://brand.coingecko.com/resources/attribution-guide`.

## `Layout.tsx`

Header with the wordmark **Ambang** and the tagline **Ketahui ambang Anda sebelum masuk.**
Nav to the five screens. Footer with attribution and the verifier command.

## Copy

All user-facing strings are Indonesian. Put them inline for now; do not build an i18n layer
for a single language. But do not write Indonesian in code identifiers or comments.

Examples of the tone:

- Empty state: `Belum ada snapshot. Jalankan npm run snapshot untuk mengambil data.`
- History warning: `Riwayat hanya 18 hari. Pilih lookback yang lebih pendek.`
- Missing value: `â€”` with reason `TVL tidak tersedia dari API.`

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
