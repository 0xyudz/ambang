# 05 — Delivery: quota, README, definition of done

## 1. Quota discipline

Analyst plan: **500,000 calls per month, 500 RPM**. Every request counts toward the
per-minute limit, **including 4xx and 5xx errors**.

| Component | Calls/month |
|---|---|
| Discovery plus daily snapshot | 3,000 |
| One-time backfill | 800 |
| `trades/range` on demand, 24h cache | 900 |
| Dev, demo, recording | 5,000 |
| **Total** | **~9,700 (1.9%)** |

Implement in `adapters/coingecko/rate-limit.ts`: a token bucket, exponential backoff on 429,
a per-run counter, and a hard cap that aborts the run rather than burning quota.

## 2. README — required sections

1. **Anti-reskin statement**, written before any code:

   > Ambang is not a screener. The Long Tail `trading-screener` recipe picks tokens; Ambang
   > takes a pool you already chose and answers a different question: how wide should your LP
   > range be, what will it earn after fees and slippage, and what happens if you are wrong.
   > Every result is reproducible on your own machine.

2. Setup, which must work with **no `.env`** using committed snapshots.
3. **How Coingecko API is used** — endpoint table with tier and purpose.
4. **How Solana is used** — pool data, memo stamping, optional wallet read.
5. **Verification** — how to run `scripts/verify.mjs`.
6. **Architecture** — the four layers, the dependency rule, and the four commands.
7. **Data limitations** — TVL history, fee tier nulls, fraction-in-range approximation,
   CLMM share bound.
8. Two to four screenshots or GIFs.
9. Attribution notice.

## 3. Definition of done

- [ ] `docs/gates.md` has five verdicts with evidence
- [ ] `npm run lint` zero errors
- [ ] `npm run typecheck` zero errors
- [ ] `npm test` the full unit suite passes (the count is in the runner output; do not publish a
      case count, `describe.each` makes it unstable — publish test **files**, which a directory
      walk counts exactly)
- [ ] `npm run check:arch` passes
- [ ] `npm install && npm run dev` works with no `.env`
- [ ] Judge lab shows 6 of 6 green
- [ ] `scripts/verify.mjs` reproduces a result hash from a committed snapshot
- [ ] At least one receipt stamped on-chain with a verifiable memo
- [ ] Every number on screen shows its assumption and data source
- [ ] README has all nine sections
- [ ] Live app deployed and publicly reachable
- [ ] Public GitHub repo, no key in history
- [ ] Three-minute video recorded
- [ ] "Data by Coingecko API" visible wherever data appears
- [ ] Submitted before 15 Dec 2026, 23:59 UTC

## 4. Build order

| Day | Work | Gate |
|---|---|---|
| 2 Dec | Claim Analyst key. Run Phase 0. Write the anti-reskin paragraph. Scaffold and confirm lint is active | G1 verdict, or stop |
| 3 | `core/hash/*`, `adapters/storage/*`, `scripts/snapshot.mjs`, 10 pools committed | hashes stable |
| 4 | `core/engine/il/*`, `fees/*`, `costs/*`, `range/*`, tests 1-7 | tests green |
| 5 | `core/score/*`, result card, inline assumptions, TVL band | figures match hand calculation |
| 6 | `core/curve/*`, Range Curve UI, dual curve | curve is measured and honestly described (measured monotone on all three snapshots — see `docs/methodology.md` §6; the UI shows where it flattens) |
| 7 | `core/rolling/*`, range verdict, Position Health UI | distribution computed |
| 8 | Pool picker, configurator, end-to-end | full path works |
| 9 | Judge lab, receipt, `verify.mjs`, memo stamping | **MVP COMPLETE, SCOPE FREEZE** |
| 10 | Position diagnosis, pool comparison | |
| 11 | Jupiter quote validation, deep link | |
| 12 | Wallet adapter, exports, README, screenshots, video | |
| 13 | Buffer, deploy, submit | before 15 Dec 23:59 UTC |

## 5. Anti-patterns

| Do not | Why |
|---|---|
| `if (mint_authority)` | Values are strings `"no"`, `""`, or an address. `""` means unknown, never safe |
| Use `is_honeypot` on Solana | Always `"unknown"`. `no_honeypot` is unsupported on Solana |
| `Number(reserve_in_usd)` without noting it is a string | The API returns strings. Parse deliberately and keep the raw value |
| Present a single fee number without the band | TVL history does not exist; a single number implies false precision |
| Use constant-product IL on a CLMM pool | Systematically wrong. Detect the type or label the result conservative |
| Call the Coingecko API from the browser | No CORS on `pro-api`. It fails and leaks the key |
| Build the hash pipeline at the end | Snapshots must be hashed from day one or everything must be re-fetched |
| Add token verdicts for completeness | Breaks the one-question contract and turns the product into a reskin |
| Promise real-time alerts | Webhooks are not part of hackathon access |
| Hide a failed gate | State the limitation in the README. On this track, admitting a limit raises credibility |
| Put IL, fees, costs and scoring in one file | God file. Each is its own module |
| Create `utils.ts` or `helpers.ts` | God-file magnet. Fix the abstraction instead |
| Call `Date.now()` inside `core/` | Breaks determinism and breaks `resultHash` verification |

## 6. Submission checklist

- Live app link
- Public GitHub repo
- Three-minute video, viewable by anyone with the link
- README with setup, `.env.example`, "How Coingecko API is used", "How Solana is used",
  two to four screenshots, attribution
- No key anywhere in git history

## 7. The three sentences that answer the track lens

1. **Are the numbers right?** Standard formulas, the unit test suite, a judge lab with six
   checks, and `verify.mjs` that recomputes on the judge's machine.
2. **Is the risk handled?** Time in range, rolling entry p5, the cost model, and an explicit
   warning when the model does not apply.
3. **Why not just use APR?** Because APR is a past result on a range that may not be yours.
