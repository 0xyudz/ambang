# Session 7 â€” endpoints and mappers

Read: `docs/brief/02-architecture.md` section 2 and `docs/brief/03-engine.md` section 4.

Create these files:

```
adapters/coingecko/endpoints/pools.ts
adapters/coingecko/endpoints/ohlcv.ts
adapters/coingecko/endpoints/trades.ts
adapters/coingecko/mappers/pool.ts
adapters/coingecko/mappers/ohlcv.ts
adapters/coingecko/mappers/fee-tier.ts
tests/unit/adapters/fee-tier.test.ts
tests/unit/adapters/mappers.test.ts
tests/fixtures/pool-solana-usdc.json
tests/fixtures/ohlcv-solana-usdc.json
```

Ten files. If that is too many for one session, do the endpoints in this session and the
mappers next. Say so before starting rather than compressing.

## Endpoints

Thin. Each function builds a path, calls `client.get`, and returns `ApiResult` with the raw
response type. No mapping, no transformation.

Every function carries a comment with the doc URL it was verified against:

```ts
// https://docs.coingecko.com/reference/pool-address
export function getPool(client: Client, network: string, pool: string): Promise<ApiResult<RawPool>>;
```

Confirmed shapes, from the official pages:

**`pools.ts`**

```
GET /onchain/networks/{network}/pools?page=&sort=h24_volume_usd_desc&include=dex
GET /onchain/networks/{network}/pools/{address}?include=dex
GET /onchain/pools/megafilter?networks=&page=&sort=&reserve_in_usd_min=
```

`sort` on top-pools accepts only `h24_tx_count_desc` or `h24_volume_usd_desc`.

**`ohlcv.ts`**

```
GET /onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}?aggregate=&before_timestamp=&limit=&currency=&token=&include_empty_intervals=
```

- `timeframe`: `day | hour | minute | second`
- `limit`: max 1000
- `currency`: `usd | token`, default `usd`
- `before_timestamp`: integer seconds; the doc says it returns data **up to and including the
  candle containing that timestamp**, so page with `oldestTs - 1` to avoid repeating a candle
- Each row is `[timestamp, open, high, low, close, volume]`
- Max 6-month range per call; Analyst gets September 2021 onward

Write a `fetchOhlcvRange(client, opts)` helper that loops pages until it has the requested
number of days or a page comes back empty. It must stop on an empty page â€” do not loop
forever when a pool has no history.

**`trades.ts`**

```
GET /onchain/networks/{network}/pools/{pool}/trades/range?from=&to=&per_page=&cursor=
```

- `from` and `to` both required, ISO `YYYY-MM-DD`, window â‰¤ 30 days, neither in the future
- `per_page` 1..300
- Paginate with `cursor = meta.next_cursor`, passed back unchanged; `null` on the last page

## Mappers

`mappers/pool.ts` â€” `mapPool(raw): PoolMeta`. Rules:

- `reserve_in_usd` arrives as a **string**. Keep it as a string. Do not `Number()` it here.
  The engine decides when to parse.
- `type`: infer `"clmm"` when the DEX is a concentrated-liquidity venue, `"cp"` when it is a
  constant-product venue, else `"unknown"`. Put the venue lists in `config/config.json`
  under `poolTypeByDex`, not in code. If the dex is not in either list, `"unknown"` â€” and
  `"unknown"` means the result gets labelled conservative later, not that it is guessed.
- `dex` comes from `relationships.dex.data.id`, or `included` when `include=dex` was used.
- `poolCreatedAt` passes through as a string or `null`.

`mappers/ohlcv.ts` â€” `mapCandles(raw): Candle[]`.

- Rows are already `[ts, o, h, l, c, v]`. Validate: array of 6 finite numbers, `high >= low`,
  `high >= max(open, close)`, `low <= min(open, close)`. Drop nothing silently â€” if a row is
  malformed, collect it and throw a single error listing the bad row indices.
- Sort ascending by timestamp. The API returns newest first; do not assume order.
- Deduplicate by timestamp, keeping the last occurrence.

`mappers/fee-tier.ts` â€” `resolveFeeTier(raw, config, override): FeeTier`. The 3-step chain:

```
1. attributes.pool_fee_percentage is a non-null string  -> { value: Number(x) / 100, source: "api" }
2. config.feeTier.dexDefaults[dex]                       -> source: "dex-default"
3. caller-supplied override                              -> source: "user"
```

There is **no** "parse the fee out of the pool name" step. Phase 0 measured it to be
impossible on Solana: `pool_fee_percentage` was null for 12 of 12 pools across 7 DEXes, and
`pool_name` is a byte-identical duplicate of `name` that never contains a `%`. Do not add that
branch back. See `docs/gates.md`.

Traps to handle and test:

- `pool_fee_percentage` is **always** `null` on Solana in practice. That is the normal case,
  not an error, and step 1 exists only so a future non-null value is used correctly.
- The value is a **percentage string** (`"0.25"` means 0.25%), while the engine wants a
  fraction (`0.0025`). Convert once, here, and never again.
- Precedence is `api` > `dex-default` > `override`. Write the test that proves a non-null API
  value beats a user override, and a second test that proves an override beats the DEX
  default. The two tests disagree on purpose; that is what pins the order.
- If every step fails (unknown DEX, no override), return `null` and let the caller render
  `â€”`. Do not invent 0.003.

## Fixtures

`tests/fixtures/*.json` must be **real recorded responses**, not hand-written. I will record
them and drop them in; if they are absent when you start, stop and ask me. Do not fabricate
fixtures â€” a fabricated fixture is a fabricated test.

Write the tests against the fixture shapes, and they will pass once the real files land.

## Tests

`fee-tier.test.ts`:

- `"0.25"` â†’ `0.0025`, source `api`
- `null` + name `"SOL / USDC 0.25%"` â†’ `0.0025`, source `name`
- `null` + no fee in name + known dex â†’ the configured default, source `dex-default`
- all null, unknown dex, no override â†’ `null`
- `"0"` â†’ `0`, source `api` (a zero-fee pool is real; do not treat it as missing)
- name `"1.5%"` â†’ `0.015`

`mappers.test.ts`:

- `reserve_in_usd` stays a string
- candles sort ascending and deduplicate
- a malformed row throws and the message names its index
- `high < low` throws

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-7: Coingecko endpoints, mappers, fee-tier fallback chain`
