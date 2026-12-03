# Session 26 — The empty screens

## What the user reported

Two screenshots, both empty, both reached by clicking a menu item:

```
#/size     Size the position
           Pick a pool first on the Find Pool screen.

#/result   Simulation result
           This link does not name a pool and a snapshot date.
           Pick a pool on the Find Pool screen and size the position again.
```

Meanwhile `#/curve` and `#/rolling`, clicked from the same navigation, rendered real
numbers. That asymmetry is the diagnosis: two screens had a fallback for a bare href
and two did not.

## Root cause

Three loaders answered the question "which committed file am I looking at?" and each
was correct about its own screen:

| Loader | Question it answered | Screens |
|---|---|---|
| `useSnapshotForPool(pool)` | newest file **for one pool**, `error` when `pool` is `null` | `#/size` |
| `usePositionSnapshot(request)` | the named pair, **or the newest file overall** when `request` is `null` | `#/curve`, `#/rolling` |
| `useSnapshotAt(ref)` | the named pair, nothing when `ref` is `null` | `#/result` |

The nav links to all five screens with a bare href. `parseRoute` turned `#/size` into
`{ pool: null }`, and `parseResultQuery` refused a query with no `pool`/`date` — so
`#/size` and `#/result` had no fallback to reach, while the two screens beside them
did. `parsePositionQuery` even documents the blank query as "a legitimate entry
point", but only two of its three consumers behaved that way.

**The bug lived in the disagreement, which is why no test caught it.** Every loader's
own test passed. Nothing asserted that the five nav hrefs all render something.

## The fix

One rule, as a value, in one module:

```ts
// app/src/pages/position/catalogue-lookup.ts
export type CatalogueLookup =
  | { kind: "newest" }
  | { kind: "newest-for-pool"; pool: string }
  | { kind: "exact"; pool: string; date: string };
```

and one loader, `useSnapshotLookup(lookup)`, which every screen now calls. The pages
cannot invent a fourth fallback because there is nowhere to put one.

| Screen | Lookup | Bare href means |
|---|---|---|
| `#/size` | `lookupForPool(pool)` | newest file overall |
| `#/result` | `lookupForRef(ref)` | newest file overall |
| `#/curve` | `lookupForRef(ref)` | newest file overall |
| `#/rolling` | `lookupForRef(ref)` | newest file overall |

`exact` never consults the index. A link that names a pool and a date is evidence —
the receipt records both — and a lookup that read the index could silently re-date a
run when the index was stale.

## Two defects found while fixing it

**1. The Run link re-derived the date.** `ConfiguratorForm` sent
`date={snapshot.fetchedAt.slice(0, 10)}`, while the file is named by `snapshotDate()`,
which normalises `fetchedAt` to UTC first. Those agree only while the stored timestamp
ends in `Z`. The loader now returns the ref it actually read, and the form prints and
sends that. Pinned by a test that feeds an offset timestamp.

**2. `resultLocation` was the only consumer of the parsed link's date.** It returned
`null` for any refusal, which was correct, but it also meant the page had no way to
distinguish "names nothing" from "names something broken". That distinction is now
`parsePositionQuery`'s `request: null` versus `{ ok: false, reason }`.

## Files

| File | Change |
|---|---|
| `app/src/pages/position/catalogue-lookup.ts` | **new** — the rule, as data |
| `app/src/pages/position/useSnapshotLookup.ts` | **new** — one loader, returns the file it read |
| `app/src/pages/position/position-params.ts` | **new** — link-or-default, shared by three screens |
| `app/src/pages/position/position-link.ts` | added `requestRef` |
| `app/src/pages/configurator/ConfiguratorScreen.tsx` | **new** — the states, pure |
| `app/src/pages/configurator/ConfiguratorPage.tsx` | now load + render only |
| `app/src/pages/configurator/ConfiguratorForm.tsx` | takes `date` from the loader |
| `app/src/pages/result/ResultScreen.tsx` | **new** — the states, pure |
| `app/src/pages/result/ResultPage.tsx` | now load + render only |
| `app/src/pages/result/result-params.ts` | removed `resultLocation` and `SnapshotRef` |
| `app/src/pages/range-curve/RangeCurvePage.tsx` | uses the shared loader and params |
| `app/src/pages/rolling-entry/RollingEntryPage.tsx` | uses the shared loader and params |
| `app/src/pages/configurator/useSnapshotForPool.ts` | **deleted** |
| `app/src/pages/position/usePositionSnapshot.ts` | **deleted** |
| `app/src/pages/result/useSnapshotAt.ts` | **deleted** |

