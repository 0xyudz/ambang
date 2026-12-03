# 01 — Phase 0: blocking gates

Do not write engine code until every gate has a verdict.

> **All five gates have already been run by hand on 2026-12-02. Read `docs/gates.md` first.**
>
> | Gate | Verdict |
> |---|---|
> | G1 | PASS |
> | G2 | FAIL |
> | G3 | FAIL |
> | G4 | PASS |
> | G5 | PASS |
>
> `scripts/gates.mjs` still gets written in session 1, because a reproducible script is part of
> the deliverable and because you must be able to re-run it after any API change. But the
> verdicts are known. **Do not "fix" a failing gate by weakening its criterion.** G2 and G3
> failed; that is the finding, and `docs/gates.md` already records the design changes they
> force.

## Setup

```bash
npx skills add coingecko/skills -g -y
opencode mcp add coingecko-docs --url https://docs.coingecko.com/mcp
opencode mcp list
```

If `opencode mcp list` shows `needs authentication`, open opencode, run `/mcps`, select the
server and sign in.

Copy `.env.example` to `.env` and fill `COINGECKO_API_KEY`. Never commit `.env`.

## The script

`scripts/gates.mjs` must be written in **session 1**. It is the only file in that session.

Requirements for the agent:

- Read `COINGECKO_API_KEY` from `process.env`, falling back to `process.loadEnvFile('.env')`.
  Node 24 is installed; no `dotenv` dependency.
- Base URL `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`.
- Throttle to at most 5 requests per second. Keep a counter and abort above 60 calls.
- On 429, back off exponentially and retry once. Never retry a 4xx other than 429.
- Print one line per request: method, path, status, elapsed ms.
- Print a PASS/FAIL table at the end, and also write `docs/gates.json` with the raw evidence
  so nothing depends on reading the console.
- Print the total call count.

Run it yourself:

```bash
npm run gates -- --run
```

The `--run` flag is required; without it the script is a dry run that prints the plan and
spends nothing. Do not run it through the agent. The key is in your `.env` and you need to
read the raw output to make the decision.

Budget: under 60 calls. Analyst plan allows 500,000 per month.

## G1 — Is OHLCV volume in USD? (highest priority)

```
GET /onchain/networks/solana/pools?page=1&sort=h24_volume_usd_desc
GET /onchain/networks/solana/pools/{pool}/ohlcv/day?limit=7&currency=usd
GET /onchain/networks/solana/pools/{pool}
```

Pick a reference pool where `reserve_in_usd` > $1,000,000 **and** the base token price is
far from $1 (below $0.10 or above $10). The second condition matters: if the base token
costs about $1, then token-denominated volume and USD volume have the same magnitude and
the gate cannot distinguish them.

Two traps:

- The newest daily candle is **partial**. Never compare it to `volume_usd.h24`.
- `volume_usd.h24` is a rolling 24 hours, not a calendar day.

So compare the **second newest** candle (yesterday, complete) against `volume_usd.h24`:

```
ratio = ohlcv_list[1][5] / attributes.volume_usd.h24
```

- PASS if `0.3 <= ratio <= 3.0`.
- Also print `1 / base_token_price_usd`, which is what the ratio would be if the volume
  column were denominated in base-token units. If the ratio is near 1 and that alternative
  is an order of magnitude away, the USD reading is proven.

Docs state `currency` defaults to `usd`, but verify live.

**If G1 fails, stop.** The fee engine, break-even and net-vs-HODL all depend on it. The
product narrative must change to an IL-only planner before any further work.

## G2 — Is `pool_fee_percentage` populated?

Fetch 10 Solana pools across at least 3 DEXes. Count non-null `pool_fee_percentage`.

- PASS if at least 50% are non-null.
- If it fails, the 3-step chain in `03-engine.md` section 4 must cover the rest, and every
  displayed fee figure must name which step produced it.

**Measured: FAIL — 0 of 12 non-null across 7 DEXes.** `pool_name` is a duplicate of `name`
and contains no `%`; the token resource, `/dexes` and `megafilter` expose no fee key. The
"parse from pool name" step is deleted from the chain because it can never fire.

