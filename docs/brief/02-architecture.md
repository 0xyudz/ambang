# 02 — Architecture and data contracts

This file is enforced by lint, by `scripts/check-arch.mjs`, and by the pre-commit hook.
It is not advisory.

## 1. Layers

Four layers. Dependencies may only point downward. No exceptions.

```
+----------------------------------------------+
| app/            presentation (React + Vite)   |  may import application, core
+----------------------------------------------+
| application/    use cases, orchestration      |  may import core, adapters
+----------------------------------------------+
| adapters/       I/O boundaries                |  may import core (types only)
+----------------------------------------------+
| core/           domain: pure, zero I/O        |  imports NOTHING outside core/
+----------------------------------------------+
```

Hard rules:

- `core/` must not import `adapters/`, `application/` or `app/`. It must not import `fs`,
  `node:*`, `fetch`, or any Solana or Coingecko SDK.
- `core/` functions are pure: no `Date.now()`, no `Math.random()`, no I/O, no globals.
  Time and IDs are passed in as arguments.
- `adapters/` must not import `application/` or `app/`.
- `app/` must never import `adapters/coingecko/*` or `scripts/*`.
- No circular imports at any level.

## 2. Directory tree — one responsibility per file

```
ambang/
├── AGENTS.md
├── opencode.jsonc
├── package.json
├── tsconfig.json
├── eslint.config.js
├── config/
│   ├── config.json                  every weight, clamp, threshold, fallback table
│   └── load-config.ts               validates and freezes config; throws on unknown keys
│
├── core/                            PURE DOMAIN
│   ├── types/                       domain types, one primary type per file
│   │   ├── candle.ts                Candle tuple
│   │   ├── pool-meta.ts             PoolMeta
│   │   ├── sim-params.ts            SimParams
│   │   ├── config.ts                AmbangConfig
│   │   ├── simulate-io.ts           SimulateInput, SimulateOutput, Summary, DailyRow
│   │   └── snapshot.ts              Snapshot, Provenance, SnapshotIndexEntry
│   ├── engine/
│   │   ├── simulate.ts              orchestrates one simulation from loaded data
│   │   ├── il/
│   │   │   ├── constant-product.ts  IL(k) only
│   │   │   ├── concentrated.ts      CLMM position value only
│   │   │   └── select-model.ts      chooses CP vs CLMM from pool.type
│   │   ├── fees/
│   │   │   ├── daily-fee.ts         one day's fee revenue
│   │   │   ├── share-of-pool.ts     size / (TVL + size)
│   │   │   └── sensitivity-band.ts  TVL x0.5 / x2 band
│   │   ├── costs/
│   │   │   ├── swap-cost.ts         entry and exit are the same formula, called twice
│   │   │   ├── rebalance-cost.ts
│   │   │   └── slippage-estimate.ts depth-based, size / reserveInUsd
│   │   ├── range/
│   │   │   ├── bounds.ts            spot + width -> [lower, upper]
│   │   │   ├── fraction-in-range.ts frac from OHLC
│   │   │   └── exit-count.ts        how many times price left the range
│   │   ├── curve/
│   │   │   ├── range-curve.ts       net vs width sweep
│   │   │   └── find-optimum.ts      argmax plus plateau detection
│   │   ├── rolling/
│   │   │   ├── entry-dates.ts       enumerate valid entry dates
│   │   │   ├── outcomes.ts          run the simulation per entry date
│   │   │   └── percentiles.ts       p5, median, p95, win rate
│   │   └── score/
│   │       ├── components.ts        the four scored components, each isolated
│   │       └── position-health.ts   assembles score, band and label
│   ├── validation/
│   │   ├── clamps.ts                one exported clamp per parameter
│   │   └── schemas.ts               shape validation for params and snapshot
│   ├── hash/
│   │   ├── canonicalize.ts          deterministic JSON serialization
│   │   └── digest.ts                sha256 wrapper, hex formatting
│   └── format/
│       ├── usd.ts
│       ├── pct.ts
│       └── assumptions.ts           builds the assumed/estimated/measured strings
│
├── adapters/                        I/O BOUNDARIES — thin, no business logic
│   ├── coingecko/
│   │   ├── client.ts                fetch + auth header + retry + 429 backoff
│   │   ├── rate-limit.ts            token bucket, call counter, hard cap
│   │   ├── endpoints/
│   │   │   ├── pools.ts
│   │   │   ├── ohlcv.ts             including before_timestamp paging
│   │   │   ├── trades.ts            trades/range plus cursor pagination
│   │   │   ├── megafilter.ts
│   │   │   ├── search.ts
│   │   │   └── rwa.ts
│   │   └── mappers/
│   │       ├── pool.ts              raw API shape -> core Pool
│   │       ├── ohlcv.ts             raw rows -> core Candle[]
│   │       └── fee-tier.ts          4-step fallback chain -> { value, source }
│   ├── solana/
│   │   ├── memo.ts                  write a memo transaction
│   │   └── rpc.ts                   read a memo by signature
│   ├── jupiter/
│   │   └── quote.ts                 read-only quote for slippage validation
│   └── storage/
│       ├── sha256.ts                node:crypto implementation of the Hasher type
│       ├── snapshot-writer.ts
│       ├── snapshot-reader.ts
│       └── snapshot-index.ts
│
├── application/                     USE CASES
│   ├── build-snapshot.ts            discover -> fetch -> map -> hash -> write
│   ├── build-nota.ts                assemble and hash the result receipt
│   ├── run-simulation.ts            load snapshot -> validate -> simulate -> nota
│   ├── diagnose-position.ts         manual position -> current IL -> optimal range
│   ├── compare-pools.ts             same range across pools of one pair
│   └── verify-result.ts             recompute and compare to the on-chain memo
│
├── app/                             PRESENTATION
│   ├── src/pages/                   pool-picker, configurator, result,
│   │                                range-curve, rolling-entry, methodology, judge-lab
│   ├── src/components/              one presentational component per file
│   └── src/state/                   one store per concern
│
├── scripts/
│   ├── gates.mjs                    Phase 0
│   ├── snapshot.mjs                 cron entry
│   ├── stamp.mjs                    Solana memo entry
│   ├── verify.mjs                   zero-dependency, judge-runnable
│   └── check-arch.mjs               architecture verification
│
├── data/
│   ├── index.json
│   └── snapshots/{pool}/{date}.json
│
├── tests/
│   ├── unit/                        mirrors core/ one-to-one
│   ├── integration/                 application/ use cases with fixtures
│   └── fixtures/                    recorded real API responses
│
└── docs/
    ├── gates.md
    ├── methodology.md
    ├── decisions.jsonl
    └── brief/                       these files
```

