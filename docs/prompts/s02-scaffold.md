# Session 2 â€” scaffold, domain types, architecture checker

Read: `docs/brief/00-mission.md` and `docs/brief/02-architecture.md`.

Do not start this session until `docs/gates.md` exists and every gate has a verdict. If G1
failed, stop and tell me â€” the product changes to an IL-only planner.

Create these files, nothing else:

```
config/config.json
config/load-config.ts
core/types/candle.ts
core/types/pool-meta.ts
core/types/sim-params.ts
core/types/config.ts
core/types/simulate-io.ts
core/types/snapshot.ts
scripts/check-arch.mjs
```

Nine files. That is the whole session.

## Directories

Create the empty tree from `02-architecture.md` section 2 with a `.gitkeep` in each empty
leaf so git tracks them. Only leaves that will receive files later â€” do not create folders
you cannot name a file for.

## `core/types/*`

One primary type per file. Named exports only, no default exports. Types only â€” no logic, no
imports outside `core/types/`.

```ts
// candle.ts
export type Candle = readonly [number, number, number, number, number, number];
// ts, open, high, low, close, volumeUsd
```

```ts
// pool-meta.ts
export type FeeTierSource = "api" | "dex-default" | "user";
export type PoolType = "clmm" | "cp" | "unknown";
export type FeeTier = { readonly value: number; readonly source: FeeTierSource };
export type PoolMeta = {
  readonly address: string;
  readonly name: string;
  readonly dex: string | null;
  readonly type: PoolType;
  readonly reserveInUsd: string; // raw string from the API, never coerced here
  readonly poolCreatedAt: string | null;
  readonly feeTier: FeeTier;
};
```

`sim-params.ts`, `config.ts`, `simulate-io.ts` follow `03-engine.md` section 1 exactly. Read
only section 1 of that file for the shapes; do not read the rest of the engine spec yet.

`snapshot.ts` declares `Snapshot`, `Provenance` and `SnapshotIndexEntry` from
`02-architecture.md` section 5. Declare them now so session 8 has a type to write against.

`AmbangConfig` in `core/types/config.ts` is the type. The values live in
`config/config.json`. Keep them separate.

## `config/config.json`

Every tunable number in the product lives here. No thresholds in code.

```json
{
  "version": "1.0.0",
  "feeTier": {
    "dexDefaults": {
      "raydium": 0.0025,
      "orca": 0.003,
      "meteora": 0.003,
      "pumpswap": 0.0025
    },
    "min": 0,
    "max": 0.1
  },
  "costs": {
    "swapFee": 0.0025,
    "gasUsd": 0.02,
    "slippageCoefficient": 0.5,
    "slippageCap": 0.05
  },
  "clamps": {
    "widthPct": { "min": 1, "max": 100 },
    "size": { "min": 10, "max": 10000000 },
    "lookbackDays": { "min": 7, "max": 730 },
    "feeTier": { "min": 0, "max": 0.1 },
    "slippage": { "min": 0, "max": 0.5 },
    "gasUsd": { "min": 0, "max": 100 }
  },
  "score": {
    "weights": { "timeInRange": 35, "feeCoversCost": 30, "drawdown": 20, "costRatio": 15 },
    "bands": { "safe": 70, "borderline": 40 }
  },
  "curve": { "minWidthPct": 1, "maxWidthPct": 100, "stepPct": 1, "plateauTolerance": 0.01 },
  "rolling": { "horizonDays": 30, "minEntryDates": 10 },
  "tvlBand": { "lowFactor": 0.5, "highFactor": 2 },
  "quota": { "maxCallsPerRun": 400, "requestsPerSecond": 5 }
}
```

Adjust the DEX defaults only if you can cite a source. Otherwise leave them and note in
`docs/methodology.md` that they are documented defaults, not live values.

## `config/load-config.ts`

- Reads and parses `config/config.json`.
- Validates shape, then `Object.freeze`s deeply.
- Throws on an unknown top-level key. A typo in config must fail loudly, not silently
  default.
- Exports `loadConfig(): AmbangConfig`.
- This file may use `node:fs` â€” it lives in `config/`, not `core/`.

## `scripts/check-arch.mjs`

Three checks, each printing its own line and a final PASS/FAIL:

1. **Layer purity.** Walk `core/**/*.ts` and fail if any file imports a path containing
   `adapters/`, `application/`, `app/`, `scripts/`, or any of `node:`, `fs`, `path`,
   `@solana/`, `axios`. Parse `import ... from "..."` with a regex â€” do not add a parser
   dependency.
2. **File size.** Fail if any `.ts` file outside `node_modules`, `dist`, `data` exceeds 150
   lines, counting non-blank non-comment lines the same way `max-lines` does. `.mjs` under
   `scripts/` is capped at 400.
3. **Test coverage.** Every `.ts` file under `core/` **except `core/types/*`** must have a
   matching test at `tests/unit/<mirrored path>.test.ts`. Report missing ones, with the
   expected path.

   `core/types/` is exempt because those files only declare types. `tsc` tests them.

Exit 1 on any failure. Print counts, e.g. `core files: 14, tested: 14, exempt: 6`.

`check-arch.mjs` must work when `core/` is empty or missing â€” print `core files: 0` and pass
that check. Otherwise session 2 cannot finish green.

## Do not

- Do not write any engine, hash, or format code. That is sessions 4 onward.
- Do not add dependencies.
- Do not create `utils.ts`, `helpers.ts`, `misc.ts`, `common.ts`, `shared.ts`.

## Finish

```powershell
npm run lint; npm run typecheck; npm run check:arch; npm run check:guards
```

`typecheck` was failing with `TS18003` before this session because no `.ts` file existed. It
must pass now. Paste the full output.

`check:guards` must report `All 13 guards held, 5 controls clean.` If it does not, you changed
something in `eslint.config.js` that you should not have. Revert it.

Suggested commit: `session-2: scaffold, domain types, architecture checker`
