# 00 — Mission and hard rules

Read this file for every phase. It defines what Ambang is and what it must never become.

## 1. What we are building

**Ambang is a pre-trade simulator for Solana LP positions.**

It answers exactly one question:

> Given a pool, an amount of capital, and a range width — what will this position earn,
> what will it lose, and is this the right range?

Hero line:

> APR tells you what happened. Ambang tells you what could happen to **your** range —
> and lets you check the math.

Tagline (English, used in the UI): **Know your threshold before you enter.**
The product surface was switched to English on 2026-12-04 so an international
judge can evaluate the entry; the name **Ambang** and the CLI stay Indonesian
because they are proper nouns. See `docs/language.md`.

## 2. Event context

Long Tail: Trading & Financial Markets with Coingecko Data.
Superteam Earn x Coingecko. Deadline **15 Dec 2026, 23:59 UTC**.

The track asks for tools that help traders, LPs and treasuries **find, size, execute and
manage** positions on Solana, with the numbers right and the risk visible.

| Track word | What we build |
|---|---|
| find | pool search, pool list per token, compare pools for the same pair |
| size | range curve, IL engine, fee engine, cost model, rolling entry |
| execute | deep link to a DEX with parameters pre-filled (no routing) |
| manage | position diagnosis, watchlist |

Judging lens: *are the numbers right, and is the risk handled?*
Every design decision exists to answer that lens with evidence, not claims.

## 3. The product boundary — one-question contract

The official `trading-screener` recipe in the Long Tail Builder Kit picks **tokens** and
outputs **Buy / Watch / Avoid**. Ambang must never do that.

```
ALLOWED                              FORBIDDEN
-----------------------------------  ----------------------------------
"Is range +-10% right?"              "Is this token good?"
"What will this position earn?"      "Should I buy this token?"
"How often does price exit range?"   "Which token will go up?"
"Health of THIS position"            "Quality score of THIS token"
```

You may build verdicts, scores and logs — but their **subject must be the position or the
range, never the token**.

## 4. Hard rules

### 4.1 API key privacy
`pro-api.coingecko.com` sends no CORS headers. The browser cannot call it, and trying
would leak the key. Therefore:

- Every Coingecko call happens in a Node script under `scripts/`.
- The browser reads only committed JSON snapshots from `data/`.
- Never commit a key. Ship `.env.example`.

### 4.2 No fabricated data
No mock numbers, no hardcoded fallbacks presented as real. If data is missing, render `—`
with a reason. Fabricated results disqualify the entry.

### 4.3 Attribution
Show **"Data by Coingecko API"** wherever Coingecko data appears, following
https://brand.coingecko.com/resources/attribution-guide.

### 4.4 No routing
No transaction routing and no signing of user actions. Read-only by design.
Rationale for the README: *a diagnostic tool must not have an incentive in the decision it
diagnoses.*

### 4.5 Language split
- Product surface: **English** (tagline, UI labels, user-facing copy), with
  `en-US` number formatting. Switched from Indonesian on 2026-12-04 so an
  international judge can evaluate the entry without a translation.
- Technical artifacts: English (code, identifiers, comments, commits, README, docs, tests).
- Never mix. No Indonesian strings in the UI, no Indonesian identifiers in code.
- Exceptions, because they are proper nouns rather than copy: the wordmark
  **Ambang** and the memo prefix `ambang:v1`. See `docs/language.md`.

## 5. Brand vocabulary

The name is not decoration. It generates the product's vocabulary. Use it consistently.
The range bounds keep the Indonesian metaphor because they name the product, but
the UI renders them in English.

| Concept | Term |
|---|---|
| Lower range bound | lower threshold (`ambang bawah`) |
| Upper range bound | upper threshold (`ambang atas`) |
| Price leaving the range | crossing the threshold (`melewati ambang`) |
| The point where fees cover costs | cost threshold (`ambang biaya`) |
| Position health bands | Safe / At the threshold / Far from the threshold |
| A simulation result | receipt |
| Verify a result | verify a receipt |
| CLI | `npm run verify -- <receipt>` (or `ambang verify <receipt>` after `npm link`) |

The CLI row was `npx ambang verify <receipt>` in the first draft, and that command does not
work: the package is `private: true` and unpublished, so `npx` asks the registry for a package
that does not exist and hangs. The printed command is now the npm-script form, held in one
module (`app/src/verify-command.ts`).

Example result block, as rendered in the UI:

```
Ambang +-10%
  Fee          $412   (estimate - fee tier 0.25% - a typical tier for this venue)
  IL          -$180   (CLMM model - entry $72.38 - end $68.10)
  Net         $184    (including entry/exit cost $6 - 3 rebalance)
  In range    71%     (time in range)

  Receipt: sha256:9c21... - check it yourself -> npm run verify -- 01HX...
```

## 6. Hero claims, and what backs each one

Every claim in the README and video must map to something concrete.

| Claim | Backed by |
|---|---|
| The numbers are right | the unit test suite, judge lab with 6 checks, `npm test` output |
| You can check them yourself | `npm run verify -- <receipt>` recomputes on the judge's machine |
| The risk is visible | time in range, rolling entry p5, cost model, TVL band |
| It is not a screener | one-question contract, and the README statement |
