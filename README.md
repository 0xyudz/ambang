# Ambang

**Know your threshold before you enter.**

Ambang is a range planner and verification tool for liquidity providers on Solana. It is for
someone who has already decided which pool to provide liquidity to, and now has to choose how
wide a range to hold, how long to hold it, and what the position would have earned after fees,
divergence loss and swap costs — with a number they can re-derive themselves rather than a
figure they have to trust.

## Not a screener

Ambang is not a screener. The Long Tail `trading-screener` recipe picks tokens and outputs
Buy / Watch / Avoid. Ambang takes a pool you have already chosen and answers a different
question: **how wide should your LP range be, what will it earn after fees and slippage, and
what happens if you are wrong.** Every result is reproducible on your own machine.

That distinction is enforced rather than promised. The verdict, the score and every log line
have the *position* as their subject, never the token: the score components in
`core/engine/score/components.ts` take simulation output and nothing else, so a function that
cannot see token data cannot score a token. There is no Buy, no Watch and no Avoid anywhere in
the product.

---

## What it does

Ambang is an LP range planner for Solana pools. It answers one question:

> **How much of this result is the period you picked?**

A width that earned 12% over the last 30 days may have earned it *because of those 30 days*.
So the product's central screen re-runs the same position from **every starting point the
snapshot holds**, at five period lengths, and reports the share of starts that ended ahead
after fees, slippage and rebalance costs. A width that survives every period is a width whose
result is not an artefact of when you looked.

Everything else on the card — the verdict, the figures, the receipt — is evidence for that
reading rather than a second claim. The product does not predict prices, does not tell you
which token to buy, and does not score tokens. Every number it prints is about the
**position** — the range you drew — and every one of them comes with the assumption it was
computed under.

Built for the Superteam × CoinGecko **Long Tail** hackathon,
track `long-tail-trading-and-financial-markets-with-coingecko-data`.

---

## What it looks like

Every image below is a capture of the built bundle served from `dist/`, with **no `.env`
present** — the committed snapshots are the only data source. Raydium CLMM SOL/USDC,
`2026-12-02`, $1,000 at ±10% over 90 days, fee tier 0.30%.

**Discover (`#/discover`) — six recorded pools — three Solana pairs and three tokenized equities — each with its history length and the fee tier's provenance.**

![Pool picker](docs/screenshots/01-pools.png)

**`#/result` — the verdict, the figures, the assumption under each one, and the receipt.**

![Result card](docs/screenshots/03-result.png)

**`#/stability` — one range, re-run from every starting point in the snapshot at five period
lengths. The width is a selector and the period is the axis, because the width axis turned out
to be monotone on every pool. Each point is the share of starts that ended ahead after costs.**

![Window stability](docs/screenshots/04-stability.png)

**`#/judge-lab` — six checks computed on a button click, with the elapsed milliseconds. Stored
answers could not produce that column.**

![Judge lab](docs/screenshots/07-judge-lab.png)

**`#/result` on a tokenized equity — the wrapper-basis panel, where a SOL/USDC card legitimately
says "not measured". Eleven Micron wrappers across ten issuers, seven above the volume floor,
and the pool's own wrapper 0.15% above the cheapest that traded enough to be priced.**

![Wrapper basis](docs/screenshots/08-wrapper-basis.png)

Three more are in [`docs/screenshots/`](docs/screenshots): the configurator with live absolute
bounds, the rolling-entry distribution over 187 dates, and the methodology page.

---

## Quick start

Requires **Node.js 22.18 or newer** (declared in `engines`) — the scripts use
`module.registerHooks` and Node's native TypeScript type stripping, and both need that
floor. No global installs, no database, no service.

```bash
npm install
npm run dev            # http://localhost:5173
```

The app reads the committed snapshots in `data/snapshots/`, so it runs with no API key
and no network.

To record fresh snapshots you need a CoinGecko Analyst key. The script snapshots every
pool listed in `config/pools.json` — one file per pool per day:

```bash
cp .env.example .env   # then fill COINGECKO_API_KEY
npm run snapshot       # add --force to overwrite today's files
```

All CoinGecko calls live in `scripts/` and `adapters/coingecko/`. The browser bundle
cannot import them — `check:guards` fails the build if it tries — because the API key
must never reach a client.