## 3. Naming and exports

- Named exports only. No `export default`.
- One primary export per file, and the file name matches it: `fraction-in-range.ts`
  exports `fractionInRange`.
- Booleans: `is*`, `has*`, `can*`, `should*`.
- Pure transforms: verb-first — `computeDailyFee`, `mapPool`, `canonicalize`.
- Never `utils.ts`, `helpers.ts`, `misc.ts`, `common.ts`, `shared.ts`. If code has no home,
  the abstraction is wrong. Fix the abstraction, not the file name.
- `index.ts` may exist only as the public API of a folder, re-exporting named symbols from
  that same folder. No re-exporting from sibling folders.

## 4. Numeric limits

| Rule | Limit |
|---|---|
| Lines per file | 150 |
| Lines per function | 40 |
| Parameters per function | 4, beyond that an options object |
| Cyclomatic complexity | 8 |
| Nesting depth | 3 |
| Statements per function | 15 |
| `import` statements per file | 12 |

Enforced in `eslint.config.js`. If a file legitimately needs more, split it.

## 5. Snapshot contract

`data/snapshots/{pool}/{YYYY-MM-DD}.json`

```json
{
  "schemaVersion": "1.0.0",
  "network": "solana",
  "pool": {
    "address": "<string>",
    "name": "<string>",
    "dex": "<string|null>",
    "type": "clmm | cp | unknown",
    "reserveInUsd": "<string as returned, not coerced>",
    "poolCreatedAt": "<ISO8601|null>",
    "feeTier": { "value": 0.0025, "source": "api | name | dex-default | user" }
  },
  "fetchedAt": "<ISO8601>",
  "provenance": [
    {
      "path": "/onchain/networks/solana/pools/{pool}/ohlcv/day",
      "params": { "limit": 1000 },
      "fetchedAt": "<ISO8601>"
    }
  ],
  "series": { "day": [[0, 0, 0, 0, 0, 0]] },
  "canonicalHash": "sha256:<hex>"
}
```

