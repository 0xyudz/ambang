# 02 â€” Architecture and data contracts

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

## 2. Directory tree â€” one responsibility per file

```
ambang/
â”œâ”€â”€ AGENTS.md
â”œâ”€â”€ opencode.jsonc
â”œâ”€â”€ package.json
â”œâ”€â”€ tsconfig.json
â”œâ”€â”€ eslint.config.js
â”œâ”€â”€ config/
â”‚   â”œâ”€â”€ config.json                  every weight, clamp, threshold, fallback table
â”‚   â””â”€â”€ load-config.ts               validates and freezes config; throws on unknown keys
â”‚
â”œâ”€â”€ core/                            PURE DOMAIN
â”‚   â”œâ”€â”€ types/                       domain types, one primary type per file
â”‚   â”‚   â”œâ”€â”€ candle.ts                Candle tuple
â”‚   â”‚   â”œâ”€â”€ pool-meta.ts             PoolMeta
â”‚   â”‚   â”œâ”€â”€ sim-params.ts            SimParams
â”‚   â”‚   â”œâ”€â”€ config.ts                AmbangConfig
â”‚   â”‚   â”œâ”€â”€ simulate-io.ts           SimulateInput, SimulateOutput, Summary, DailyRow
â”‚   â”‚   â””â”€â”€ snapshot.ts              Snapshot, Provenance, SnapshotIndexEntry
â”‚   â”œâ”€â”€ engine/
â”‚   â”‚   â”œâ”€â”€ simulate.ts              orchestrates one simulation from loaded data
â”‚   â”‚   â”œâ”€â”€ il/
â”‚   â”‚   â”‚   â”œâ”€â”€ constant-product.ts  IL(k) only
â”‚   â”‚   â”‚   â”œâ”€â”€ concentrated.ts      CLMM position value only
â”‚   â”‚   â”‚   â””â”€â”€ select-model.ts      chooses CP vs CLMM from pool.type
â”‚   â”‚   â”œâ”€â”€ fees/
â”‚   â”‚   â”‚   â”œâ”€â”€ daily-fee.ts         one day's fee revenue
â”‚   â”‚   â”‚   â”œâ”€â”€ share-of-pool.ts     size / (TVL + size)
â”‚   â”‚   â”‚   â””â”€â”€ sensitivity-band.ts  TVL x0.5 / x2 band
â”‚   â”‚   â”œâ”€â”€ costs/
â”‚   â”‚   â”‚   â”œâ”€â”€ swap-cost.ts         entry and exit are the same formula, called twice
â”‚   â”‚   â”‚   â”œâ”€â”€ rebalance-cost.ts
â”‚   â”‚   â”‚   â””â”€â”€ slippage-estimate.ts depth-based, size / reserveInUsd
â”‚   â”‚   â”œâ”€â”€ range/
â”‚   â”‚   â”‚   â”œâ”€â”€ bounds.ts            spot + width -> [lower, upper]
â”‚   â”‚   â”‚   â”œâ”€â”€ fraction-in-range.ts frac from OHLC
â”‚   â”‚   â”‚   â””â”€â”€ exit-count.ts        how many times price left the range
â”‚   â”‚   â”œâ”€â”€ curve/
â”‚   â”‚   â”‚   â”œâ”€â”€ range-curve.ts       net vs width sweep
â”‚   â”‚   â”‚   â””â”€â”€ find-optimum.ts      argmax plus plateau detection
â”‚   â”‚   â”œâ”€â”€ rolling/
â”‚   â”‚   â”‚   â”œâ”€â”€ entry-dates.ts       enumerate valid entry dates
â”‚   â”‚   â”‚   â”œâ”€â”€ outcomes.ts          run the simulation per entry date
â”‚   â”‚   â”‚   â””â”€â”€ percentiles.ts       p5, median, p95, win rate
â”‚   â”‚   â””â”€â”€ score/
â”‚   â”‚       â”œâ”€â”€ components.ts        the four scored components, each isolated
â”‚   â”‚       â””â”€â”€ position-health.ts   assembles score, band and label
â”‚   â”œâ”€â”€ validation/
â”‚   â”‚   â”œâ”€â”€ clamps.ts                one exported clamp per parameter
â”‚   â”‚   â””â”€â”€ schemas.ts               shape validation for params and snapshot
â”‚   â”œâ”€â”€ hash/
â”‚   â”‚   â”œâ”€â”€ canonicalize.ts          deterministic JSON serialization
â”‚   â”‚   â””â”€â”€ digest.ts                sha256 wrapper, hex formatting
â”‚   â””â”€â”€ format/
â”‚       â”œâ”€â”€ usd.ts
â”‚       â”œâ”€â”€ pct.ts
â”‚       â””â”€â”€ assumptions.ts           builds the assumed/estimated/measured strings
â”‚
â”œâ”€â”€ adapters/                        I/O BOUNDARIES â€” thin, no business logic
â”‚   â”œâ”€â”€ coingecko/
â”‚   â”‚   â”œâ”€â”€ client.ts                fetch + auth header + retry + 429 backoff
â”‚   â”‚   â”œâ”€â”€ rate-limit.ts            token bucket, call counter, hard cap
â”‚   â”‚   â”œâ”€â”€ endpoints/
â”‚   â”‚   â”‚   â”œâ”€â”€ pools.ts
â”‚   â”‚   â”‚   â”œâ”€â”€ ohlcv.ts             including before_timestamp paging
â”‚   â”‚   â”‚   â”œâ”€â”€ trades.ts            trades/range plus cursor pagination
â”‚   â”‚   â”‚   â”œâ”€â”€ megafilter.ts
â”‚   â”‚   â”‚   â”œâ”€â”€ search.ts
â”‚   â”‚   â”‚   â””â”€â”€ rwa.ts
â”‚   â”‚   â””â”€â”€ mappers/
â”‚   â”‚       â”œâ”€â”€ pool.ts              raw API shape -> core Pool
â”‚   â”‚       â”œâ”€â”€ ohlcv.ts             raw rows -> core Candle[]
â”‚   â”‚       â””â”€â”€ fee-tier.ts          3-step chain -> { value, source }
â”‚   â”œâ”€â”€ solana/
â”‚   â”‚   â”œâ”€â”€ memo.ts                  write a memo transaction
â”‚   â”‚   â””â”€â”€ rpc.ts                   read a memo by signature
â”‚   â”œâ”€â”€ jupiter/
â”‚   â”‚   â””â”€â”€ quote.ts                 read-only quote for slippage validation
â”‚   â””â”€â”€ storage/
â”‚       â”œâ”€â”€ sha256.ts                node:crypto implementation of the Hasher type
â”‚       â”œâ”€â”€ snapshot-writer.ts
â”‚       â”œâ”€â”€ snapshot-reader.ts
â”‚       â””â”€â”€ snapshot-index.ts
â”‚
â”œâ”€â”€ application/                     USE CASES
â”‚   â”œâ”€â”€ build-snapshot.ts            discover -> fetch -> map -> hash -> write
â”‚   â”œâ”€â”€ build-receipt.ts             assemble and hash the result receipt
â”‚   â”œâ”€â”€ run-simulation.ts            load snapshot -> validate -> simulate -> receipt
â”‚   â”œâ”€â”€ diagnose-position.ts         manual position -> current IL -> optimal range
â”‚   â”œâ”€â”€ compare-pools.ts             same range across pools of one pair
â”‚   â””â”€â”€ verify-result.ts             recompute and compare to the on-chain memo
â”‚
â”œâ”€â”€ app/                             PRESENTATION
â”‚   â”œâ”€â”€ src/pages/                   pool-picker, configurator, result,
â”‚   â”‚                                range-curve, rolling-entry, methodology, judge-lab
â”‚   â”œâ”€â”€ src/components/              one presentational component per file
â”‚   â””â”€â”€ src/state/                   one store per concern
â”‚
â”œâ”€â”€ scripts/
â”‚   â”œâ”€â”€ gates.mjs                    Phase 0
â”‚   â”œâ”€â”€ snapshot.mjs                 cron entry
â”‚   â”œâ”€â”€ stamp.mjs                    Solana memo entry
â”‚   â”œâ”€â”€ verify.mjs                   zero-dependency, judge-runnable
â”‚   â””â”€â”€ check-arch.mjs               architecture verification
â”‚
â”œâ”€â”€ data/
â”‚   â”œâ”€â”€ index.json
â”‚   â””â”€â”€ snapshots/{pool}/{date}.json
â”‚
â”œâ”€â”€ tests/
â”‚   â”œâ”€â”€ unit/                        mirrors core/ one-to-one
â”‚   â”œâ”€â”€ integration/                 application/ use cases with fixtures
â”‚   â””â”€â”€ fixtures/                    recorded real API responses
â”‚
â””â”€â”€ docs/
    â”œâ”€â”€ gates.md
    â”œâ”€â”€ methodology.md
    â”œâ”€â”€ decisions.jsonl
    â””â”€â”€ brief/                       these files
```

## 3. Naming and exports

- Named exports only. No `export default`.
- One primary export per file, and the file name matches it: `fraction-in-range.ts`
  exports `fractionInRange`.
- Booleans: `is*`, `has*`, `can*`, `should*`.
- Pure transforms: verb-first â€” `computeDailyFee`, `mapPool`, `canonicalize`.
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
    "feeTier": { "value": 0.0025, "source": "api | dex-default | user" }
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

## 7. Receipt (result receipt)

Every simulation produces a receipt:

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
with the same params must produce the same `resultHash` on different days â€” the hash proves
the computation, not the clock.

There is no `engineHash` field. Pinning the engine by source hash sounds rigorous but breaks
on every formatting change and cannot be verified without shipping the source alongside the
receipt. `engineVersion` plus a public repo is the honest version of that claim.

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