---

## Technology stack

| Layer | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript, hand-built SVG charts | No chart dependency, so every mark on the stability plot is a number this code computed |
| Build | Vite 6 | Fast dev server; `emptyOutDir: false` keeps `dist/engine.mjs` alive across a web build |
| Types | TypeScript 5.7 | `tsc --noEmit` over `core/`, `adapters/`, `application/` and `app/` |
| Limits | ESLint 9 + `typescript-eslint` 8 | File, function, parameter, statement, complexity and nesting caps, plus the layer import fences |
| Chain | `@solana/web3.js` + `@solana/spl-memo` | Memo stamping and JSON-RPC reads in `scripts/`; never in the browser |
| Data | CoinGecko Onchain API | The only external source; every call is server-side |

There is no application framework, no state library, no CSS framework and no router
dependency. The hash parser in `app/src/routes.ts` is about 100 lines of code, which is
cheaper than the dependency it replaces.

---

## How the Coingecko API is used

| Endpoint | Tier | Purpose |
|---|---|---|
| `/onchain/networks/{network}/pools` | All | Pool discovery — paged, sorted by 24h volume or tx count |
| `/onchain/networks/{network}/pools/{address}` | All | Pool metadata: name, DEX, reserve, creation date, fee field |
| `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` | All | Daily price and USD volume series, paged backwards |
| `/onchain/networks/{network}/pools/{pool}/trades/range` | Analyst | Measured trade data, used by the fee audit |
| `/onchain/pools/megafilter` | Analyst | Cross-check of pool discovery during the data survey |
| `/rwas/issuers/list` | — | The 34 tokenized-stock issuers, used by the tokenized-stock lane |
| `/rwas/issuers/{id}` | — | One issuer's tokens, each with a `platforms.solana` mint |
| `/onchain/networks/{network}/tokens/multi/{addresses}` | All | Pool lookup for the tokenized-stock lane, batched 50 at a time |

**Every call happens in `scripts/` or `adapters/coingecko/`, never in the browser.** Two
independent reasons:

1. `pro-api.coingecko.com` sends **no CORS headers**, so a browser fetch fails outright.
2. The key must not ship to a client. `check:guards` fails the build if `app/` imports
   anything from `adapters/coingecko/`, and that fence is structural rather than a
   convention.

Endpoint behaviour was verified against the official documentation and live responses. Three
measured findings changed the design: `ohlcv` ignores `start_timestamp` (pagination must use
`before_timestamp`), `ohlcv/day` returns at most ~6 months per call, and `reserve_in_usd` /
`volume_in_usd` / `base_token_price_usd` are all **strings**.

---

## How Solana is used

| Where | What |
|---|---|
| **Pool identity** | Every snapshot is keyed by the pool's Solana address, so a result names a specific on-chain account rather than a token pair |
| **Memo stamping** | `scripts/stamp.mjs` writes one memo transaction per receipt: `ambang:v1:<resultId>:<resultHash>`. One instruction, no program deployment, readable by any explorer |
| **Memo reading** | `npm run verify -- <receipt> --signature <sig>` reads that memo back over plain JSON-RPC and checks it against the receipt — the same parser the writer used, so the two cannot disagree about the format |

**Nothing is signed on a user's behalf.** There is no wallet connection in the app, no
transaction is built for a DEX, and no key is ever held by the product. The memo signer is a
keypair in `.env` used by a script the owner runs deliberately, not by the web app. The
methodology page states this under "What Ambang does not do", and
`app/src/pages/methodology/MethodRefusals.tsx` renders it as a claim rather than a footnote.

The memo carries only `resultId` and `resultHash`. The snapshot and the params are committed in
the repository and referenced by the hash; a memo that carried them would be larger without
being more checkable.

---

## The claim, and how to check it

The result card ends with a receipt: a JSON file containing the pool, the date, the
seven parameters, the snapshot hash and a `resultHash`. The verifier re-derives that
hash from the committed snapshot, on your machine, offline, with no API key:

```
npm run build:engine
npm run verify -- tests/fixtures/receipt-sample.json
```