`series.day` rows are `[timestamp, open, high, low, close, volume]`.

`reserve_in_usd` is returned as a **string** by the API. Keep it as a string in the snapshot
and parse it deliberately where a number is needed.

## 6. Canonicalization rules

Implemented once in `core/hash/canonicalize.ts` and used by both the snapshot writer and
`scripts/verify.mjs`.

- Recursively sort object keys lexicographically.
- Numbers: no exponent notation, no trailing zeros, `.` as the decimal separator.
- Strings kept verbatim. `null` preserved, never omitted.
- No whitespace.
- Hash is `sha256(JSON.stringify(canonicalObject))`, hex encoded, prefixed `sha256:`.

Two runs over the same input must produce a byte-identical string. Test 8 proves it.

## 7. Nota (result receipt)

Every simulation produces a nota:

```json
{
  "resultId": "<passed in, never generated inside core>",
  "engineVersion": "1.0.0",
  "snapshotHash": "sha256:<hex>",
  "params": {
    "size": 1000,
    "widthPct": 10,
    "lookbackDays": 90,
    "model": "clmm",
    "includeCosts": true,
    "feeTier": 0.0025
  },
  "result": { "summary": {}, "series": [], "health": {} },
  "resultHash": "sha256:<hex>",
  "createdAt": "<ISO8601, NOT hashed>"
}
```

`resultHash` covers the canonical form of `{ engineVersion, snapshotHash, params, result }`.

`resultId` and `createdAt` are deliberately **outside** the hash. Two runs on the same data
with the same params must produce the same `resultHash` on different days — the hash proves
the computation, not the clock.

There is no `engineHash` field. Pinning the engine by source hash sounds rigorous but breaks
on every formatting change and cannot be verified without shipping the source alongside the
nota. `engineVersion` plus a public repo is the honest version of that claim.

## 8. Engine signature

```ts
// core/engine/simulate.ts
export function simulate(input: SimulateInput): SimulateOutput;
```

`now` and `resultId` are **injected** through `SimulateInput`. The engine never reads the
clock and never generates IDs. Same inputs produce byte-identical output. That is what makes
verification possible.

`SimulateInput` and `SimulateOutput` both live in `core/types/simulate-io.ts`, not next to
the implementation. A file that only declares types cannot have a meaningful test, and
section 9 requires a test for every non-type file.

## 9. Architecture verification

These must all pass. The commands belong in the README.

```bash
npm run lint          # zero errors, including every limit in section 4
npm run typecheck     # tsc --noEmit
npm run test          # unit plus integration
npm run check:arch    # no layer violations, no oversized files, tests exist
```

`scripts/check-arch.mjs` checks three things:

1. No file under `core/` imports from another layer.
2. No file exceeds 150 lines.
3. Every `core/` file outside `core/types/` has a matching test in `tests/unit/`.

`core/types/` is exempt from check 3 because those files declare types and nothing else. The
`tsc` run is what tests them.
