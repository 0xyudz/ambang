# Session 8 — snapshot pipeline: deviations and measurements

Everything here was observed while building the snapshot pipeline. Where the
session contract (`docs/prompts/s08-snapshot.md`) and the implementation
disagree, the reason is recorded below rather than left in a commit message.

## Files created beyond the contract's six

The contract lists six files. Nine were needed. Each addition closes a gap the
six could not close:

| File | Why it exists |
|---|---|
| `scripts/lib/ts-resolve.mjs` | Node 24 strips types but does **not** rewrite `./x.js` to `x.ts`. Every module in this repo imports neighbours as `.js` (required by `moduleResolution: "bundler"` + `isolatedModules`), so `scripts/snapshot.mjs` cannot import `.ts` code without a resolver hook. Measured: `ERR_MODULE_NOT_FOUND: .../core/hash/canonicalize.js`. `package.json`'s `snapshot` script passes `--import` so the flag is not a thing a person remembers. |
| `adapters/coingecko/recording-client.ts` | Provenance has to be captured where the request is made. The paging loop chooses `before_timestamp` itself; a builder reconstructing provenance afterwards would write a plausible, wrong list. A decorator also means a future endpoint is recorded without anyone remembering to record it. |
| `config/load-pools.ts` + `tests/unit/config/load-pools.test.ts` | `config/pools.json` was requested by the contract but had no validator. `check-arch` requires a test for every non-type file under `config/`, and an unvalidated pool list fails as a confusing API 404 rather than a named typo. |

## Contract points that had to be reinterpreted

**`buildSnapshot` does not write `data/index.json`.** The contract says "write it
from `build-snapshot` after every successful snapshot", but the specified
signature takes no directory argument, and a use case that writes files is not a
use case. The index is rebuilt by `scripts/snapshot.mjs` immediately after each
successful write, so it is never stale. The invariant the contract wanted is
preserved; the layering is.

**The hash covers `fetchedAt`.** `core/types/snapshot.ts` previously commented
that `fetchedAt` was *outside* the hash. The contract says it is inside, and the
contract is right: pinning the data to a moment is part of the claim. The stale
comment was corrected. The consequence is that a re-fetch always produces a
different hash — which is why the cron skips a day already recorded rather than
rewriting it.

**`SnapshotIndexEntry` field names changed** to the contract's
`{ pool, name, dex, date, canonicalHash, candles, firstTs, lastTs }`. The earlier
draft type used `poolName`/`candleCount`/`oldestCandle`/`newestCandle`, which
would have drifted from the file on disk.

**`Provenance.params` accepts `boolean`.** `include_empty_intervals` is genuinely
boolean; stringifying it would make the recorded request differ from the one
that was made.

## Two bugs found by running it, not by reading it

**1. The day in progress was being snapshotted.** The first live run recorded a
2026-12-02 candle with 45.8M of volume while the closed days around it carried
78M–124M. That is the partial-candle trap G1 already measured (ratio 1.0340 →
0.3590 when the incomplete row is included). `closedDaysOnly` now drops the
current UTC day, so the series ends at the last closed day. The side effect is
that a day's snapshot is stable once the day is over.

**2. Re-running the cron always failed.** `fetchedAt` is inside the hash, so a
second run on the same UTC day produced a different hash and `writeSnapshot`
correctly refused to overwrite. The script now checks for the day's file
**before** any request and reports `skip`, which also means a no-op run costs
`calls 0` instead of 13.

## Live measurement, 2026-12-02

`npm run snapshot` against the live API, 3 pools from `config/pools.json`:

```
ok      Orca SOL/USDC  215 candles
ok      Raydium CLMM SOL/USDC  216 candles
ok      PancakeSwap v3 USDT/USDC  511 candles

ok 3, failed 0, calls 13
```

A second run the same day: `ok 3, failed 0, calls 0`, all three `skip`.

All three snapshot hashes were re-verified in a **separate process** that used
only `canonicalize` + `sha256` and did not import the reader: 3/3 `MATCH`.

## Two findings that affect the product, not this session's code

**Fee tier is `null` for 2 of the 3 tracked pools.** `config/config.json`'s
`feeTier.dexDefaults` has keys `raydium`, `orca`, `meteora`, `pumpswap`. The
Raydium CLMM pool reports `dex: "raydium-clmm"` and the PancakeSwap pool
`dex: "pancakeswap-v3-solana"`, neither of which is a key. Combined with G2
(`pool_fee_percentage` is `null` on every Solana pool), those two pools resolve
to `feeTier: null` and the UI will render `—` with a reason. This is the correct
behaviour — a guess would be indistinguishable from a measurement — but it means
the default pool list mostly shows a missing fee. Either the fee defaults need
entries for the CLMM dex ids, or the default list should prefer pools whose DEX
is covered. **Not changed here**, because inventing a fee for `raydium-clmm` is a
measurement decision, not a plumbing one.

**The Raydium pool has a candle older than its own `pool_created_at`.**
`pool_created_at` is `2026-05-01T00:00:00Z`; the oldest candle is
`2026-04-30T00:00:00Z`, one day earlier. The Orca pool shows the same shape at
second granularity (`00:00:06Z` vs a `00:00:00Z` candle). This is Coingecko's
data, recorded as returned. The snapshot does not correct it, because silently
trimming history would make the file disagree with the API response it claims to
contain.
