# Session 1 — Phase 0 gates

Read: `docs/brief/00-mission.md` and `docs/brief/01-gates.md`.

Create exactly one file: `scripts/gates.mjs`.

Nothing else. No `core/`, no `adapters/`, no tests, no config. `package.json` already has
`"gates": "node scripts/gates.mjs"`.

## What it does

Runs five checks against the Coingecko Pro API and writes `docs/gates.json` with the raw
evidence. It is a diagnostic, not product code. It must be honest: if a call fails, record
the failure, do not retry into a fabricated pass.

## Environment

- `COINGECKO_API_KEY` from `process.env`.
- If absent, call `process.loadEnvFile('.env')` inside a `try` and re-read. Node 24 is
  installed. Do **not** add a `dotenv` dependency.
- If still absent, print exactly what is missing and exit with code 1.
- Base URL: `https://pro-api.coingecko.com/api/v3`
- Auth header: `x-cg-pro-api-key: <key>`
- Never print the key. When logging a URL, redact it.

## Request layer

- At most 5 requests per second. Simple sleep between calls is fine.
- Global counter. Abort with a clear message above 60 calls.
- On HTTP 429: wait 2s, retry once. On any other 4xx: do not retry, record the status and
  the response body.
- Log one line per request: `GET <path> -> <status> <elapsed>ms`.

## G1 — is OHLCV volume in USD

1. `GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc`
2. From the response, choose the first pool whose `attributes.reserve_in_usd` (a string) is
   above 1,000,000 **and** whose `attributes.base_token_price_usd` is below `0.10` or above
   `10`. Record the pool address and name.
3. `GET /onchain/networks/solana/pools/{pool}/ohlcv/day?limit=7&currency=usd`
4. `GET /onchain/networks/solana/pools/{pool}`

Compare the **second newest** candle to `volume_usd.h24`:

```
ratio = ohlcv_list[1][5] / Number(attributes.volume_usd.h24)
```

The newest candle is partial and `volume_usd.h24` is a rolling window, so index `[1]` is the
only defensible comparison.

Verdict:

- PASS if `0.3 <= ratio <= 3.0`.
- Also compute `1 / base_token_price_usd`. If the ratio is near 1 while that alternative is
  an order of magnitude away, the USD reading is proven. Print both numbers.

Record in `docs/gates.json`: pool address, pool name, base token price, both volume numbers,
the ratio, the token-denominated alternative, verdict.

## G2 — is `pool_fee_percentage` populated

1. `GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc&include=dex`
2. Take 10 pools spanning at least 3 distinct DEXes. If one page does not give you 3 DEXes,
   fetch `page=2`.
3. For each of the 10: `GET /onchain/networks/solana/pools/{pool}` and read
   `attributes.pool_fee_percentage`.

Verdict: PASS if at least 5 of 10 are non-null.

Record per pool: address, name, dex, the raw value, and whether it was null.

Known result: **FAIL**, 0 of 12 non-null across 7 DEXes. Also record `pool_name` next to
`name` and note that they are identical — that is what rules out name parsing as a fallback.

## G3 — history depth

For 3 pools with `reserve_in_usd` above 100,000, page backwards:

```
GET /onchain/networks/solana/pools/{pool}/ohlcv/day?limit=1000&currency=usd
then GET ...&limit=1000&currency=usd&before_timestamp=<oldest ts in previous response - 1>
```

Repeat until a response comes back empty or the counter would exceed the budget. Stop at 3
pages per pool to stay inside 60 calls total. Note that a page is never 1000 rows: `ohlcv/day`
caps near 6 months per call, so page until a page returns 0 rows.

Verdict: PASS if at least 3 pools yield at least 730 distinct daily candles.

Record per pool: total candles, oldest timestamp as ISO date, newest timestamp as ISO date,
number of pages fetched.

Known result: **FAIL**. Depth tracks `pool_created_at`; the best observed anywhere on Solana is
625 candles. The script must still report this honestly rather than widening the criterion.

## G4 — tokenized-stock pools on Solana

1. `GET /rwas/issuers/list`
2. `GET /rwas/issuers/xstocks-ecosystem` — if that id is absent, use the first issuer in the
   list whose `name` or `id` mentions stocks.
3. Collect `tokens[].platforms.solana` — **all** of them (xstocks has 844), comma-joined in
   groups of 50. Sampling only the first 50 produces a false FAIL: it misses 19 of the 20
   qualifying pools.
4. `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools`
5. For up to 3 of the resulting pools: `GET /onchain/networks/solana/pools/{pool}/ohlcv/day?limit=1000&currency=usd`

Verdict: PASS if at least 3 pools have `reserve_in_usd` above 50,000 and at least 90 daily
candles.

Record: issuer id used, number of Solana mints found, the pool rows with TVL and candle
counts.

## G5 — `trades/range`

Use the G1 pool.

```
GET /onchain/networks/solana/pools/{pool}/trades/range?from=<today-30d>&to=<today>&per_page=300
```

`from` and `to` are both required, the window cannot exceed 30 days, both ends are
inclusive, and neither may be later than server time. Use `YYYY-MM-DD` strings. Compute
`today` from `new Date()` at runtime — this is a script, not `core/`.

Paginate once with `cursor=<meta.next_cursor>` if it is non-null, to prove pagination works.

Verdict: PASS if the first page returns at least 100 trades, each having a `volume_in_usd`
and a `block_timestamp`.

Record: number of trades on page 1, whether `next_cursor` was non-null, count of
`is_anomalous: true`, and one sample trade's attributes.

## Output

1. A plain-text table: gate, verdict, one-line evidence.
2. `docs/gates.json`, written with `JSON.stringify(payload, null, 2)`, containing every raw
   number you compared. This file is committed — it is the evidence trail.
3. Total calls spent.

Exit code 0 if every gate passed, 1 otherwise. A failing gate is a valid outcome, not an
error to hide.

## Constraints

- Under 400 lines, because `eslint.config.js` caps `scripts/**/*.mjs` at 400.
- `no-console` is off for `scripts/`, so `console.log` is allowed.
- If the script grows past 400 lines, split the request layer into `scripts/lib/http.mjs`
  rather than compressing logic.

## Do not

- Do not add `axios`, `dotenv`, or any dependency.
- Do not write `docs/gates.md`. I will write the verdict table myself after reading the
  output, because the decision is mine, not yours.
- Do not retry a 401. If you get a 401, the key is wrong or absent; report it and stop.

## Finish

```powershell
npm run lint; npm run check:guards
```

`check:guards` must print `All 13 guards held, 5 controls clean.` This session creates no
TypeScript, so `typecheck` still fails with `TS18003` — that is expected and will resolve in
session 2.

Paste the full output. Do not run `npm run gates -- --run` — I run it myself because the key
is in my `.env`.

Suggested commit: `session-1: phase 0 gate script`
