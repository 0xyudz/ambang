# Runbook — from zero to a passing gate

Follow these in order. Every step has a command you can run and a result you should see.
Do not continue if the result is not what is described.

All commands run in PowerShell, from `D:\Hackathon Project\ambang`.

---

## Step 0 — Fill in the API key

The file `.env` was created with an empty `COINGECKO_API_KEY=`. Open it and fill it in:

```
COINGECKO_API_KEY=CG-xxxxxxxxxxxxxxxxxxxxxxxx
```

No quotes, no space after the `=`.

Verify that the key is readable and that the file cannot be committed:

```powershell
cd "D:\Hackathon Project\ambang"
node -e "process.loadEnvFile('.env'); const k = process.env.COINGECKO_API_KEY; console.log('key length:', k.length); console.log('prefix:', k.slice(0,3))"
git check-ignore -v .env
```

Expected: `key length: <length>` (not 0), and `.gitignore:4:.env  .env`.

If the length is 0, the key was not saved. If `git check-ignore` prints nothing, **stop** —
never run `git add -A` before that check is right.

---

## Step 1 — Install the official Coingecko resources

Two things, both from the official documentation:

**1a. Agent Skill** — teaches the agent to read the live docs every time, so endpoints and
parameters are always current.

```powershell
npm install -g skills
npx skills add coingecko/skills -g -y
```

**1b. MCP docs server** — so the agent can search the documentation instead of guessing.

The repository already has an `opencode.jsonc` that registers only the docs server. The reason
is written in that file: every API call happens in `scripts/`, so a data server is not needed
and would only consume context.

If `opencode` is not recognised in your terminal, add it to PATH first. The binary is usually in
`~\.bun\bin` or `%APPDATA%\npm`. Then:

```powershell
opencode mcp list
```

If the status is `needs authentication`, open opencode, run `/mcps`, select `coingecko-docs`,
and log in.

Verify the MCP server is live: inside opencode, ask `"find the docs for the pool ohlcv
endpoint"`. If the agent quotes `docs.coingecko.com/reference/pool-ohlcv-contract-address`, the
MCP server is working.

---

## Step 2 — Session 1: the gate script

Open a **new** session in opencode, working directory `D:\Hackathon Project\ambang`.

Paste, in order:

1. The contents of `docs/prompts/PRELUDE.md`
2. The contents of `docs/prompts/s01-gates.md`

The agent will announce its file list before creating anything. The correct list is **one file**,
`scripts/gates.mjs`. If it names more than one file, stop it and ask why.

When it finishes, the agent must paste the raw output of `npm run lint`. Not a summary.

Verify it yourself:

```powershell
npm run lint
```

Expected: `exit 0`.

---

## Step 3 — Run the gates (you, not the agent)

```powershell
npm run gates -- --run
```

The `--run` flag is required. Without it the script is a dry run: it prints the plan and the
call budget and requests nothing. That default exists because a key in `.env` means every
accidental invocation spends real quota.

Read the output. What you are looking for:

| Gate | What decides a pass | Measured 2 Dec 2026 |
|---|---|---|
| G1 | `ratio` between 0.3 and 3.0 — OHLCV volume really is USD | **PASS**, ratio 1.0340 |
| G2 | at least 5 of 10 pools have a non-null `pool_fee_percentage` | **FAIL**, 0 of 12 pools across 7 DEXes |
| G3 | at least 3 pools have ≥730 daily candles | **FAIL**, deepest 625 candles |
| G4 | at least 3 tokenized-stock pools with TVL >$50k and ≥90 days | **PASS**, 20 pools |
| G5 | at least 100 trades in 30 days | **PASS**, 300 trades |

`docs/gates.json` will contain every raw number. That is evidence, not a summary.

All five gates have been run, and the verdicts are in `docs/gates.md`. `scripts/gates.mjs`
exists so they can be re-run after any API change — but if a re-run disagrees with the table
above, that is a finding, not a reason to change the criterion.

Two numbers in a re-run will legitimately differ from the recorded ones, and neither changes a
verdict:

- **G1's ratio** moves because `volume_usd.h24` is a rolling window. The recorded run measured
  1.0340; a later run measured 0.5470. Both are inside the window, which is the whole point of
  the window being wide.
- **G3's best depth** depends on how many pools were scanned. The recorded run scanned 240 pools
  to find a 625-candle maximum; the script scans two pages. The evidence line states how many
  pools it measured, so the two numbers are not in conflict — they are different samples, and
  neither reaches 730.

**Stop here if G1 fails.** The fee engine is not valid, and the whole product narrative must be
rewritten as an IL-only planner before session 9. Do not skip this — G1 is the only gate that
changes the product category. G1 passed.

---

## Step 4 — `docs/gates.md` is already written

It is done, with concrete numbers and exact URLs. All you need to do is read it and make sure you
agree with the two design consequences:

- **G2 failed** → the fee tier is not an API measurement but a pre-filled, editable input. Every
  fee figure names its source: `from the venue's typical tier` or `from your input`. Never
  `from the API`.