```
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

The four lines after the banner are the part worth reading. `shape legacy` says the
receipt predates the v2 contract, so it carries no authorization and the verifier does
not pretend it does. `pin pinned` is the P3 answer: the receipt's canonical field values
match a digest committed before v2 existed, which is what stops a v2 receipt from being
moved onto the weaker legacy path by deleting two keys. A receipt whose values were never
pinned prints `pin legacy-receipt-unpinned:sha256:…` and exits `1` instead of `MATCH`.
The pin is worth exactly what a committed digest is worth: it proves the receipt's field values
are consistent with a value committed before v2 existed. It does not prove the receipt is
authentic, and the verifier never claims it does.

That is the whole trust argument for the number. The memo is a second, separate claim -
that this hash was actually published, and when — and reading it back needs a network,
so it is opt-in:

```
npm run verify -- tests/fixtures/receipt-sample.json --signature <tx-signature>
```

The chain check then prints the memo it found, the slot, the block time, and
`CHAIN MATCH` or `CHAIN MISMATCH` with one sentence per disagreement. It checks three
things: the `resultId`, the `resultHash`, and that the memo did not land *before* the
receipt claims to have been created. That last one is what makes the stamp evidence
rather than a lookup — a signature copied from an unrelated transaction would name the
right hash while proving nothing about this receipt.

The stamp itself is written by `npm run stamp -- <receipt>`, which spends SOL and is run
by the owner deliberately. Until that has happened for a given receipt, the chain check
has nothing to read: `scripts/stamp.mjs` prints the signature when it lands, and that is
the value `--signature` takes.

Exit codes: `0` match, `1` mismatch, `2` malformed input, `3` cannot decide. Code `3` is
the RPC being unreachable or never having seen the signature: an outage is not a finding,
and a script that treated the two alike would either retry a typo forever or give up on a
transient failure. A tampered receipt exits `1` and says which hash disagreed.

`bin/ambang.mjs` also exposes the same verifier as a command after `npm link`:

```
npm link
ambang verify <receipt>
```

The npm-script form is the one printed in the product, because it works in a fresh
checkout with no extra step. (The package is private and unpublished, so an `npx`
invocation would ask the registry for a package that is not there.)

---

## What it computes

| Step | What it does |
|---|---|
| **Snapshot** | Reads CoinGecko Onchain OHLCV for one pool, one date, and records it as a file with a canonical hash |
| **Range** | Centres the range on the **entry price** — the first close of the window — not on today's price |
| **Impermanent loss** | Constant-product closed form, or the concentrated-liquidity value function for CLMM pools |
| **Fees** | Daily fee revenue from volume, the fee tier, and the position's share of the pool |
| **Costs** | Entry and exit swap cost, plus rebalance cost for every exit from range |
| **Net** | Fees minus IL minus costs, against holding the same value |
| **Health** | Four components — time in range, fee covers cost, drawdown, cost ratio — weighted into one score |
| **Trading hours** | When a pool's volume actually happens, by UTC hour, from the hourly series |

The published formulas are on the methodology page (`#/methodology`) in the order the
computation runs.

### The qualification panels

Seven panels on the result card qualify the figures above them. Each one has the fee, the
window, the score or the pool as its subject — never the range — so the one-question
contract holds.

| Panel | The question it asks |
|---|---|
| Resolution gap | Does the answer change at hourly resolution? |
| Venue comparison | What does the *same* position do on the other pools for this pair? |
| Exit dependency | If I wanted out, how much of the exit runs through this one pool? |
| Wrapper basis | Is this pool quoting the asset, or one wrapper of it? |
| Score audit | What is the score made of, and which parts are the same number twice? |
| Trading hours | When does this pool trade, and does the daily model's even-spread assumption hold? |
| Fee audit | Was the fee estimate right, against a recorded trade tape? |

The exit panel is the one risk a price series cannot contain. Every other figure on the
card is computed from this pool's own candles, so a pool holding most of a token's stable
exit looks exactly like one holding almost none. It is arithmetic on recorded reserves:
this pool's `reserve_in_usd` over the reserves of every pool pairing the same token against
a configured stablecoin mint. Measured on the committed scans, the spread is wide enough to
change a decision:

