# Prompt pack — how to run the build

Ambang is built one session at a time in opencode with DeepSeek. Each `sNN-*.md` file is one
session. The agent has no memory between sessions, so every prompt is self-contained.

## Running a session

1. Open a fresh session in `D:\Hackathon Project\ambang`.
2. Paste `PRELUDE.md` first.
3. Paste the session file, for example `s01-gates.md`.
4. Read the agent's file list before you approve it. If it lists more files than the prompt,
   stop it.
5. When it reports, run the verification yourself. Never trust a claim of "tests pass".
6. Commit with the message the session prompt suggests.

## Session order

Sessions 1 and 2 need no API key, so run both while you wait. Everything from session 3
onward waits for the Analyst key, because `docs/gates.md` must exist with five verdicts
before any engine work.

Session 2 is safe to run early: it creates the directory tree, the type declarations and the
architecture checker. No engine logic, no API calls. If G1 later fails, nothing in session 2
is wasted — the IL-only fallback uses the same types and the same layers.

Do **not** start session 9 (the IL engine) until G1 has a verdict. That is the one hard stop.

| # | Session | Produces | You verify |
|---|---|---|---|
| 1 | `s01-gates.md` | `scripts/gates.mjs` | `npm run gates -- --run` → `docs/gates.json` |
| 2 | `s02-scaffold.md` | dir tree, `core/types/*`, `scripts/check-arch.mjs` | `npm run check:arch` |
| 3 | `s03-clamps.md` | `core/validation/clamps.ts` + test 10 | `npm test` |
| 4 | `s04-hash.md` | `core/hash/*`, `adapters/storage/sha256.ts` | `npm test` |
| 5 | `s05-format.md` | `core/format/*` | `npm test` |
| 6 | `s06-api-client.md` | `adapters/coingecko/{client,rate-limit}.ts` | `npm test` |
| 7 | `s07-api-endpoints.md` | endpoints + mappers + fee-tier chain | `npm test` |
| 8 | `s08-snapshot.md` | `config/`, storage, `build-snapshot`, `snapshot.mjs` | `npm run snapshot` |
| 9 | `s09-il.md` | `core/engine/il/*` + tests 1–4 | `npm test` |
| 10 | `s10-range.md` | `core/engine/range/*` + test 6 | `npm test` |
| 11 | `s11-fees.md` | `core/engine/fees/*` + test 5 | `npm test` |
| 12 | `s12-costs.md` | `core/engine/costs/*` + test 7 | `npm test` |
| 13 | `s13-simulate.md` | `core/engine/simulate.ts` + test 9 | `npm test` |
| 14 | `s14-curve.md` | `core/engine/curve/*` | `npm test` |
| 15 | `s15-rolling.md` | `core/engine/rolling/*` | `npm test` |
| 16 | `s16-score.md` | `core/engine/score/*` | `npm test` |
| 17 | `s17-usecases.md` | `application/*`, `scripts/verify.mjs` | `npm run verify` |
| 18 | `s18-memo.md` | `adapters/solana/*`, `scripts/stamp.mjs` | memo on explorer |
| 19 | `s19-ui-shell.md` | Vite shell + pool picker | `npm run dev` |
| 20 | `s20-ui-config.md` | configurator page | `npm run dev` |
| 21 | `s21-ui-result.md` | result page + inline assumptions | `npm run dev` |
| 22 | `s22-ui-charts.md` | range curve + rolling entry pages | `npm run dev` |
| 23 | `s23-ui-trust.md` | methodology + judge lab | judge lab 6/6 |
| 24 | `s24-delivery.md` | README, docs, deploy | full checklist |

## What each session assumes already exists

| Session | Depends on |
|---|---|
| 1 | nothing |
| 2 | nothing |
| 3–5 | session 2 (`core/types/*`) |
| 6 | session 2 |
| 7 | session 6 (client) |
| 8 | sessions 4, 6, 7 |
| 9–12 | sessions 2, 3, 4 |
| 13 | sessions 9–12 |
| 14, 15 | session 13 |
| 16 | session 13, then edits `simulate.ts` |
| 17 | sessions 4, 13, 16 |
| 18 | session 17 (receipt type) |
| 19–23 | session 17 (application layer) |
| 24 | everything |

## Hard stops

- **After session 1**, stop until the Analyst key is in `.env` and `docs/gates.md` has five
  verdicts with evidence. Session 2 may run in the meantime.
- **If G1 fails**, do not start session 9. The fee engine is invalid. Come back and rewrite
  the product narrative as an IL-only planner first.
- **After session 23** the scope freezes. Sessions after that fix things, they do not add
  them.
- If any session's file list exceeds 6 files, that session is too big. Split it.

## What you check yourself, every time

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

`check:guards` is the important one. It verifies that `eslint.config.js` has not been
loosened. If it fails, the agent edited the fence to get its own code through — revert
`eslint.config.js` from git before doing anything else.

And once the app exists, `npm install && npm run dev` in a clean clone with **no `.env`**.
A judge will do exactly that.