- **G3 failed** → the analysis window is about six months, not multi-year. Every "5-year" or
  "multi-regime" claim is deleted. `lookbackDays` maxes out at 730 in config, and is almost
  always capped much lower by `availableDays`.

If a gate fails, write it down as it is. On this track, admitting a limit raises credibility;
hiding one destroys it.

---

## Step 5 — Session 2: scaffold + architecture guards

Paste `PRELUDE.md`, then `docs/prompts/s02-scaffold.md`.

The result is nine files: `config/config.json`, `config/load-config.ts`, six files under
`core/types/`, and `scripts/check-arch.mjs`.

This is the session that enforces **clean code** mechanically rather than by good intentions:

```powershell
npm run check:arch
```

Expected: a pass with output like `core files: 0, tested: 0, exempt: 6`.

---

## Step 6 — Sessions 3 to 16: the engine

One session per module, in the order given by `docs/prompts/README.md`. Do not combine them, do
not skip any.

Every session ends with:

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards; npm run check:pins
```

All six must be green before continuing. If one is red, fix it first - do not carry debt into
the next session.

`npm test` now runs `npm run check:pins` first, as a `pretest` step, and
`npm run check:guards` runs the same check inside its own output. So a pin edit fails three
ways rather than zero: `check:pins` directly, `check:guards`, and `npm test`. The standalone
`check:pins` is kept in the battery because a failure is easiest to read on its own.

A red `check:guards` is the most serious alarm: it means the agent loosened `eslint.config.js`
so its own code would pass. Check `git diff eslint.config.js` before doing anything else.

---

## How clean code is enforced (and how to check it yourself)

This is not merely a convention. There are five layers of enforcement:

| Layer | What it catches | Command |
|---|---|---|
| `eslint.config.js` | files >150 lines, functions >40 lines, >4 parameters, complexity >8, depth >3, forbidden imports | `npm run lint` |
| `scripts/check-arch.mjs` | cross-layer imports, oversized files, `core/` files without a test | `npm run check:arch` |
| `scripts/check-guards.mjs` | **the configuration itself** - proving the fences have not been loosened, plus the legacy pin set | `npm run check:guards` |
| `scripts/check-pins.mjs` | the committed legacy pin set is the reviewed one (P4) | `npm run check:pins` |
| `tsconfig.json` | `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` | `npm run typecheck` |
| Tests | behaviour that is wrong | `npm run test` |

### Why `check:guards` exists

`npm run lint` proves your code obeys the rules. `check:guards` proves **the rules still exist
and still bite**. Those are two different claims.

An agent that gets stuck can edit `eslint.config.js` — raise `maxParams: 4` to `9`, downgrade
`max-lines` from `error` to `warn`, or delete the `core/` block entirely. After that, every
`npm run lint` is still green and the architecture rots without a single signal.

`check:guards` closes that gap. It runs 13 snippets that **must** be rejected, each demanding a
specific rule ID, plus 5 positive controls that **must** pass. It also runs the legacy pin
check (`pins-frozen`), because that check was previously a standalone script nothing on the
routine path called - a guard that only runs when someone remembers is not a guard.

What I proved myself, by sabotaging the configuration:

| Sabotage | Result |
|---|---|
| `max-lines` error → warn | `OPEN limit-max-lines — max-lines is not firing` |
| Rule name changed to one that does not exist | `OPEN — eslint.config.js could not be loaded` |
| Remove the `Date.now` rule in `core/` | `OPEN core-no-clock — no-restricted-properties is not firing` |
| `maxParams` 4 → 9 | `OPEN limit-max-params — max-params is not firing` |
| Delete the entire `core/` block | `OPEN core-no-node-imports — no-restricted-imports is not firing` |

All five exit 1 without a stack trace. A guard that is always green proves nothing; these are
proven able to fail.

It costs 3.7 seconds to run. I use the ESLint Node API rather than spawning the CLI, because a
spawn costs ~5 seconds per call and would make this suite take 90 seconds — slow enough that
people stop running it.

### Running everything

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards; npm run check:pins
```

All six must be green before continuing to the next session. `npm test` also runs
`check:pins` as a `pretest` step, so the battery above is belt-and-braces rather than the
only line of defence.

If `check:guards` is red, **do not write more code**. Restore `eslint.config.js` to the last
committed version:

```powershell
git diff eslint.config.js
git checkout -- eslint.config.js
npm run check:guards
```

---

## What you must not skip

1. **Do not run `npm run gates -- --run` through the agent.** The key is in your `.env`, and the
   G1 decision is yours.
2. **Do not `git add -A` before `git check-ignore .env` is proven.** One leaked key disqualifies
   the submission.
3. **Do not start session 9 before `docs/gates.md` has all five verdicts.**
4. **Do not accept "all tests pass" without raw output.** Always ask for the full output.
5. **Do not let a session exceed 6 files.** If the list is longer, the session is too big — split
   it.