| Token | Share of stable exit in this pool | HHI | Effective venues | Stable routes |
|---|---|---|---|---|
| SKHY | **87.216%** | 0.7665 | 1.3046 | 8 |
| MU | 71.307% | 0.5501 | 1.8180 | 12 |
| SPCX | 57.921% | 0.4087 | 2.4467 | 9 |
| SOL (Orca) | 35.855% | 0.2110 | 4.7456 | 11 |
| SOL (Raydium) | 11.366% | 0.2110 | 4.7456 | 11 |

Three rules make it checkable rather than merely suggestive. Routes are classified by
**base58 mint address, never by symbol** — two tokens can share a ticker, and a symbol match
would silently attribute another asset's depth to this one. The share is always an **upper
bound**: the token-to-pools endpoint pages 20 rows with no last-page signal, so every scan
committed here is `truncated: true`, the flag travels with the data, and every sentence says
"At most". And there is **no price impact, no stress scenario and no depth model**, because
the pool resource returns one current reserve and no tick-level liquidity — any impact figure
would be a model output wearing a measurement's clothes.

The wrapper-basis panel covers the other thing the series cannot show: a tokenized stock is
not one token. Micron's tokenized form exists as **eleven wrappers across ten issuers**,
and the tracked pool holds exactly one of them, priced by its own market. So "the price this
range was drawn around" has a denominator the candles cannot supply. The panel measures the
dispersion between wrappers that cleared a `$100,000` 24-hour volume floor:

| Asset | Wrappers | Counted | This pool's wrapper vs cheapest | Full range across counted | Cheapest counted | Dearest counted |
|---|---|---|---|---|---|---|
| Micron Technology | 11 | 7 | **0.1482%** above | 0.4404% | `$715.21` (Ondo) | `$718.36` (Robinhood) |
| SpaceX | 14 | 9 | **0.7448%** above | 0.9388% | `$128.89` (Dinari) | `$130.10` (Robinhood) |
| SK Hynix | 10 | 7 | **1.0419%** above | 1.1798% | `$130.53` (Coinbase) | `$132.07` (wrapped xStock) |

The floor is not decoration: without it the widest spread the feature could report would be
set by the least traded row in the table — **four wrappers published a price with a 24-hour
volume of `$0`**, six more sat between `$24` and `$63,633`, and two published no price at
all. Those rows also move the answer: the same scans with no floor would report 0.87%, 0.74%
and 2.15% instead of the recorded 0.15%, 0.74% and 1.04%, because the abandoned rows sit
*below* the market and would anchor the low price. Three disclosures are load-bearing. The
figure is a **lower bound** and every sentence says "At least", because both bounds (a paged
catalogue and a volume floor) can only hide a cheaper wrapper and therefore shrink the
measured gap. It is **dispersion between wrappers, not a premium over the share price**:
Coingecko states that RWA values reflect the aggregated onchain tokenized market rather than
the underlying asset's spot market, so no share price exists in this data to compare
against. And it is **not executable as an arbitrage**, because the wrappers sit on different
chains under different issuers.

Two of these panels report a **refusal** rather than a number. The tokenized-stock lane was
scoped to show an open-gap distribution and a premium against the underlying. The gap is not
measurable: `open` equals the previous candle's `close` exactly in **4,578 of 4,578**
contiguous hourly pairs across five stock pools, so there is no gap to measure. The premium
against the underlying is not measurable either, but not because the data is missing —
`/rwas/{id}/market_chart?interval=daily` returns 200 with 366 gapless daily points under the
key `tokenized_prices`. It is unmeasurable because that series **is** the aggregated
tokenized market; using it as "the share price" would read a dispersion between wrappers as a
premium over a stock. The methodology page states both as refusals.

### The handoff, and the half of it that does not exist

The last thing on the card is not a panel about the figures — it is the way out. It links
to the pool's own page on its venue, and every URL in it was **loaded in a real browser on
2026-12-04** and checked twice: once that a real pool renders its own name and TVL, and once
that a malformed address does not.

| Venue | Real pool | Fake address |
|---|---|---|
| Orca | `SOL / USDC`, $17.4 M TVL | empty page, 400 `Non-base58 character` |
| Raydium CLMM | `SOL / USDC`, $5.3 M liquidity | `Application error` |
| Meteora | `MU - USDC`, $2.80 M TVL | blank fields |
| PancakeSwap | — never verified, so never offered | — |

