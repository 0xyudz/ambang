# Session 8 â€” snapshot pipeline

Read: `docs/brief/02-architecture.md` sections 5 and 6, and `docs/brief/05-delivery.md`
section 1.

This is the session that makes verification possible. Everything after it depends on the
snapshot being hashed correctly, so do not rush it and do not simplify the contract.

Create these files:

```
adapters/storage/snapshot-writer.ts
adapters/storage/snapshot-reader.ts
adapters/storage/snapshot-index.ts
application/build-snapshot.ts
scripts/snapshot.mjs
tests/integration/build-snapshot.test.ts
```

Six files.

## Snapshot contract

`data/snapshots/{pool}/{YYYY-MM-DD}.json`, exactly the shape in `02-architecture.md`
section 5. Reproduced here so you do not have to go looking:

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
    { "path": "/onchain/networks/solana/pools/{pool}/ohlcv/day", "params": { "limit": 1000 }, "fetchedAt": "<ISO8601>" }
  ],
  "series": { "day": [[0, 0, 0, 0, 0, 0]] },
  "canonicalHash": "sha256:<hex>"
}
```

Critical detail: `canonicalHash` is computed over the snapshot **without** the
`canonicalHash` field itself. Otherwise the hash includes itself and can never be verified.
Implement it as: build the object, canonicalize and hash it, then attach the hash. In the
reader, strip the field before recomputing. Test both directions.

`fetchedAt` is inside the hashed payload. That is deliberate â€” it pins the data to a moment.
It also means a re-fetch produces a different hash, which is correct: the data changed.

## `snapshot-writer.ts`

```ts
export function writeSnapshot(dir: string, snapshot: Snapshot): string; // returns the path
```

- Creates `data/snapshots/{pool}/` if absent.
- Writes with 2-space indentation and a trailing newline, so diffs are readable.
- Writes to `{path}.tmp` then renames. A crash mid-write must not leave a corrupt snapshot
  that looks valid.
- Refuses to overwrite an existing file with a different `canonicalHash` unless `force` is
  passed. Two different snapshots for the same pool and day is a data bug worth surfacing.

## `snapshot-reader.ts`

```ts
export function readSnapshot(dir: string, pool: string, date: string): Snapshot;
export function verifySnapshotHash(snapshot: Snapshot, hasher: Hasher): boolean;
```

`verifySnapshotHash` strips `canonicalHash`, recomputes, compares. Returns a boolean, and the
caller reports it. Never throw on a mismatch â€” a mismatch is a finding.

## `snapshot-index.ts`

Builds `data/index.json`: an array of `{ pool, name, dex, date, canonicalHash, candles, firstTs, lastTs }`,
sorted by pool then date. The UI reads this instead of scanning the filesystem, because the
browser cannot scan the filesystem.

Write it from `build-snapshot` after every successful snapshot, so it is never stale.

## `application/build-snapshot.ts`

```ts
export async function buildSnapshot(deps: {
  readonly client: Client;
  readonly config: AmbangConfig;
  readonly hasher: Hasher;
  readonly now: () => string;
  readonly targetDays: number;
}, poolAddress: string): Promise<Snapshot>;
```

Steps:

1. `getPool` â†’ `mapPool` â†’ `resolveFeeTier`. If the pool 404s, throw with the address.
2. `fetchOhlcvRange` for `targetDays`, paging with `before_timestamp`.
3. `mapCandles`.
4. If fewer candles than requested, record it in the snapshot rather than failing â€” a pool
   with 90 days of history is still usable, and the UI warns about short history. But if
   there are fewer than 30 candles, throw: a simulation on 29 days is not a simulation.
5. Assemble, hash, return.

Every API call appends to `provenance` with its path, params and timestamp.

## `scripts/snapshot.mjs`

The cron entry point. Reads `.env`, builds the client and limiter from `config/config.json`,
reads a pool list from `config/pools.json` (create it with 3 pools to start; I will extend
it), and writes one snapshot per pool per day.

- One failing pool must not abort the others. Collect failures and report them at the end.
- Print a summary: `ok 3, failed 1, calls 47`.
- Exit 1 if any pool failed, so cron alerts.
- Never run more than `quota.maxCallsPerRun` calls.

## Test

`tests/integration/build-snapshot.test.ts` with a stubbed client that replays the fixtures
from session 7:

- Builds a snapshot with the expected candle count.
- `verifySnapshotHash` returns true for a freshly built snapshot.
- Mutating one candle value makes `verifySnapshotHash` return false.
- Adding a `canonicalHash` field manually and then verifying still works (the strip works).
- Fewer than 30 candles throws.
- A 404 from `getPool` throws with the address in the message.

## Do not

- Do not put `canonicalHash` inside the hashed payload. This is the one bug that would make
  the whole verification story fake.
- Do not fetch anything in the browser later. This script is the only writer.
- Do not write `data/` files from tests into the real `data/` directory. Use a temp dir.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Then I will run `npm run snapshot` myself against the live API and inspect
`data/index.json` before we build the engine on top of it.

Suggested commit: `session-8: snapshot pipeline with canonical hash and provenance`
