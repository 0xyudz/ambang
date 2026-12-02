# Session 17 — receipt, use cases, and the judge-runnable verifier

## The claim this session makes

Every number on the site is recomputable by a stranger. Not "trust our server",
not "here is a screenshot": take the receipt, take the committed snapshot, run
`node scripts/verify.mjs <receipt>`, and either the hash matches or it does not.

That is the only reason the receipt exists. It is not a log line and it is not a
database row. It is a claim with a fixed input set and one hash, and the verifier
is the thing that checks the claim without a key, a server, or a network.

## The chain

```
snapshot (hashed) + params  ->  simulate (pure)  ->  result
      |                                              |
      +---------- resultHash = sha256(engineVersion, snapshotHash, params, result)
                                                     |
                                          receipt  ->  Solana memo (session 18)
                                                     |
                                          scripts/verify.mjs recomputes it
```

`runSimulation` walks the left side and stops at the receipt. `verifyResult` walks
it again from the receipt and compares. `scripts/verify.mjs` is the same walk for a
machine that has Node but no TypeScript.

## Files

| File | Effective lines | Responsibility |
|---|---|---|
| `application/build-receipt.ts` | 43 | the receipt shape and the one hash payload |
| `application/run-simulation.ts` | 70 | snapshot → verify → simulate → receipt |
| `application/verify-result.ts` | 94 | recompute a receipt, return findings |
| `application/engine-entry.ts` | 5 | the bundle surface for the verifier |
| `vite.engine.config.ts` | 17 | build `dist/engine.mjs`, external `node:` |
| `scripts/verify.mjs` | 155 | zero-dependency CLI, three exit codes |
| `tests/integration/run-simulation.test.ts` | 136 | the use case and its hash claims |
| `tests/integration/verify-result.test.ts` | 127 | genuine, flipped, and tampered receipts |

## What the hash covers, and what it deliberately does not

```ts
resultHash = sha256(canonicalize({ engineVersion, snapshotHash, params, result }))
```

`resultId` and `createdAt` are outside it. Two runs over the same snapshot with
the same params must produce the same hash on different days; the hash proves the
computation, not the clock. A hash that moved with `createdAt` would only prove
that a receipt was created, which is not the claim.

`pool` and `date` are also outside the hash, but for a different reason: they are
locators, not evidence. They say which committed file to read. `snapshotHash`
already commits to the file's full contents, so hashing the locator would make
the hash change if a snapshot were ever moved.

The receipt carries the **hash**, not the `SimulateOutput`. Storing the result and
hashing it would only prove the receipt was not edited after it was written.
Recomputing proves the engine actually produces the number, which is the stronger
claim and the one a judge can check.

## Deviations from the contract

Three, each forced by the code that already exists:

1. **`Receipt` has `pool` and `date`.** The contract's shape has neither, but
   `verifyResult` is handed only a receipt and a `readSnapshot(pool, date)` function.
   Without the locator it cannot find the snapshot it is supposed to verify.
2. **`RunSimulationDeps` and `VerifyDeps` take `config`.** The engine has read
   `AmbangConfig` since session 13 (weights, bands, clamps). A use case that
   calls `simulate` cannot omit it without inventing a second source of truth.
3. **Two files beyond the six named.** `application/engine-entry.ts` and
   `vite.engine.config.ts` are the bundle the prompt itself requires in its
   option 1. The entry exposes exactly `simulate`, `canonicalize`, `sha256` and
   `buildReceipt`, and nothing else.

The integration tests live at `tests/integration/` as the contract names. No test
tree mirroring rule applies outside `core/` and `config/`.

## The verifier

`scripts/verify.mjs` is dependency-free. It cannot import `core/*.ts`, and it
does not fall back to `tsx`: a judge may be offline. It imports `dist/engine.mjs`,
built by `npm run build:engine`, and refuses to run if that artifact is missing.

It accepts either a file path or a JSON string. It prints the stored and
computed snapshot hash, the stored and computed result hash, `MATCH` or
`MISMATCH`, and one line per discrepancy. Exit codes are 0, 1 and 2.

Measured on the committed fixture:

```
Ambang verifier — offline, no key, no network
receipt          receipt-sample-2026-12-03 (3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02)
engine        1.0.0 (verifier 1.0.0)
snapshotHash  stored   sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
              computed sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
resultHash    stored   sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45
              computed sha256:43647584bbb48372230e46ffc2b14f49f9396b25669362897096cdcb113caa45
MATCH

exit=0
```

The other two paths were exercised by hand as well. Flipping the last hex digit
of `resultHash` prints `MISMATCH` with the `resultHash differs` finding and exits
1; passing `{}` prints `malformed receipt: resultId must be a string; ...` and exits
2. `dist/` is gitignored, so a fresh checkout must run `npm run build:engine`
before verifying — the CLI says exactly that instead of doing something
unverifiable.

## The fixture is a real run

`tests/fixtures/receipt-sample.json` was produced by calling `runSimulation` on the
committed Raydium snapshot, not typed by hand:

| Input | Value |
|---|---|
| pool | `3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv` |
| date | `2026-12-02` |
| size | 1000 |
| widthPct | 10 |
| lookbackDays | 90 |
| model | `clmm` |
| includeCosts | true |
| gasUsd | 0.02 |
| swappedFraction | 0.5 |
| feeTier | 0.003 |

`createdAt` is `2026-12-03T00:00:00.000Z` and `resultId` is
`receipt-sample-2026-12-03`; both are outside the hash, and the clock test proves
that changing them does not move `resultHash`.

## Sabotage checks

One file per script, backup restored in the same command, markers asserted zero
after.

| Sabotage | File | Tests failed |
|---|---|---|
| `createdAt` added to the hash payload | `build-receipt.ts` | **2** |
| `resultId` added to the hash payload | `build-receipt.ts` | **2** |
| Snapshot check skipped before simulating | `run-simulation.ts` | **2** |
| `isMatch` always true | `verify-result.ts` | **4** |
| `snapshotOk` always true | `verify-result.ts` | **1** |

The `isMatch` sabotage is the loudest: it breaks the flipped hash, the version
check, the tampered snapshot and the renamed snapshot at once, which is exactly
the set of claims the verifier exists to make.

The snapshot sabotage is caught twice — once by the tampered-hash test and once
by the empty-hash test — because both assert the same rule from different angles:
a snapshot that fails its own hash is never simulated.

## Verification

```
lint        clean
typecheck   clean
test        947 passed (50 files)   — 933 before this session
check:arch  layer purity 51 files / file size 123 files, largest 322 /
            test coverage 44 source files, 38 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
build:engine  dist/engine.mjs 28.66 kB (gzip 6.99 kB)
```

## Test 9

Not applicable to the use cases: `runSimulation` and `verifyResult` are the I/O
edge, and they take their I/O as injected dependencies. The purity they depend on
was established for `simulate` in session 13 and is still asserted there. What
this session adds is determinism at the receipt level: two runs with different
clocks and different ids produce the same `resultHash`, and that is a test, not a
comment.