The product brief also asked for the **range** to be pre-filled in the handoff. It cannot be. Eight plausible
parameter names were tried on Raydium (`minPrice`, `maxPrice`, `lower`, `upper`, `min`,
`max`, `priceLower`, `priceUpper`) and **every one left the range inputs at the page's own
default of 60.54–73.99**. Orca's `?lower=&upper=` was worse than inert — it left the inputs
empty — and Meteora ignored them. So the link carries the pool address only, the two bounds
are printed beside it in the card's own formatting so the handoff is a copy rather than a
re-derivation, and the panel's disclosure says they have to be typed in. Nothing here
routes, signs, or moves a token.

### The tokenized-stock lane

Three tokenized equities are recorded beside the three Solana pairs, from Coingecko's
`/rwas/issuers/list` endpoint (34 issuers, each with `tokens[].platforms.solana`):

| Pool | TVL | DEX | Daily candles |
|---|---|---|---|
| MU / USDC | $2.82 M | meteora | 163 |
| SPCX / USDC | $2.54 M | raydium-clmm | 175 |
| SKHY / USDC | $2.26 M | meteora | 146 |

None has a `pool_fee_percentage`, so all three use the venue-typical tier and say so. The
lane is the **same product on the same model** — there is no second analysis engine.

The trading-hours profile is what the lane can honestly publish. Measured top-four-hour
volume share on 2026-12-04: Orca SOL/USDC **29.79%**, Raydium SOL/USDC **29.36%**,
MU/USDC **38.78%**, SPCX/USDC **33.89%**, SKHY/USDC **36.09%**, and PancakeSwap USDT/USDC
**77.44%**. Every stock pool peaks at 14Z, the US open — but the **most concentrated pool
measured is a stablecoin pair**, so concentration is a property of the pool and not of the
asset class. The panel says so before a reader can draw the wrong inference.

### The stability profile

The screen the product is built around. `#/stability` answers the one question the rest of
the card cannot: **how much of this result is the period you picked?**

| Property | Value | Why |
|---|---|---|
| Axis | `7, 14, 30, 60, 120` days | The period lengths the snapshot is asked about |
| Selector | `±1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 99` % | The widths the config declares |
| Point value | Share of starting points with `netUsd > 0` **after costs** | Never a median: the tail is the finding |
| Starting points | **Every one the snapshot supports** | Sampling was rejected — see below |
| Headline | Narrowest width whose **worst** period clears 80% | An average lets a strong 7-day point carry a failing 120-day one |

**The width axis was demoted because it is monotone, and that is a measurement, not a taste.**
The first build drew the grid as a heatmap: eleven widths across, five periods down. Measured
across all five fee-tier pools, **every row rises without a single reversal** — 0% at ±1%,
climbing to 89–100% at ±50%. Eleven columns of one gradient can only say "wider", and the model
cannot support "wider" as advice: the fee term has no width sensitivity beyond
`fractionInRange`, so a wider range is never charged for the capital it locks up.

The period axis is the opposite. It dips. At ±15% on Orca SOL/USDC the profile runs
**94 → 88 → 83 → 82 → 96**: it falls for four periods and recovers at the fifth, and the worst
point is 60 days. That is structure with a direction that is not "more is better", and it is
the thing a reader can be wrong about, because they will live through **one** period.

So the grid is still computed in full — the selector's numbers come from it — and the picture
shows the axis that can change a reader's answer.

**Exhaustive, not sampled.** An earlier build simulated a fixed budget of starting points
per cell. The published width moved with the budget — ±30% → ±20% → ±15% on Raydium and
±20% → ±15% on SKHY at budgets of 20/40/60 — so the number was a property of the budget
rather than of the pool. A number that changes when you spend more time is not a measurement,
so the budget was removed. The exhaustive grid is ~1.4 s for 28,842 simulations on the
largest snapshot: affordable, so there was no reason to approximate.

Measured on the committed snapshots at $1,000:

| Pool | Narrowest width that survived every period | Worst share there | Its profile, 7→120 days | Grid time |
|---|---|---|---|---|
| Orca SOL/USDC | ±10% | 84% | 95, 90, 87, 84, 97 | 287 ms |
| Raydium SOL/USDC | ±15% | 82% | 94, 88, 83, 82, 96 | 321 ms |
| MU / USDC | ±10% | 82% | 82, 87, 89, 89, 98 | 223 ms |
| SKHY / USDC | ±15% | 80% | 86, 90, 91, 80, 100 | 145 ms |
| SPCX / USDC | **none** | — | 49, 60, 65, 85, 100 at ±99% | 199 ms |