## G3 — How deep is OHLCV history?

Page backwards with `before_timestamp`, set to the oldest timestamp in the previous response
minus 1. Docs state Analyst gets September 2021 to present, with a maximum 6-month range per
call.

- PASS if at least 730 days are available for at least 3 pools with TVL above $100k.

**Measured: FAIL — 0 pools reach 730 days.** Depth tracks `pool_created_at`, which is per-pool,
not a global cap: PancakeSwap USDT/USDC (created 2025-07-03) reaches 512 candles and Meteora
TRUMP/USDC (created 2025-01-18) reaches 625. Of 240 pools scanned, only 3 were created before
2025-06-01 and only 2 of those hold more than $100k TVL.

Note `pools` accepts only `sort=h24_volume_usd_desc` or `sort=h24_tx_count_desc`; anything else
is a 400. A volume sort buries old quiet pools, so scan with the tx-count sort.

## G4 — Do tokenized-stock pools exist on Solana with usable depth?

```
GET /rwas/issuers/list
GET /rwas/issuers/{id}
GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools
GET /onchain/pools/megafilter?networks=solana&quote_token_preset=rwa_stock
```

`/rwas/issuers/list` returns `[{ id, name }]` with no pagination. Take
`xstocks-ecosystem`, read its `tokens[].platforms.solana`, then batch those mints into
`tokens/multi` (50 addresses per call) and read the included `top_pools`.

- PASS if at least 3 pools have `reserve_in_usd` above $50k and at least 90 days of OHLCV.
- If it fails, drop the RWA lane entirely. It is a supporting feature, not the core.

**Measured: PASS — 20 pools qualify** (101 distinct pools, 24 above $50k TVL). You must batch
**all** 844 Solana mints in groups of 50; sampling only the first 50 produces a false FAIL.

Note: `megafilter` is Analyst and above, and its `quote_token_preset` currently only accepts
`rwa_stock`. Use it to cross-check, not as the only source.

## G5 — Does `trades/range` return usable trades?

```
GET /onchain/networks/solana/pools/{pool}/trades/range?from=YYYY-MM-DD&to=YYYY-MM-DD&per_page=300
```

Notes, all from the official doc page:

- Analyst plan and above only.
- `from` and `to` are **both required**. The window cannot exceed **30 days**. Both ends are
  inclusive, and neither may be later than the current server time.
- Paginate with `cursor`, passing `meta.next_cursor` back **unchanged**. It is `null` on the
  last page.
- `per_page` accepts 1 to 300, default 100.
- Each trade carries `volume_in_usd` (string) and `block_timestamp` (ISO8601).
- `is_anomalous` exists. Do not silently drop anomalous trades; count them separately.

- PASS if at least 100 trades in 30 days, each with a USD volume and a timestamp.

## Output

Write `docs/gates.md` as a table. One row per gate: verdict and evidence.
**Already done — see `docs/gates.md`.** The sample rows below are illustrative of the format,
not real data. Do not copy them.

Evidence means concrete values, not adjectives:

| Gate | Verdict | Evidence |
|---|---|---|
| G1 | PASS | pool `DJNt…rsZ` base price $0.0012; yesterday volume 3,574,521.89 vs h24 3,574,521.89, ratio 1.00; token-denominated would be 833x different |
| G2 | FAIL | 4 of 10 pools had non-null `pool_fee_percentage` (raydium 0/4, orca 3/3, meteora 1/3) |

Also record, for every gate: the exact request URL (with the key redacted), the HTTP status,
and the number of calls spent. `docs/gates.md` is evidence, not a summary.

## Decision matrix

| Failing gate | What is lost | Product status |
|---|---|---|
| G1 | fee, break-even, net vs HODL | degraded: becomes an IL-only planner |
| G2 | fee accuracy | acceptable: fee becomes a named input, not a measurement |
| G3 | multi-year regime analysis | acceptable: ~6-month window, stated plainly |
| G4 | tokenized-stock lane | unaffected |
| G5 | measured-vs-estimated fee comparison | unaffected |

Only G1 changes the product category. That is why it is tested first. It passed.