Net: three loaders and two copies of `paramsFor` became one loader and one
`positionParams`. Four pages lost their own state machines.

## Why the screens are split from their pages

`useSnapshotLookup` and `useRunSimulation` are hooks, so a page that rendered its own
states could only be tested by stubbing `fetch` and waiting for a second render pass.
`renderToStaticMarkup` does not re-render after an effect settles, so such a test would
assert against the **loading** state and pass while the real screen stayed empty —
which is exactly the failure being fixed. Splitting the render into
`ConfiguratorScreen` and `ResultScreen` makes "a ready load renders a form" a value a
test can construct.

## Tests added

| File | Pins |
|---|---|
| `tests/unit/app/position/catalogue-lookup.test.ts` | 11 tests — the rule, the same-day tiebreak, the empty catalogue |
| `tests/unit/app/configurator/configurator-page.test.tsx` | 6 tests — a ready load renders the form; the resolved date travels into the Run link |
| `tests/unit/app/result/result-page.test.tsx` | 7 tests — a bare route renders the screen; a broken link is still refused |

The regression that matters is the first one in each page file: before this session,
`render(<ConfiguratorScreen load={ready} />)` would have contained `Pick a pool first`
— except that `ConfiguratorScreen` did not exist, because the page could not be
rendered from a resolved load at all.

## Sabotage checks

| Sabotage | File | Tests failed |
|---|---|---|
| `lookupForPool(null)` returns `newest-for-pool` with an empty pool | `catalogue-lookup.ts` | **3** |
| `newestEntry` drops the same-day address tiebreak | `catalogue-lookup.ts` | **1** |
| `requestRef` drops the link's date | `position-link.ts` | **1** |
| `ConfiguratorForm` re-derives the date from `fetchedAt` | `ConfiguratorForm.tsx` | **1** |
| `parsePositionQuery` refuses a blank query again | `position-link.ts` | **7** |

Every case kills at least one test. Measured by backing up each file, applying the
patch, running the full suite, and restoring in the same command; markers asserted
zero and no `__bk` files left behind.

## Verification

```
typecheck          clean
eslint .           clean
vitest             2039 tests / 126 files passed
check:arch         126 files / 331 files / 64 source 58 tested 6 exempt
check:guards       13 held + 5 controls clean
build              204 modules, 358.52 kB
build:engine       28.95 kB
```

## Browser check — dev server, production build

Driven through the real UI with Playwright, clicking the nav items rather than
navigating by URL:

```
nav -> Size      hash: /size
                 form present: true    empty state present: false
nav -> Result    hash: /result
                 verdict present: true error state present: false
                 receipt: sha256:161e…  verify command present
row -> Size      hash: /size?pool=3ucNos4…
                 form present: true
run -> Result    hash: /result?pool=3ucNos4…&date=2026-12-02&…
                 verdict present: true  17 dollar figures
page/console errors: 0
```

Both paths now produce a full card with a receipt hash and a runnable verify command.

## Open, unchanged by this session

- No git remote; the public repo still has to be created.
- Vercel deploy not performed; screenshots must be re-captured from the live URL.
- `docs/gates.json` absent until `npm run gates -- --run`.
- `scripts/stamp.mjs` not run; no on-chain memo.
- `LICENSE` skipped per the owner's answer.
- Three-minute video not recorded.