PancakeSwap USDT/USDC is **skipped with a reason** rather than guessed at: the snapshot records
no fee tier for that venue and the config declares no default for it, so there is no fee to
simulate. A missing input renders `—` with the reason, never `0`.

**One of five pools has no width that survives every period** — and the screen prints the best
it reached, `49% at ±99%`, rather than only saying "none". A grid that reached 49% and one that
reached 3% are different situations, and a sentence without a figure makes them identical.

Four further rules, each of which is a property of the data the screen receives:

- **A refused window is counted separately.** `failures` is its own field and is never
  folded into `windows`, so a share cannot be inflated by dropping what the engine refused.
- **An unmeasured period is a gap, not a zero.** It is a hollow dashed ring on the plot floor
  with an em dash, the line splits around it, and the readout names the reason. It is never
  `0`, because "not measured" and "never worked" are opposite readings.
- **The vertical axis is fixed at 0–100%.** Fitting it to the data would make a 96%→98%
  profile fill the chart and look as dramatic as one that fell 80 points, and two pools could
  no longer be compared across screenshots.
- **The width is only published once every configured width has a row.** A width that never
  got measured must not be reported as the narrowest that held.
- **"Break-even width" was measured and rejected.** The width at which net crosses zero
  swings from ±1.0% to ±15.5% depending on the window, so it is not a property of the pool.

The grid computes in the browser, one width per `setTimeout(0)`, and shows how many widths
are done. A spinner would hide that the work is real; the progress line names it.

### What it refuses to do

- **No price prediction.** Every figure is historical. There is no forecast anywhere.
- **No APR comparison.** A snapshot records candles, a reserve and a volume — not an
  APR. The block is omitted entirely rather than estimated from a trailing window.
- **No invented fee.** Solana's API returns `pool_fee_percentage: null` for **0 of 12**
  pools across **7** DEXes. The fee comes from a recorded tier, else a *typical tier
  for the venue* (explicitly labelled as such, never "the DEX default"), else your
  input. A venue with no configured tier is skipped with a reason, not guessed.

A missing value renders as `—` with a reason. Never `0`.

---

## Navigation and screens

The header offers four areas, each with its own landing page. Every screen below is also
directly addressable, so a link in a chat message still works.

| Area | Landing page | Screens inside it |
|---|---|---|
| **Discover** | `#/discover` | `#/pool/{address}` — one pool's detail |
| **Planner** | `#/planner` | `#/size` — configure a position; `#/result` — verdict, figures, assumptions, receipt |
| **Intelligence** | `#/intelligence` | `#/stability` — how much of the result is the period; `#/rolling` — what if you had entered on each date |
| **Research** | `#/research` | `#/research-passport/{pool}`, `#/research-historical/{pool}`, `#/research-cross-venue`, `#/research-strategy-autopsy` |

Two reference screens belong to no area and mark no nav item, because they are how a
reader checks the work rather than places to work:

| Route | Question it answers |
|---|---|
| `#/methodology` | What is computed, assumed, refused, and out of reach |
| `#/judge-lab` | Six claims, one button, six live numbers |

`#/result`, `#/stability` and `#/rolling` all carry the same seven parameters in the URL,
so a result is linkable and the grid you open from it describes the same position.

A `#/size?pool=...` link for a pool outside the committed catalogue sizes it from a live
CoinGecko reading: the same bounds and observations, plus a **live estimate** below the
form. The estimate runs the same engine and states its assumptions, but it issues no
receipt — a live reading has no committed snapshot to hash and no registry entry to
authorize, and the card says so before and after the click.

A bare route — the nav's own href — opens the newest committed snapshot at the
product's default position, and the screen prints which pool and date it chose. Only a
link that *names* something unusable is refused, and the refusal names the query key.
`#/pools` was the catalogue route in an earlier build; it still resolves to Discover so an
old bookmark lands somewhere useful.

---

## What the API could and could not supply

