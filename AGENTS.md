# Ambang — agent rules

Source of truth: `docs/brief/`. Read ONLY the file for the current phase.
Do not read the whole brief folder at once.

| Phase | Read |
|---|---|
| 0 gates | `docs/brief/00-mission.md` + `docs/brief/01-gates.md` |
| 1 scaffold + snapshot | `docs/brief/00-mission.md` + `docs/brief/02-architecture.md` |
| 2 engine | `docs/brief/02-architecture.md` + `docs/brief/03-engine.md` |
| 3 UI | `docs/brief/04-features.md` |
| 4 verify + delivery | `docs/brief/05-delivery.md` |

## Language
- Product surface (name, tagline, UI labels, user-facing copy): **English**.
  Changed from Indonesian on 2026-12-04 by product decision, so a judge who does
  not read Indonesian can evaluate the entry. Numbers use `en-US` separators.
- All technical artifacts (code, identifiers, comments, commit messages,
  README, docs, prompts, test names): English.
- Never mix: no Indonesian strings in the UI, no Indonesian identifiers in code.
- The wordmark **Ambang** and the CLI `npx ambang` keep their Indonesian names:
  they are proper nouns, not translated copy.

## Never
- Never call the Coingecko API from browser code. `pro-api` sends no CORS
  headers and the key would leak. All API calls happen in `scripts/`.
- Never commit an API key. Use `.env`; ship `.env.example`.
- Never use `Date.now()` or `Math.random()` inside `core/`. Inject time and IDs.
- Never add token-level Buy/Watch/Avoid verdicts or token quality scores.
  Verdicts and scores apply to the POSITION and the RANGE only.
- Never create `utils.ts`, `helpers.ts`, `misc.ts`, `common.ts`, `shared.ts`.
- Never guess an endpoint path or parameter. Confirm it via the
  `coingecko-docs` MCP and paste the doc URL in a comment above the call.
- Never substitute a plausible number when a call fails. Throw, or render
  "—" with a reason.
- Never present a single fee figure without the TVL sensitivity band.
- Never build more than the current session's scope. Stop and report.

## Always
- TypeScript strict. One primary named export per file. No default exports.
- Max 150 lines/file, 40 lines/function, 4 params, complexity 8, depth 3.
- Dependencies point downward only: `app` → `application` → `adapters` → `core`.
  `core/` imports nothing outside `core/`.
- Every `core/` file has a matching test in `tests/unit/`.
- Run `npm run lint` after every file you create.
- Before saying "done": run
  `npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards; npm run check:pins`
  and paste the FULL output. Do not summarize it. (`npm test` runs `check:pins` first, and
  `check:guards` runs it too, so a pin edit fails three ways rather than none.)
- Never edit `eslint.config.js`, `tsconfig.json`, or `scripts/check-*.mjs` to make your code
  pass. Those files are the fence, not the obstacle. If a limit blocks you, the correct
  response is to split the file, not to raise the limit.

## Session protocol
1. State which brief files you read.
2. List the files you will create BEFORE creating them.
3. Wait for confirmation if the list exceeds 6 files.
4. Create files one at a time. Run lint after each.
5. Report: files created, lint output, typecheck output, test output,
   and anything you could not do.

## Current phase
Phase 0 — gates only. Do not write engine code until `docs/gates.md`
contains five verdicts with evidence.
