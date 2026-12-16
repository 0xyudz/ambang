# Ambang

**LP range planner and verification tool for Solana liquidity pools.**

Ambang is for someone who has already chosen a pool and now has to decide how wide a range to hold, how long to hold it, and what the position would have earned after fees, divergence loss and swap costs — with a number they can re-derive themselves rather than a figure they have to trust.

**Live deployment:** <https://ambang-gilt.vercel.app/>

Built for the Superteam × CoinGecko **Long Tail** hackathon, track `long-tail-trading-and-financial-markets-with-coingecko-data`.

[![Live App](https://img.shields.io/badge/Live%20App-ambang--gilt.vercel.app-22c55e?style=flat-square)](https://ambang-gilt.vercel.app)
[![Methodology](https://img.shields.io/badge/Methodology-Open%20in%20app-163300?style=flat-square)](https://ambang-gilt.vercel.app/#/methodology)
[![Chain](https://img.shields.io/badge/Chain-Solana-9945FF?style=flat-square&logo=solana&logoColor=white)](https://solana.com)
[![Data](https://img.shields.io/badge/Data-CoinGecko%20Onchain-8DC63F?style=flat-square)](https://www.coingecko.com/en/api/onchain)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node](https://img.shields.io/badge/Node-22.18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
![Track](https://img.shields.io/badge/Track-Long%20Tail-22c55e?style=flat-square)

---

## Demo Showcase

> **These four captures are the only screenshots this README references.** They were taken from the live deployment on 2026-12-16 with `scripts/capture-screenshots.mjs`, in the current light UI. The previous UI's captures were deleted rather than left beside the new ones.

### 1. Discover — the live Solana ranking

The ranking table is fed by the serverless CoinGecko bridge; the committed catalogue sits below it. Search accepts an address, a token, a pair or a venue. No row is hard-coded.

![Discover](docs/screenshots/01-discover.png)

### 2. Planner — a live estimate with no receipt

`#/size?pool=HxA6SK…syLM` opens cbBTC/USDC on Orca, a pool outside the committed catalogue. The card renders `LIVE ESTIMATE — NO RECEIPT`: the same engine and the same assumption lines, but no snapshot to hash, so no receipt is possible.

![Live estimate](docs/screenshots/03-planner-live-estimate.png)

### 3. Intelligence — what the pool is made of

`#/intelligence?pool=Czfq3x…44zE` shows the three status cards (data availability, research capability, simulation authorization), the KPI row, and the Basic / Advanced toggle. Every sub-screen takes the same `?pool=` locator and, when handed one, the whole position.

![Intelligence](docs/screenshots/04-intelligence.png)

### 4. Research — the Pool Risk Passport

`#/research-passport/{pool}` prints identity, recorded evidence, mechanism classification, coverage, risk observations and known limitations. A live-only pool receives a **limited** passport, never a complete one.

![Pool Risk Passport](docs/screenshots/10-research-passport.png)

---

## 1. System Status

| Subsystem / Metric | Target / Identifier | Status | Verified Reference |
| :--- | :--- | :--- | :--- |
| **Live deployment** | `https://ambang-gilt.vercel.app/` | **Online** | Verified 2026-12-16 |
| **Market bridge** | 8 routes under `/api/market/*` | **8 / 8 answer `200`** | Live probe, 2026-12-16 |
| **Committed catalogue** | `data/index.json` | **6 pools / 9 snapshots** | Checked against the files |
| **Domain engine** | `core/` | **Pure, deterministic** | No I/O, no clock, no randomness |
| **Offline verifier** | `tests/fixtures/receipt-sample.json` | **`MATCH`** | `npm run verify -- …` |
| **TypeScript typecheck** | `tsc --noEmit` | **0 errors** | `npm run typecheck` |
| **Lint** | `eslint .` | **0 errors** | `npm run lint` |
| **Architecture** | layer purity / file size / sim boundary / API delegation | **Passed** | 461 files / 859 files / 492 browser files / 10 entrypoints |
| **Guards** | 13 fences + 5 controls | **13 held, 5 controls clean** | `npm run check:guards` |
| **Pin set** | `data/receipts/legacy-pins.json` | **1 pin, append-only** | `npm run check:pins` |
| **Web build** | `vite build` | **Passed** | `index-*.js` 1,080.73 kB (gzip 317.41 kB), 14.50 s |
| **Engine build** | `dist/engine.mjs` | **37 modules** | `npm run build:engine` |

**What still works offline.** The committed snapshots, the engine and the verifier are all in this repository, so the arithmetic and the receipt check in §8 run with no deployment and no API key.

---

## 2. The Core Thesis: the Period Is the Hidden Variable

Ambang is **not a screener**. The Long Tail `trading-screener` recipe picks tokens and outputs Buy / Watch / Avoid. Ambang takes a pool you have already chosen and answers a different question:

> **How wide should the LP range be, what will it earn after fees and slippage, and what happens if you are wrong?**

The product is built around a second question that a single backtest cannot answer:

> **How much of this result is the period you picked?**

A width that earned 12% over the last 30 days may have earned it *because of those 30 days*. So Ambang re-runs the same position from **every starting point the snapshot holds**, at five period lengths, and reports the share of starts that ended ahead after fees, slippage and rebalance costs. A width that survives every period is a width whose result is not an artefact of when you looked.

Everything else on a result card — the verdict, the figures, the receipt — is evidence for that reading rather than a second claim. The product does not predict prices, does not tell you which token to buy and does not score tokens.

That distinction is enforced rather than promised. The verdict, the score and every log line have the **position** as their subject, never the token: the score components in `core/engine/score/components.ts` take simulation output and nothing else, so a function that cannot see token data cannot score a token. There is no Buy, no Watch and no Avoid anywhere in the product.

---

## 3. System Architecture & Boundaries

```txt
┌──────────────────────────────────────────────────────────────────────────────┐
│ CLIENT — React 19 · TypeScript 5.7 · Vite 6 · hand-built SVG charts          │
│                                                                              │
│   #/discover   #/size   #/result   #/intelligence   #/research               │
│   #/methodology   #/judge-lab                                                │
│                                                                              │
│   No wallet connection. No Coingecko key. No import of adapters/coingecko/.  │
└──────────────────────────────────┬───────────────────────────────────────────┘
                                   │ same-origin JSON; the key never travels here
                                   v
┌──────────────────────────────────────────────────────────────────────────────┐
│ VERCEL NODE FUNCTIONS — api/ · 10 entrypoints · environment read here only   │
│                                                                              │
│   /api/market/*  (8 routes)              /api/simulation/*  (2 routes)       │
│   discovery · feeds · search · pool      authorize · run                     │
│   history · liquidity · stocks · token-series                                │
│          │                                      │                            │
│          v                                      v                            │
│   application/market-api/                application/simulation-api/         │
│   budget · cache · error mapping         R49 registry · R50 genesis · policy │
└──────────┬────────────────────────────────────────────┬──────────────────────┘
           │ x-cg-pro-api-key header                    │ JSON-RPC
           v                                            v
┌──────────────────────────────────┐   ┌───────────────────────────────────────┐
│ CoinGecko Pro Onchain API        │   │ Solana RPC                            │
│ pools · OHLCV · trades · tokens  │   │ genesis hash · memo write / read      │
│ RWAs · issuers · simple/price    │   │ registry evidence capture             │
└──────────────────────────────────┘   └───────────────────────────────────────┘

Dependency direction, enforced by `npm run check:arch`:

    app/ + api/ + scripts/  →  application/  →  adapters/
                                   │
                                   v
                                 core/          (nothing in core/ imports upward)
```

Dependencies point one way only. `npm run check:arch` fails the build if they do not. `npm run check:guards` enforces thirteen more fences: `core/` may not import node built-ins, read a clock, use `Math.random`, call `fetch`, or reach upward into `adapters/`, `application/` or `app/`; `app/` may not import the CoinGecko adapter or node APIs.

### Component Directory Structure

```txt
ambang/
├── core/                         Pure domain: types, clamps, hashing, format, engine
│   ├── engine/                   simulate, impermanent loss, fees, costs, break-even
│   ├── engine/score/             Position health: four components, weights, bands
│   ├── engine/stability/         Exhaustive window grid: every start, five periods
│   ├── registry/                 51 rules (R01–R51) and the refusal vocabulary
│   └── memo/                     Memo format and parser shared by writer and verifier
├── adapters/                     The outside world
│   ├── coingecko/                Client, rate limiter, one module per endpoint, mappers
│   └── solana/                   Memo instruction, size limit, round-trip check, RPC
├── application/                  Use cases
│   ├── market-api/               Bridge: budget, cache, in-flight, error mapping
│   ├── simulation-api/           Authorization, R49 registry, R50 genesis, runs
│   └── …                         Live estimate, receipts, verification
├── api/                          10 Vercel Node functions; environment only
├── app/src/                      React UI; routes.ts is the authoritative route map
├── config/                       JSON config + validators (pools, stock pools, clamps)
├── scripts/                      Gates, snapshot, tape, basis, exit, stamp, verify, checks
├── data/                         9 snapshots + tapes, exit/basis scans, evidence, registry
├── docs/screenshots/             The four captures referenced by this README
├── tests/fixtures/               receipt-sample.json — what npm run verify reads
├── bin/ambang.mjs                CLI entry after npm link
├── vercel.json                   Static build + 60 s maxDuration for /api/market/stocks
└── .env.example                  The full server-only authorization contract
```

The layer sizes are enforced rather than described: `check:arch` measures every file and fails one over 150 lines (400 for scripts), and it rejects an import that points the wrong way.

| Limit | Value |
| :--- | :--- |
| File length | 150 lines (400 for scripts) |
| Function length | 40 lines |
| Parameters | 4 |
| Statements | 15 |
| Cyclomatic complexity | 8 |
| Nesting depth | 3 |

---

## 4. How CoinGecko API is used

CoinGecko is the only external market-data source. It supplies pool discovery, candles, trades, token metadata, RWA issuers and wrapper prices. **The browser never talks to it.** Every read happens in `scripts/`, `adapters/coingecko/` or the serverless bridge under `application/market-api/`.

### 4.1 The key travels in a header, never a query string

Authentication is the `x-cg-pro-api-key` header. Coingecko documents both the header and query-string forms and warns that query-string keys leak into logs, proxy caches and browser history, so `adapters/coingecko/client.ts` uses the header and `buildUrl` additionally strips `x_cg_pro_api_key` if a caller passes it — a defensive measure against the one mistake that would silently expose it.

The environment arrives as an argument at the function boundary (`api/market/*.ts` passes `process.env` to `handle`), and `application/market-api/config.ts` takes the key from that value and hands it to `createClient`. The config module never reads `process.env` itself: the key must exist in exactly one place — the argument to `createClient` — so there is no second path by which it could be copied somewhere else. An absent key is a *result*, not a throw: a deployment without the variable answers with a sentence a reader can act on rather than an unhandled crash.

There are two independent reasons every call is server-side:

1. `pro-api.coingecko.com` sends **no CORS headers**, so a browser fetch fails outright.
2. The key must not ship to a client. `check:guards` fails the build if `app/` imports anything from `adapters/coingecko/`, and that fence is structural rather than a convention.

Never prefix `COINGECKO_API_KEY` with `VITE_`: a `VITE_` variable is inlined into the browser bundle.

### 4.2 The request path, layer by layer

1. `api/market/*.ts` reads the environment and delegates. `check:arch` refuses any value import from `api/` that does not resolve into `application/`.
2. `application/market-api/` owns the bridge: the call budget, the cache, in-flight de-duplication and the mapping from upstream failures to reader-facing sentences.
3. `adapters/coingecko/client.ts` builds the URL, takes a rate-limiter slot, applies a 20 s deadline and the retry policy.
4. `adapters/coingecko/endpoints/*.ts` is one module per resource — `pools`, `ohlcv`, `trades`, `token-pools`, `rwa`, `search`, and so on — so a route cannot spell an endpoint.
5. Mappers convert the API's numeric strings at the boundary and keep a missing value `null` rather than `0`.

A market response carries the key only as an auth header. It is never logged, never placed in a response and never named in an error.

### 4.3 Rate limits, retries and the call budget

The limiter is a **sliding window**, not a token bucket. The first version of `adapters/coingecko/rate-limit.ts` was a token bucket that started full; it allowed 5 calls immediately and then refilled one every 200 ms, which is 9 calls inside the first second at 5 rps. A token bucket bounds the long-run average, not any particular one-second window. The contract here is stronger: *never* more than `requestsPerSecond` grants in any one-second window. `now` and `sleep` are injected so the tests can drive a fake clock.

Two separate limits protect two different failures:

- `requestsPerSecond` protects the **per-minute** limit. Coingecko counts every request against it, including 4xx and 5xx, so a retry storm is paid for whether or not it succeeds.
- `maxCalls` protects the **monthly quota**. Only a successful `200` deducts a credit, but a runaway loop of successful requests is how credits disappear unnoticed.

Production bridge: **2 upstream reads per second**, a **20 s** per-request deadline, and `MAX_CALLS_PER_INSTANCE = 2_000` reads per warm instance. Recording scripts use `config.json`'s `quota`: **400 calls per run** and **5 requests per second**.

The 2,000 default is sized from a measurement: **one live pool read costs up to 14 upstream calls** — one detail, up to three OHLCV pages and up to ten trade pages (`fetch-market-pool.ts`). The previous default of 200 ran out after roughly fourteen distinct pool views, and because the counter never resets while the instance is warm, ordinary browsing reached a permanent `503` whose message said "try again shortly" and was untrue.

Retry policy, and the reason for each branch:

| Outcome | Action | Why |
| :--- | :--- | :--- |
| `429` | Wait, retry once | Rate limiting is transient by definition |
| `5xx` | Wait, retry once | A server fault may clear; a second one will not |
| Other `4xx` | No retry | A `401` will not fix itself, and every request counts even when it fails |
| Network drop | Wait, retry once | The transient case the retry exists for |
| Timeout | Wait, retry once | The same reasoning as a dropped connection |

`AMBANG_MARKET_CALL_BUDGET` overrides the instance budget. A present-but-invalid value (for example `2000c`, `-1` or `0`) is refused by name rather than silently falling back to the default. The budget bounds **one warm instance, not the month**: many instances each spend their own budget, and a shared counter would need a store this deployment does not have. When the budget is spent, every `/api/market/*` route answers `503` until the instance restarts.

### 4.4 Caching and error mapping

Pool detail records are cached in memory and relabelled `cached-live` with freshness re-measured. **Search is never cached**: a page-bounded search result replayed to a later caller would assert a completeness verdict about a moment that has passed.

Upstream failures are mapped to a few sentences chosen by status. The upstream body is not echoed, because it can carry request ids and internal wording that do not help a reader.

### 4.5 The endpoints

| Endpoint | What it supplies | Where it is used |
| :--- | :--- | :--- |
| `/onchain/networks` | Network identifiers | Configuration and validation |
| `/onchain/networks/{network}/pools` | Paged pool listing, sorted by volume or tx count | Discover ranking |
| `/onchain/networks/{network}/pools/{address}` | Pool name, DEX, reserve, creation date, fee field | Pool detail, live estimate |
| `/onchain/networks/{network}/pools/multi/{addresses}` | Batched pool lookup | Cross-venue and batch reads |
| `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` | Price and USD volume candles | Snapshots, historical analysis, live estimate |
| `/onchain/networks/{network}/pools/{pool}/trades/range` | Measured trades with `volume_in_usd` | Fee audit, volume by price |
| `/onchain/networks/{network}/pools/{pool}/liquidity_events` | Liquidity events | Depth series |
| `/onchain/networks/{network}/new_pools`, `trending_pools` | Newest and trending feeds | Discover |
| `/onchain/networks/{network}/dexes` | Venue identifiers | Discover filters |
| `/onchain/networks/{network}/tokens/{address}` and `…/tokens/multi/…` | Token data and batch lookup | Pool identity, search |
| `/onchain/networks/{network}/tokens/{address}/pools` | Every pool pairing one token | Exit-dependency scan |
| `/onchain/networks/{network}/tokens/{address}/ohlcv/{timeframe}` | Token series, separate from pool series | Cross-venue, token history |
| `/onchain/networks/{network}/tokens/{address}/info` | Token metadata | Pool Risk Passport |
| `/onchain/networks/{network}/tokens/{address}/trades/range` | Token-level trade tape | Token activity |
| `/onchain/search/pools` | Search by address, token, pair or venue | Discover search |
| `/onchain/pools/megafilter` | Filtered pool listing | Discover filters |
| `/rwas/issuers/list`, `/rwas/issuers/{id}` | Tokenized-stock issuers and their Solana mints | Tokenized-stock catalogue |
| `/rwas/{id}`, `/search` | RWA resolution from a coin id | Wrapper basis |
| `/simple/price` | Wrapper prices read at the same instant | Wrapper basis |

Endpoint behaviour was verified against the official documentation and live responses. Three measured findings changed the design: `ohlcv` **ignores `start_timestamp`** (pagination must use `before_timestamp`), `ohlcv/day` returns at most **about six months per call**, and `reserve_in_usd`, `volume_in_usd` and `base_token_price_usd` are all **strings**.

### 4.6 What the API decided for the product

Five questions were settled against live API responses before the model was written. Two answers narrowed the product's scope, and the methodology page states both limits rather than hiding them.

| Question | Verdict | Evidence |
| :--- | :--- | :--- |
| Is OHLCV volume denominated in USD? | **PASS** | ratio `candle[1] / volume_usd.h24` = **1.0340**; the token-denominated alternative is **74×** off |
| Is `pool_fee_percentage` populated? | **FAIL** | **0 of 12** pools non-null, across 7 DEXes |
| Is OHLCV depth ≥ 730 days? | **FAIL** | best depth **625** candles; only **2** old pools hold >$100k TVL |
| Are tokenized-stock pools usable? | **PASS** | **20** pools with TVL >$50k and ≥90 candles (101 pools total) |
| Is `trades/range` usable? | **PASS** | **300 / 300** trades with `volume_in_usd`, 0 anomalous, `next_cursor` present |

Only the first could have changed the product category, and it passed. The second and third narrow the product's scope, so the fee panel falls back to a labelled venue-typical tier and the window is bounded by the series the API actually holds.

### 4.7 The tokenized-stock lane

Three tokenized equities are recorded beside the three Solana pairs, resolved through `/rwas/issuers/list` and `/rwas/issuers/{id}`: **Micron (MU)**, **SK Hynix (SKHY)** and **SpaceX (SPCX)**, all Backpack Securities wrappers on Solana.

| Pool | DEX | Daily candles |
| :--- | :--- | ---: |
| MU / USDC | meteora | 163 |
| SPCX / USDC | raydium-clmm | 175 |
| SKHY / USDC | meteora | 146 |

None has a `pool_fee_percentage`, so all three use the venue-typical tier and say so. The lane is the **same product on the same model** — there is no second analysis engine.

Wrapper prices are read through `/simple/price` at the same instant so the dispersion is between comparable readings. The panel is a **lower bound** because a paged catalogue and a `$100,000` volume floor can only hide a cheaper wrapper. It is dispersion between wrappers, not a premium over the share price — Coingecko states that RWA values reflect the aggregated onchain tokenized market rather than the underlying spot market — and it is not an arbitrage: the wrappers are separate instruments under different issuers.

Two refusals live in the panel guide (`app/src/pages/intelligence/guide-recorded.ts`). The open-gap distribution is not measurable: `open` equals the previous candle's `close` exactly in every contiguous hourly pair measured across the stock pools, so there is no gap to measure. The premium against the underlying is not computable either: the only tokenized series the API serves describes the aggregated tokenized market, so using it as "the share price" would read a dispersion between wrappers as a premium over a stock. Each panel's `doesNotProve` sentence says so on screen rather than leaving the number's absence unexplained.

Attribution is rendered in the footer of every screen, as the API terms require.

---

## 5. How Solana is used

Solana is used for **identity, evidence, publication and a runtime trust check**. It is not used to custody, route or sign anything for a user.

| Where | What |
| :--- | :--- |
| **Pool identity** | Every snapshot is keyed by the pool's Solana address, so a result names a specific on-chain account rather than a token pair |
| **Evidence** | `data/evidence/` holds 10 committed on-chain artifacts; the registry binds digests, layouts, mechanisms and program deployments |
| **Memo write** | `scripts/stamp.mjs` writes one memo transaction per receipt: `ambang:v1:<resultId>:<resultHash>` |
| **Memo read** | `npm run verify -- <receipt> --signature <sig>` reads that memo back over plain JSON-RPC and checks it against the receipt |
| **Runtime check** | R50 asks the configured RPC for its genesis hash and refuses the run unless it names the declared cluster |

### 5.1 Pool identity is an address, not a ticker

The snapshot key is the pool address, so a result names a specific on-chain account rather than a token pair. Two pools with the same pair are two subjects, and two tokens with the same ticker are not the same asset. Cross-Venue verifies both mints by base58 address before comparing anything.

The stable-exit scan matches token mints against two configured stablecoin mints: **USDC** `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` and **USDT** `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`. A symbol match would silently attribute another asset's depth to this one, so a symbol is never the key.

Addresses are truncated in the UI for width only; the full address is in the data, the passport and every venue link.

### 5.2 Evidence is committed; the trust anchor is not

`data/evidence/` holds ten JSON artifacts captured over Solana JSON-RPC: six pool accounts (Orca SOL/USDC, Raydium SOL/USDC, PancakeSwap USDT/USDC, Meteora MU/USDC, Meteora SKHY/USDC, Raydium SPCX/USDC) and four program deployments (Orca Whirlpool, Raydium CLMM, PancakeSwap V3, Meteora DLMM). `data/registry/registry.json` binds each artifact to its digest, account layout, mechanism and program deployment.

`npm run capture:evidence` reads the accounts; `npm run verify:evidence` re-hashes the bytes and checks the registry. Authorization rules then read that registry: **R35** checks the digest, **R36** ages the evidence, **R46** checks the recorded commitment level, **R47** checks the RPC host, and **R49** checks the signed manifest.

The signing key is deliberately **not** in the repository. A public key committed beside the registry could be rewritten by whoever rewrote the registry, so the signature would verify and prove nothing. `AMBANG_TRUSTED_REGISTRY_KEYS`, `AMBANG_REGISTRY_MANIFEST_PATH` and `AMBANG_REGISTRY_REVOCATIONS_PATH` come from outside the tree, and with none of them set R49 refuses every run by name — the correct fail-closed state, and the state this repository ships in.

Generation-2 artifacts carry no `sourceIdentity`; R47 refuses them as `provider-not-recorded` rather than treating an unrecorded host as approved.

### 5.3 A result memo is the on-chain receipt

The memo is one **SPL Memo instruction**: `ambang:v1:<resultId>:<resultHash>`, where `resultHash` is `sha256:<64 lowercase hex>`. The format and parser live in `core/memo/memo-text.ts` so the offline verifier can read a memo without importing an adapter; `adapters/solana/memo.ts` owns only what needs the Solana SDK — the **566-byte** instruction limit, the round-trip check and the send.

The round-trip check is not decoration. It catches an empty `resultId`, an untagged or truncated hash, and a prefix that makes the format ambiguous, before a transaction is sent. A memo that cannot be parsed is a permanent on-chain dead end.

One instruction, **no custom program deployment**, readable by any explorer. The memo carries only the result id and the result hash; the snapshot and the parameters are committed in the repository and referenced by the hash. A memo that carried them would be larger without being more checkable.

The signer is `MEMO_SIGNER_SECRET_KEY`, a dedicated throwaway keypair with no user funds, used by `npm run stamp` — a script the owner runs deliberately, never the web app. `scripts/stamp.mjs` refuses to invent a keypair, refuses an empty wallet, and checks `minBalanceSol` (0.01) before sending. A confirmation timeout is reported as signature + `slot: null`, not as failure: the transaction may still land, and claiming it failed would be a lie about an unknown state.

Reading it back is opt-in because it needs a network:

```bash
npm run verify -- tests/fixtures/receipt-sample.json --signature <tx-signature>
```

The chain check prints the memo, the slot and the block time, and `CHAIN MATCH` or `CHAIN MISMATCH` with one sentence per disagreement. It checks three things: the `resultId`, the `resultHash`, and that the memo did **not** land *before* the receipt claims to have been created. That last check is what makes the stamp evidence rather than a lookup — a signature copied from an unrelated transaction would name the right hash while proving nothing about this receipt.

Exit codes: `0` match, `1` mismatch, `2` malformed input, `3` cannot decide. Code `3` is the RPC being unreachable or never having seen the signature: an outage is not a finding, and a script that treated the two alike would either retry a typo forever or give up on a transient failure.

### 5.4 R50: the running process must prove its cluster

`AMBANG_CLUSTER` is one of `mainnet-beta`, `devnet` or `testnet`, and it has **no default**. At run time the server asks the configured RPC endpoint for its genesis hash and refuses the run unless the answer names that cluster. The endpoint comes from the deployment's own environment, never from the request: if a client could name it, the check would measure whatever the client chose and the property would evaporate.

This is not a check on stored bytes. Every stored capture records the genesis hash it saw, but that says nothing about the endpoint the *running process* will talk to. R50 measures the live endpoint.

A bad configuration is a reader that answers `ok: false`, not a throw, and an unset cluster refuses every run with a `503` naming the variable **before the request body is parsed**. A caller cannot supply `cluster`, `minCommitmentLevel` or `approvedProviders`: the request parser refuses a body carrying those names, because a body that tries is probing for a bypass and the attempt should be visible in the log.

### 5.5 What Ambang does not do on Solana

- **No wallet connection** in the app.
- **No transaction is built for a DEX.**
- **No key is held by the product.**
- **Nothing is signed on a user's behalf.** The memo signer is an operator-run script, not the web app.
- The handoff to a venue carries the pool address and the two bounds; it does not route, sign or move a token. The bounds have to be typed in, because the venues' URL parameters did not accept them (see §6.7).

---

## 6. What the Engine Computes

### 6.1 The computation, in order

| Step | What it does |
| :--- | :--- |
| **Snapshot** | Reads CoinGecko OHLCV for one pool, one date, and records it as a file with a canonical hash |
| **Range** | Centres the range on the **entry price** — the first close of the window — not on today's price |
| **Impermanent loss** | Constant-product closed form, or the concentrated-liquidity value function for CLMM pools |
| **Fees** | Daily fee revenue from volume, the fee tier, and the position's share of the pool |
| **Costs** | Entry and exit swap cost, plus rebalance cost for every exit from range |
| **Net** | Fees minus IL minus costs, against holding the same value |
| **Health** | Four components — time in range, fee covers cost, drawdown, cost ratio — weighted into one score |
| **Trading hours** | When a pool's volume actually happens, by UTC hour, from the hourly series |

The published formulas are on the methodology page (`#/methodology`) in the order the computation runs.

### 6.2 The position health score

Four components are combined into one score out of 100. The bands are `safe` at **≥ 70**, `borderline` at **≥ 40**, `out` below 40, and `incomplete` whenever a component is missing — `incomplete` outranks the numeric bands, because a partial total is not a verdict.

| Component | Weight | What it measures |
| :--- | ---: | :--- |
| Time in range | 35 | Share of the window the price spent inside the band |
| Fee covers cost | 30 | Whether fee revenue covered divergence loss and costs |
| Drawdown | 20 | The worst mark-to-market decline over the window |
| Cost ratio | 15 | Costs as a share of fees; zero at the configured ratio |

Every input comes from `Summary`, which is simulation output. There is no token price, market cap, holder count or trade volume anywhere in the signature, and that is structural rather than a promise: a function that cannot see token data cannot score the token. The label next to the result is *"Computed by Ambang from simulation output. Not a Coingecko field."*

A missing input does not score zero. `isMissing` is part of the contract, so `computePositionHealth` marks the whole total incomplete rather than letting a missing value drag it down as if the position had failed.

### 6.3 51 rules and a refusal vocabulary

`core/registry/rules.ts` holds **51 rules, R01–R51**. A run passes through them before the engine starts, and a refusal names the rule and the missing policy — never that the pool is bad. R35 checks the evidence digest, R36 the freshness window, R46 the commitment level, R47 the RPC host, R49 the registry trust anchor, R50 the cluster genesis hash. The policy values are server environment variables, and a caller cannot supply them.

Unset means the corresponding rule refuses every run by name. That is why the repository's own state is fail-closed: every authorization variable ships unset in `.env.example`.

### 6.4 The stability profile

`#/stability` answers the one question the rest of the card cannot: **how much of this result is the period you picked?**

| Property | Value | Why |
| :--- | :--- | :--- |
| Axis | `7, 14, 30, 60, 120` days | The period lengths the snapshot is asked about |
| Selector | `±1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 99` % | The widths the config declares |
| Point value | Share of starting points with `netUsd > 0` **after costs** | Never a median: the tail is the finding |
| Starting points | **Every one the snapshot supports** | Sampling was rejected — see below |
| Headline | Narrowest width whose **worst** period clears 80% | An average lets a strong 7-day point carry a failing 120-day one |

**The width axis was demoted because it is monotone, and that is a measurement, not a taste.** On all five fee-tier pools the width axis is monotone — 0% at ±1% rising without a single reversal to 89–100% at ±50% (`PeriodProfileChart.tsx`). Eleven columns of one gradient can only say "wider", and the model cannot support "wider" as advice: the fee term has no width sensitivity beyond `fractionInRange`, so a wider range is never charged for the capital it locks up.

The period axis is the opposite. It dips. That is structure with a direction that is not "more is better", and it is the thing a reader can be wrong about, because they will live through **one** period. So the grid is still computed in full — the selector's numbers come from it — and the picture shows the axis that can change a reader's answer.

**Exhaustive, not sampled.** An earlier build sampled starting points with an even stride. The published width moved with the sampling budget: at 20 windows Raydium's answer was ±30%, at 40 it was ±20%, at 60 and above ±15%, and SKHY moved from ±20% to ±15% between budgets 20 and 40. A number that changes when the sampler changes is a property of the sampler, not of the pool, so the grid reads every window. It is affordable: the full six-pool grid is **1,879 ms**, and the worst single pool is **1,118 ms for 26,620 simulations** (`core/engine/stability/window-starts.ts`).

Four further rules, each a property of the data the screen receives:

- **A refused window is counted separately.** `failures` is its own field and is never folded into `windows`, so a share cannot be inflated by dropping what the engine refused.
- **An unmeasured period is a gap, not a zero.** It is a hollow dashed ring on the plot floor with an em dash, the line splits around it, and the readout names the reason. It is never `0`, because "not measured" and "never worked" are opposite readings.
- **The vertical axis is fixed at 0–100%.** Fitting it to the data would make a 96%→98% profile fill the chart and look as dramatic as one that fell 80 points.
- **The width is only published once every configured width has a row.** A width that never got measured must not be reported as the narrowest that held.
- **"Break-even width" was measured and rejected.** The width at which net crosses zero swings from ±1.0% to ±15.5% depending on the window, so it is not a property of the pool.

The grid computes in the browser, one width per `setTimeout(0)`, and shows how many widths are done. A spinner would hide that the work is real; the progress line names it.

### 6.5 Live estimate vs committed run

The same engine answers two questions, and the product keeps them visibly apart:

| | **Live estimate** | **Committed run** |
| :--- | :--- | :--- |
| Entry | `#/size?pool={live}` on a pool outside the catalogue | `#/size?pool={committed}` → `#/result` |
| Source | A live CoinGecko reading, in hourly candles; the window is the lookback default bounded by the series the response actually holds | A committed snapshot with a canonical hash |
| Output | Figures, range verdict, assumption lines | Figures, range verdict, assumption lines, receipt |
| Receipt | **None** — the card is labelled `LIVE ESTIMATE — NO RECEIPT` | JSON receipt with `resultHash` |
| Recomputable later | No: the live response changes | Yes, offline, from the snapshot |
| Mechanism model | `unknown` → constant-product, and the card says the loss may be understated | The snapshot's recorded mechanism, or a refusal if unrecorded |
| Authorization | Not applicable; no registry entry exists | Server authorization before a run |

A live estimate with no reserve in the record is a refusal, not a card with a gap: the engine needs a reserve to charge slippage, so the outcome is a sentence rather than three figures.

### 6.6 Seven panels that qualify the figures

Seven panels on the result card qualify the figures above them. Each one has the fee, the window, the score or the pool as its subject — never the range — so the one-question contract holds.

| Panel | The question it asks |
| :--- | :--- |
| Resolution gap | Does the answer change at hourly resolution? |
| Venue comparison | What does the *same* position do on the other pools for this pair? |
| Exit dependency | If I wanted out, how much of the exit runs through this one pool? |
| Wrapper basis | Is this pool quoting the asset, or one wrapper of it? |
| Score audit | What is the score made of, and which parts are the same number twice? |
| Trading hours | When does this pool trade, and does the daily model's even-spread assumption hold? |
| Fee audit | Was the fee estimate right, against a recorded trade tape? |

The **exit panel** is the one risk a price series cannot contain. Every other figure on the card is computed from this pool's own candles, so a pool holding most of a token's stable exit looks exactly like one holding almost none. It is arithmetic on recorded reserves: this pool's `reserve_in_usd` over the reserves of every pool pairing the same token against a configured stablecoin mint.

Three rules make it checkable rather than merely suggestive. Routes are classified by **base58 mint address, never by symbol** — two tokens can share a ticker, and a symbol match would silently attribute another asset's depth to this one. The share is always an **upper bound**: the token-to-pools endpoint pages 20 rows with no last-page signal, so every scan committed here is `truncated: true`, the flag travels with the data, and every sentence says "At most". And there is **no price impact, no stress scenario and no depth model**, because the pool resource returns one current reserve and no tick-level liquidity — any impact figure would be a model output wearing a measurement's clothes.

The **wrapper basis** panel is described in §4.7. The **trading-hours** panel's most concentrated pool is a stablecoin pair — PancakeSwap USDT/USDC, **77.4%** of volume in its top four hours — more than any equity, so concentration is a property of the pool and not of the asset class. The panel says so before a reader can draw the wrong inference.

### 6.7 The handoff, and the half of it that does not exist

The last thing on the card is not a panel about the figures — it is the way out. It links to the pool's own page on its venue, and every URL in it was loaded in a real browser and checked twice: once that a real pool renders its own name and TVL, and once that a malformed address does not.

The product brief also asked for the **range** to be pre-filled in the handoff. It cannot be. The parameter names tried on Raydium (`minPrice`, `maxPrice`, `lower`, `upper`, `min`, `max`, `priceLower`, `priceUpper`) all left the range inputs at the page's own default. Orca's `?lower=&upper=` was worse than inert — it left the inputs empty — and Meteora ignored them. So the link carries the pool address only, the two bounds are printed beside it in the card's own formatting so the handoff is a copy rather than a re-derivation, and the panel's disclosure says they have to be typed in. Nothing here routes, signs or moves a token.

### 6.8 What it refuses to do

- **No price prediction.** Every figure is historical. There is no forecast anywhere.
- **No APR comparison.** A snapshot records candles, a reserve and a volume — not an APR. The block is omitted entirely rather than estimated from a trailing window.
- **No invented fee.** The fee comes from a recorded tier, else a *typical tier for the venue* (explicitly labelled as such, never "the DEX default"), else your input. A venue with no configured tier is skipped with a reason, not guessed.

A missing value renders as `—` with a reason. Never `0`.

---

## 7. Screens and Routes

A left rail carries the four working areas, each with its own landing page. Every screen is also directly addressable, so a link in a chat message still works.

| Area | Landing page | Screens inside it |
| :--- | :--- | :--- |
| **Discover** | `#/discover` | `#/pool/{address}` — one pool's detail (committed or live) |
| **Planner** | `#/planner` | `#/size?pool=…` — configure a position; `#/result?…` — verdict, figures, assumptions, receipt |
| **Intelligence** | `#/intelligence` | `#/intelligence-concentration`, `#/intelligence-fees`, `#/intelligence-volume`, `#/intelligence-coverage`, `#/stability`, `#/rolling` |
| **Research** | `#/research` | `#/research-passport/{pool}`, `#/research-historical/{pool}`, `#/research-cross-venue?pool=…`, `#/research-strategy-autopsy?pool=…` |

Two reference screens belong to no area and mark no nav item, because they are how a reader checks the work rather than places to work:

| Route | Question it answers |
| :--- | :--- |
| `#/methodology` | What is computed, assumed, refused, and out of reach |
| `#/judge-lab` | Six claims, one button, six live numbers |

A `#/size?pool=…` link for a pool outside the committed catalogue sizes it from a live CoinGecko reading and offers the live estimate described above.

A bare route — the nav's own href — opens the newest committed snapshot at the product's default position, and the screen prints which pool and date it chose. Only a link that *names* something unusable is refused, and the refusal names the query key. `#/pools` was the catalogue route in an earlier build; it still resolves to Discover so an old bookmark lands somewhere useful.

### 7.1 Intelligence

`#/intelligence` is the per-pool analytical landing page. It reads committed files, states what it can and cannot conclude, and links to four sub-screens, each with its own route:

| Route | Screen | What it measures |
| :--- | :--- | :--- |
| `#/intelligence` | Intelligence | The venue, the record and the run — status cards, KPI row, traded-volume chart, key insights |
| `#/intelligence-concentration` | Market Concentration | HHI over stable-exit routes, effective venues, this pool's share (an upper bound) |
| `#/intelligence-fees` | Fee Quality | The daily model's fee against a recorded trade tape, and the tape's coverage of the day |
| `#/intelligence-volume` | Volume by Price | Where one recorded day's volume actually traded, from the tape rather than the candle |
| `#/intelligence-coverage` | Data Coverage & Confidence | Which recordings exist, series depth, fetch timestamps, the data-source log |
| `#/stability` | Window stability | One range re-run from every starting point at five period lengths |
| `#/rolling` | Rolling entry | The same range entered on each date |

Every sub-screen takes the same locator — `?pool=…` — optionally with a whole position attached, so a screen opened from a result describes the reader's band rather than a default the product picked. A screen opened with no pool says so and offers the picker; it does not guess.

Each screen also carries panels that state **why they have no number**. "No method yet", "Not recorded for this subject" and "Not published by the provider" are three different sentences, and each says what would be needed to fill the panel. A missing measurement is never rendered as `0`.

### 7.2 Research

`#/research` is the **Pool Investigation Workspace**. It asks for a pool — because two of the four modules are about one pool and the product refuses to guess which — then offers four modules, each stating its question, its availability, and what a reader can actually see today.

| Module | Route | State | What it can answer |
| :--- | :--- | :--- | :--- |
| **Pool Risk Passport** | `#/research-passport/{pool}` | Available | Identity, recorded evidence, mechanism classification, scan coverage, risk observations and known limitations. A live-only pool gets a **limited** passport, never a complete one |
| **Historical Market Analysis** | `#/research-historical/{pool}` | Available | Observed hourly OHLCV, volume and recent trades, limited to the window the bridge returned. Derived figures are labelled as derived; a missing hour is a gap, never a zero |
| **Cross-Venue Intelligence** | `#/research-cross-venue?pool=…` | Available, metric by metric | Compares pools matching a token pair, from the committed catalogue and from a live pool. Each metric carries its own comparability verdict — comparable, partial, not comparable, insufficient data, unverified identity — with the reason, and no number is shown when it cannot be compared |
| **Strategy Autopsy** | `#/research-strategy-autopsy?pool=…` | Research only | Qualitative for a live or unauthorized pool; numerical only when opened from an actual Planner result. It never runs a second simulation |

**Cross-Venue** verifies token identity by address before comparing anything: two pools showing the same ticker are not the same pair unless both token mints match. A live pool arriving as `?pool=` becomes one side of the comparison rather than the subject of the page, and its column carries market figures with no recorded mechanism, fee tier or series.

**Strategy Autopsy** derives its mode banner from the analysis it actually produced, not from the presence of a link. A link that did not lend its assumptions cannot announce that it did. A bare entry renders qualitative *with a reason*; a malformed result link says which key failed rather than silently demoting to a pool link.

### 7.3 The Judge lab

`#/judge-lab` runs six checks against the committed snapshots on a button click and prints what the engine produced, what it was compared against, and how long it took. Nothing is precomputed — the elapsed column is what a screenshot of stored answers could not fake.

| # | Check |
| :--- | :--- |
| 1 | Impermanent loss, constant product, `k = 2` — matches the closed form `2√2/3 − 1` |
| 2 | Impermanent loss, CLMM wide range — converges to constant product as the range widens |
| 3 | Fee is exactly zero when every day is out of range |
| 4 | Costs flip the sign of net — searched, not looked up |
| 5 | Snapshot hash matches the committed file |
| 6 | Recomputation produces the same result hash |

Check 4 is a real search across every width on every snapshot. If no such case existed the row would say `no such case` and **fail** — a pass with nothing demonstrated is a claim nobody measured.

The lab prepares its targets from an authorization decision per pool before it can draw a row. It shows six numbers only after that decision is available.

---

## 8. "Do X — See Y" Verification Guide

Every step below is reproducible on a standard machine. Steps 1–6 need no API key, no wallet and no network; step 7 probes the live deployment.

### Step 1: Confirm the Node floor

```bash
node --version
```

**Expected:** `v22.18.0` or newer. Node 22.18 is the declared floor (`engines`) because the scripts use `module.registerHooks` and native TypeScript type stripping.

### Step 2: Install and typecheck

```bash
npm install
npm run typecheck
```

**Expected:** no output, exit code `0`. `tsc --noEmit` covers `core/`, `adapters/`, `application/`, `app/`, `config/` and `api/`.

### Step 3: Lint

```bash
npm run lint
```

**Expected:** no output, exit code `0`. ESLint 9 with `typescript-eslint` 8 enforces the file, function, parameter, statement, complexity and nesting caps, plus the layer import fences.

### Step 4: Architecture checks

```bash
npm run check:arch
```

**Expected:** `layer purity` reports `461 files checked`, `file size` reports `859 files` with the largest at 308 lines, `sim boundary` reports `492 browser files checked` and `api delegation` reports `10 entrypoints checked`. All four lines start with `ok` and the script exits `0`.

### Step 5: Guards and the pin set

```bash
npm run check:guards
npm run check:pins
```

**Expected ending for `check:guards`:**

```txt
HELD  pins-frozen                1 pin

All 13 guards held, 5 controls clean. The architecture fences are intact.
The legacy pin set was checked too (P4): see the pins-frozen line above.
```

**Expected for `check:pins`:**

```txt
ok    legacy pin set   1 pin, append-only (P4)
```

`check:guards` runs the pin check inside its own output, so a pin that was removed, changed, or added without a matching `FROZEN_PINS` amendment fails the routine workflow rather than waiting for someone to remember the standalone command.

### Step 6: Build the engine and verify the receipt offline

```bash
npm run build:engine
npm run verify -- tests/fixtures/receipt-sample.json
```

**Expected build output:**

```txt
✓ 37 modules transformed.
dist/engine.mjs  41.29 kB │ gzip: 10.08 kB
✓ built in 803ms
```

**Expected verification output:**

```txt
Ambang verifier — offline, no key, no network
LEGACY RECEIPT — historical, issued before the v2 contract existed.
  It records a computation, not a classification: no pool authorization is claimed.
  Its canonical field values are in the committed pin set (P3).
receipt          receipt-sample-2026-12-03 (3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02)
shape         legacy
pin           pinned
engine        1.0.0 (verifier 1.0.0)
snapshotHash  stored   sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
              computed sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc
resultHash    stored   sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
              computed sha256:c7ade67efc053596ac7f4296b8952bfee16769915ab24d5c563c59b2d4bbd5b2
MATCH
```

The lines after the banner are the part worth reading. `shape legacy` says the receipt predates the v2 contract, so it carries no authorization and the verifier does not pretend it does. `pin pinned` is the P3 answer: the receipt's canonical field values match a digest committed before v2 existed, which is what stops a v2 receipt from being moved onto the weaker legacy path by deleting two keys. A receipt whose values were never pinned prints `pin legacy-receipt-unpinned:sha256:…` and exits `1` instead of `MATCH`.

That is the whole trust argument for the number. The memo is a second, separate claim — that this hash was actually published, and when — and reading it back needs a network, so it is opt-in:

```bash
npm run verify -- tests/fixtures/receipt-sample.json --signature <tx-signature>
```

Exit codes: `0` match, `1` mismatch, `2` malformed input, `3` cannot decide.

### Step 7: Probe the live deployment

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://ambang-gilt.vercel.app/api/market/discovery
```

**Expected:** `200`. On Windows, use `NUL` instead of `/dev/null`. The route reads the committed snapshot through the market bridge, so a `200` confirms the deployed functions and the committed data line up.

---

## 9. Quick Start & Local Run

### Prerequisites

- **Node.js 22.18 or newer** (declared in `engines`). No global installs, no database, no service.
- A CoinGecko Analyst key only if you want the live routes or fresh recordings.

### Install and run

```bash
npm install
npm run dev            # http://localhost:5173
```

The app reads the committed snapshots in `data/snapshots/`, so it runs with no API key and no network for the committed screens. The live Discover table and the live estimate call `/api/market/*`, which needs `COINGECKO_API_KEY` configured server-side.

```bash
cp .env.example .env   # then fill COINGECKO_API_KEY
```

To record fresh snapshots you need a CoinGecko Analyst key. The script snapshots every pool listed in `config/pools.json` — one file per pool per day:

```bash
npm run snapshot       # add --force to overwrite today's files
```

All CoinGecko calls live in `scripts/`, `adapters/coingecko/` and the serverless bridge under `application/market-api/`. The browser bundle cannot import the adapter — `check:guards` fails the build if it tries — because the API key must never reach a client.

### The committed catalogue

`data/index.json` records **6 pools** and **9 snapshots** (some pools have two dates):

| Pool | DEX | Snapshots | Candles |
| :--- | :--- | :--- | ---: |
| SOL / USDC (`Czfq3x…44zE`) | orca | 2026-12-02, 2026-12-04 | 215, 217 |
| SOL / USDC (`3ucNos…sUxv`) | raydium-clmm | 2026-12-02, 2026-12-04 | 216, 218 |
| USDT / USDC (`4sC7TF…fnQy`) | pancakeswap-v3-solana | 2026-12-02, 2026-12-04 | 511, 513 |
| MU / USDC (`13MEx6…nYF5`) | meteora | 2026-12-04 | 163 |
| SKHY / USDC (`DPAU7w…1hgi`) | meteora | 2026-12-04 | 146 |
| SPCX / USDC (`FjuBy7…4Jza`) | raydium-clmm | 2026-12-04 | 175 |

Beside the snapshots the repository commits the panel data the result card reads: `data/tapes/` (2 trade tapes), `data/exit/` (5 exit scans in the index, 4 token files because SOL is one token used by two pools; all `truncated: true`), `data/basis/` (3 wrapper-basis scans), `data/evidence/` (10 on-chain artifacts) and `data/registry/registry.json`.

### Record the other datasets

| Command | What it records |
| :--- | :--- |
| `npm run tape` | The trade tape behind Fee Quality and Volume by Price |
| `npm run exit` | The stable-exit scan behind Exit dependency |
| `npm run basis` | The wrapper-basis scan for tokenized stocks |
| `npm run tokens` | Token metadata used by the passport |
| `npm run market` | Pool detail records used by the panels |
| `npm run stamp` | One memo transaction for one receipt (spends SOL; run deliberately) |
| `npm run capture:evidence` / `verify:evidence` | On-chain registry evidence and its digest check |
| `npm run registry:keygen` / `registry:promote` | Registry key and manifest operations |

### Screenshots

```bash
npm run screenshots                                   # against https://ambang-gilt.vercel.app
npm run screenshots -- http://localhost:5173 docs/screenshots
```

`scripts/capture-screenshots.mjs` resolves Playwright at runtime (it is deliberately not a project dependency), uses the Playwright-managed Chromium when present and falls back to the system Chrome channel, and waits on rendered content rather than fixed timeouts. It performs the one click the live estimate needs — `Run live estimate` — and writes exactly the four files this README references.

---

## 10. Environment Variables Reference

Every authorization variable ships **unset** in `.env.example`. Unset means the corresponding rule refuses every run by name; that is the fail-closed state, not a default. No variable below may be prefixed with `VITE_`.

| Variable | Scope | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `COINGECKO_API_KEY` | Server | Yes for live routes | CoinGecko Pro key; header auth only |
| `AMBANG_MARKET_CALL_BUDGET` | Server | No (default `2000`) | Upstream reads one warm instance may make |
| `SOLANA_RPC_URL` | Server / scripts | Yes for stamping and evidence | RPC endpoint; treated as a secret because paid providers put keys in the URL |
| `SOLANA_RPC_AUTH_HEADER` | Server / scripts | Pair with the value | Optional header name for providers that require one |
| `SOLANA_RPC_AUTH_VALUE` | Server / scripts | Pair with the header | Header value; never logged and never written to an artifact |
| `MEMO_SIGNER_SECRET_KEY` | Scripts | Yes for `npm run stamp` | Base58 secret key of the dedicated memo wallet; no user funds |
| `AMBANG_CLUSTER` | Server | Yes for committed runs | `mainnet-beta`, `devnet` or `testnet`; R50 checks the live genesis hash |
| `AMBANG_TRUSTED_REGISTRY_KEYS` | Server | Yes for committed runs | JSON array of `{ keyId, publicKeyHex }`; R49 |
| `AMBANG_REGISTRY_MANIFEST_PATH` | Server | Yes for committed runs | Absolute path to the signed manifest; keep it outside `data/registry/` |
| `AMBANG_REGISTRY_REVOCATIONS_PATH` | Server | No | Optional revocation list; when set it must resolve and parse |
| `AMBANG_MAX_EVIDENCE_AGE_DAYS` | Server | Yes for committed runs | Pool-evidence freshness limit; R36 |
| `AMBANG_PROGRAM_EVIDENCE_AGE_DAYS` | Server | Yes with the above | Program-deployment freshness limit |
| `AMBANG_CLOCK_SKEW_SECONDS` | Server | Yes with the above | Future-dated evidence allowance; zero is valid |
| `AMBANG_MIN_COMMITMENT_LEVEL` | Server | No | Weakest acceptable commitment: `processed`, `confirmed`, `finalized`; R46 |
| `AMBANG_APPROVED_PROVIDERS` | Server | No | Comma-separated RPC hosts whose evidence is acceptable; R47 |

The three freshness variables must be set together: a policy that bounds pool evidence but leaves program evidence unbounded is refused at startup by name, because a partial policy silently bounds only one kind.

---

## 11. Honest Disclosures & Known Limitations

- **History is shallow.** The deepest committed pool holds 513 daily candles. A 365-day window is not available for most pools.
- **The fee share is a conservative estimate, not an upper bound.** `reserve_in_usd` includes idle capital, so dividing by it understates the share.
- **Daily volume is assumed to be spread evenly inside each candle.** OHLC does not record intraday distribution, so time-in-range is an approximation.
- **TVL is assumed constant over the window.** The API does not provide TVL history, which is why fees are shown as a band rather than a single number.
- **No tick-level liquidity.** The model has no capital-efficiency term. That is why the stability screen measures *survival* — did the position end ahead — rather than net result against width: without a capital-efficiency term, a wider range always looks better. The period axis is what restores the structure, and it is why the width became a selector rather than an axis.
- **The live estimate applies constant product to a pool that may be concentrated**, and says so on the card: the loss shown may be understated. A live reading carries no mechanism classification.
- **Slippage is a model estimate, not a quote.** `JUPITER_QUOTE_URL` is documented in `.env.example` as a forward-looking optional, but no code path reads it in this build.
- **No price prediction.** None.
- **The tokenized-stock lane reports volume timing, not market structure.** The OHLCV carries no session boundaries, so an open-gap distribution cannot be measured, and no endpoint serves the underlying price, so a premium cannot be either. Both are stated as refusals on the methodology page rather than estimated.
- **Trading-hours concentration is not a stock signal.** The most concentrated pool measured in this repository is a stablecoin pair, more than any equity. The panel reports the profile and refuses the inference.
- **Several panels on the sub-screens say "No method yet".** Each names what would be needed to fill it — a second scan, a longer tape, or a denominator the provider does not publish. They are not placeholders for numbers that exist.
- **The handoff cannot pre-fill the range.** The venues' URL parameters did not accept it (§6.7), so the bounds are printed for copying and the panel says they must be typed in.
- **The market call budget is per warm instance, not per month.** Many instances each spend their own budget; a shared counter would need a store this deployment does not have.
- **No license file is present.** The repository declares no license.

---

## 12. Data & Attribution

All market data comes from the **CoinGecko Onchain API** (`pro-api.coingecko.com`, `/onchain/networks/solana/…`), reached only through the serverless bridge or the recording scripts. Attribution is rendered in the footer of every screen, as the API terms require.

| Path | Contents |
| :--- | :--- |
| `data/snapshots/` | 9 committed snapshots over 6 pools |
| `data/tapes/` | 2 trade tapes (2026-12-03) behind Fee Quality and Volume by Price |
| `data/exit/` | 5 exit scans in the index; 4 token files because SOL is one token used by two pools; all `truncated: true` |
| `data/basis/` | 3 wrapper-basis scans: Micron, SK Hynix, SpaceX |
| `data/evidence/` | 10 on-chain artifacts: 6 pool accounts and 4 program deployments |
| `data/registry/registry.json` | Digest, layout, mechanism and program bindings |
| `data/receipts/legacy-pins.json` | 1 frozen legacy pin |

No data in this README is fabricated. Every figure is from a committed file, a command output or a live response verified on 2026-12-16.

---

## 13. Hackathon Alignment & Repository Metadata

- **Event:** Superteam × CoinGecko **Long Tail** hackathon
- **Track:** `long-tail-trading-and-financial-markets-with-coingecko-data`
- **Chain:** Solana
- **Market data:** CoinGecko Onchain Pro API
- **Custom Solana program:** **None.** A result is published as one SPL Memo instruction, not as a program call
- **License:** none declared (no `LICENSE` file)
- **Verification date:** 2026-12-16, at commit `b17172c`
- **Live deployment:** <https://ambang-gilt.vercel.app/>

---

*Ambang — know your threshold before you enter.*