Five questions were settled against live API responses before the model was written. The
answers are recorded here because two of them narrow what the product claims, and the
methodology page states both limits rather than hiding them.

| Question | Verdict | Evidence |
|---|---|---|
| Is OHLCV volume denominated in USD? | **PASS** | ratio `candle[1] / volume_usd.h24` = 1.0340; the token-denominated alternative is 74× off |
| Is `pool_fee_percentage` populated? | **FAIL** | 0 of 12 pools non-null, across 7 DEXes |
| Is OHLCV depth ≥ 730 days? | **FAIL** | best depth 625 candles; only 2 old pools hold >$100k TVL |
| Are tokenized-stock pools usable? | **PASS** | 20 pools with TVL >$50k and ≥90 candles |
| Is `trades/range` usable? | **PASS** | 300/300 trades with `volume_in_usd` |

Only the first could have changed the product category, and it passed. The second and third
narrow the product's scope, and the methodology page states both limits rather than hiding
them.

---

## The judge lab

`#/judge-lab` runs six checks against the committed snapshots on a button click and
prints what the engine produced, what it was compared against, and how long it took.
Nothing is precomputed — the elapsed column is what a screenshot of stored answers
could not fake.

| # | Claim |
|---|---|
| 1 | Impermanent loss at `k = 2` matches the closed form `2√2/3 − 1` |
| 2 | The concentrated value function converges to constant-product as the range widens |
| 3 | A position that is never in range earns **exactly** zero |
| 4 | Costs flip the sign of net — searched, not looked up |
| 5 | The snapshot hashes to its own recorded digest |
| 6 | Re-running the verifier reproduces the receipt's `resultHash` |

Check 4 is a real search across every width on every snapshot. On the committed data
exactly one width flips: a 2% half-width on Raydium SOL/USDC, `+$8.96` without costs
and `-$15.51` with them. If no such case existed the row would say `no such case` and
**fail** — a pass with nothing demonstrated is a claim nobody measured.

---

## Architecture

```
core/          pure domain: types, clamps, hash, format, engine. No I/O, no clock, no randomness
adapters/      the outside world: CoinGecko client, snapshot storage, Solana memo + RPC
application/   use cases: build a receipt, run a simulation, verify a result
app/           React UI. Cannot import adapters/coingecko/ — that is where the key lives
config/        JSON config and the validators that decide whether every number is trustworthy
scripts/       gates, snapshotting, stamping, verification, architecture checks
```

Dependencies point one way only, and `npm run check:arch` fails the build if they do
not. `npm run check:guards` enforces thirteen more fences: `core/` may not import node
built-ins, read a clock, use `Math.random`, call `fetch`, or reach upward into
`adapters/`, `application/` or `app/`.

The layer sizes are enforced rather than described: `npm run check:arch` measures every
file and fails one over 150 lines, and it rejects an import that points the wrong way.

Limits, enforced by ESLint and the arch scan:

| Limit | Value |
|---|---|
| File length | 150 lines (400 for scripts) |
| Function length | 40 lines |
| Parameters | 4 |
| Statements | 15 |
| Cyclomatic complexity | 8 |
| Nesting depth | 3 |

---

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production bundle into `dist/` (keeps `dist/engine.mjs`) |
| `npm run build:engine` | Bundles the engine into `dist/engine.mjs` for the verifier |
| `npm run preview` | Serve the production bundle |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint over the whole repository (`eslint .`) |
| `npm run check:arch` | Layer purity and file size |
| `npm run check:guards` | The thirteen architecture fences, plus five positive controls |
| `npm run check:pins` | The committed legacy pin set is the reviewed one |
| `npm run check:classes` | Every `className` in the UI resolves to a CSS rule |
| `npm run verify -- <receipt>` | Offline receipt verification (add `--signature <sig>` to read the memo back) |
| `npm run facts` | Re-scan the repository and regenerate the published counts |
| `npm run screenshots -- <url>` | Capture the eight README screenshots from a running instance |
| `npm run gates -- --run` | Re-run the five API capability checks against the live API (needs a key; ~55 calls) |
| `npm run snapshot` | Record a snapshot for every tracked pool (needs an API key) |
| `npm run tape` / `basis` / `exit` / `tokens` / `market` | Record the trade tape and the panel data the result card reads (need a key) |

