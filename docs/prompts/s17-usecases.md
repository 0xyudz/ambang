# Session 17 â€” use cases, receipt, and the judge-runnable verifier

Read: `docs/brief/02-architecture.md` sections 7 and 9, and `docs/brief/04-features.md` T1â€“T3.

Create six files:

```
application/run-simulation.ts
application/build-receipt.ts
application/verify-result.ts
scripts/verify.mjs
tests/integration/run-simulation.test.ts
tests/integration/verify-result.test.ts
```

## The chain this session completes

```
snapshot (hashed) + params  ->  simulate (pure)  ->  result
      |                                              |
      +---------- resultHash = sha256(engineVersion, snapshotHash, params, result)
                                                     |
                                          receipt  ->  Solana memo (session 18)
                                                     |
                                          scripts/verify.mjs recomputes it
```

A judge runs `npx ambang verify <receipt>` or `node scripts/verify.mjs <receipt>` on their own
machine, with no key, no server, no network. If the hash matches, the number they saw on the
site is the number the engine produces. That is the whole trust argument.

## `build-receipt.ts`

```ts
export type Receipt = {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly params: SimParams;
  readonly resultHash: string;
  readonly createdAt: string;
};

export function buildReceipt(input: {
  readonly resultId: string;
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly params: SimParams;
  readonly result: SimulateOutput;
  readonly createdAt: string;
  readonly hasher: Hasher;
}): Receipt;
```

`resultHash = hasher(canonicalize({ engineVersion, snapshotHash, params, result }))`.

Note what is **not** in the hash: `createdAt` and `resultId`. Two runs with the same data and
the same params must produce the same `resultHash` on different days. That is what makes the
hash a proof about the computation rather than a proof about the clock.

## `run-simulation.ts`

```ts
export async function runSimulation(deps: {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly now: () => string;
  readonly newId: () => string;
  readonly engineVersion: string;
}, request: { readonly pool: string; readonly date: string; readonly params: SimParams }): Promise<{ readonly output: SimulateOutput; readonly receipt: Receipt; readonly snapshot: Snapshot }>;
```

Steps: read snapshot â†’ verify its `canonicalHash` and throw if it does not match â†’ build
`SimulateInput` â†’ `simulate` â†’ `buildReceipt`. Return all three.

If the snapshot hash does not match, throw with the pool, date, stored hash and computed
hash. A snapshot that fails its own hash must never be simulated â€” otherwise every
downstream number is unverifiable.

## `verify-result.ts`

```ts
export async function verifyResult(deps: {
  readonly readSnapshot: (pool: string, date: string) => Snapshot;
  readonly hasher: Hasher;
  readonly engineVersion: string;
}, receipt: Receipt): Promise<{
  readonly isMatch: boolean;
  readonly computedHash: string;
  readonly storedHash: string;
  readonly snapshotOk: boolean;
  readonly notes: readonly string[];
}>;
```

Recomputes from the snapshot and compares. Returns findings; never throws on a mismatch.
`notes` explains each discrepancy in one sentence.

## `scripts/verify.mjs`

Zero dependencies. Must run with plain `node scripts/verify.mjs <file-or-receipt-json>`.

It cannot import the TypeScript `core/` files. So it does one of two things:

1. Read `dist/engine.mjs`, a bundle built by `npm run build:engine`, and use it. Add that
   script to `package.json` using `vite build --config vite.engine.config.ts` with the engine
   as the entry, output `dist/engine.mjs`, format `es`.
2. Or, for a first version, invoke `npx tsx` â€” but that is a dependency and a judge may not
   have network. Do not do this.

Take option 1. Create `vite.engine.config.ts` as a seventh file. The bundle exposes
`simulate`, `canonicalize`, `sha256`, and `buildReceipt`.

Behaviour:

- Accept either a receipt JSON file path or a receipt JSON string.
- Print the stored `resultHash` and the recomputed one.
- Print `MATCH` or `MISMATCH`, and for a mismatch print which field diverged.
- Exit 0 on match, 1 on mismatch, 2 on a malformed receipt.
- Print nothing about the API key, because it has no access to one.

Also add to `package.json`:

```json
"build:engine": "vite build --config vite.engine.config.ts"
```

And make `verify.mjs` refuse to run if `dist/engine.mjs` is missing, telling the user to run
`npm run build:engine` first. It must not silently fall back to something unverifiable.

## Tests

`run-simulation.test.ts`:

- Produces a receipt whose `resultHash` matches a manual recomputation.
- Two runs with different `now` produce the same `resultHash` and different `createdAt`.
- A snapshot with a tampered `canonicalHash` throws before simulating.
- A tampered candle changes the `resultHash`.

`verify-result.test.ts`:

- A genuine receipt returns `isMatch: true`.
- Flipping one digit in `storedHash` returns `isMatch: false` with a note.
- A tampered snapshot returns `snapshotOk: false`.

## Do not

- Do not put `createdAt` or `resultId` into `resultHash`.
- Do not make `verify.mjs` depend on the network, the API key, or our server.
- Do not let `verify.mjs` import from `core/*.ts` directly.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build:engine
```

Then run, by hand, and paste the output:

```bash
node scripts/verify.mjs tests/fixtures/receipt-sample.json
```

Create `tests/fixtures/receipt-sample.json` from a real run â€” I will generate it and drop it in.
If it is missing, stop and ask me rather than inventing one.

Suggested commit: `session-17: receipt, use cases, and zero-dependency verifier`