### Counts, when a screen shows one

`app/src/state/build-facts.ts` is generated by `npm run facts` from a directory walk,
not typed, so a number on the methodology page comes from the repository rather than
from someone's memory.

---

## Verification of this repository

```
typecheck     tsc --noEmit                                    clean
check:arch    layer purity 461 files / file size 855 files /
              sim boundary 489 browser files / api delegation 10
check:guards  13 guards held, 5 controls clean, pin set frozen
check:pins    data/receipts/legacy-pins.json   1 pin, append-only (P4)
build         vite build, 738 modules
verify        tests/fixtures/receipt-sample.json               MATCH
```

`npm run check:guards` runs the pin check inside its own output, so a pin that was removed,
changed, or added without a matching `FROZEN_PINS` amendment fails the routine workflow rather
than waiting for
someone to remember the standalone command.

`npm run lint` currently reports **10 errors** in tracked source, all of them size metrics
(complexity, parameter count, function length) in `App.tsx`, `routes.ts`,
`usePoolPassportData.ts`, `fetch-market-data-completeness.ts` and `fetch-market-pool.ts`.
They are recorded here rather than silenced: the limits in the table above are the
product's own, and lowering them to make the count zero would defeat the point.

---

## Evaluating it in five minutes

No API key, no wallet and no network are needed for any of this.

1. `npm install && npm run dev`, then open `http://localhost:5173`.
2. **Discover** lists the six committed pools. Pick one and read its detail screen.
3. **Planner** → `#/size` → run the default position. `#/result` shows the verdict, the
   figures with the assumption under each, and the receipt.
4. **Intelligence** → `#/stability` is the screen the product is built around: one range,
   re-run from every starting point in the snapshot at five period lengths.
5. **Research** → open any of the four modules. Two are addressed by a pool, so the page
   asks you to choose one rather than guessing.
6. `#/methodology` states every formula, assumption and refusal. `#/judge-lab` recomputes
   six claims on a button click and prints the elapsed milliseconds.
7. The trust claim, offline, with no key:

   ```bash
   npm run build:engine
   npm run verify -- tests/fixtures/receipt-sample.json
   ```

   It prints `MATCH`. That recomputation is the product's central claim, and it is the one
   thing a reader can check without trusting this README.

---

## Limits, stated plainly

- **History is shallow.** The deepest pool measured holds 625 daily candles. A 365-day
  window is not available for most pools.
- **The fee share is a conservative estimate, not an upper bound.**
  `reserve_in_usd` includes idle capital, so dividing by it understates the share.
- **Daily volume is assumed to be spread evenly inside each candle.** OHLC does not
  record intraday distribution, so time-in-range is an approximation.
- **TVL is assumed constant over the window.** The API does not provide TVL history,
  which is why fees are shown as a band rather than a single number.
- **No tick-level liquidity.** The model has no capital-efficiency term. That is why the
  stability screen measures *survival* — did the position end ahead — rather than net result
  against width: without a capital-efficiency term, a wider range always looks better, and a
  curve of net against width rises monotonically on every committed pool. The period axis is
  what restores the structure, and it is why the width became a selector rather than an axis.
- **Slippage is a model estimate**, not a quote.
- **No price prediction.** None.
- **The tokenized-stock lane reports volume timing, not market structure.** The OHLCV
  carries no session boundaries (`open` equals the previous `close` in 100% of contiguous
  hourly pairs), so an open-gap distribution cannot be measured, and no endpoint serves the
  underlying price, so a premium cannot be either. Both are stated as refusals on the
  methodology page rather than estimated.
- **Trading-hours concentration is not a stock signal.** The most concentrated pool
  measured in this repository is a stablecoin pair (77.44% of volume in its top four
  hours), more than any equity. The panel reports the profile and refuses the inference.

---

## Data

All pool data comes from the **CoinGecko Onchain API** (`pro-api.coingecko.com`,
`/onchain/networks/solana/…`). Endpoint behaviour was verified against the official
documentation and live responses.

Attribution is rendered in the footer of every screen, as the API terms require.

---

## Screenshots

Eight captures of the running app are in [`docs/screenshots/`](docs/screenshots): the pool
picker, the configurator, the result card, window stability, rolling analysis, methodology,
the judge lab and wrapper basis.
