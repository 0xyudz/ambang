# Session 24 — delivery

The last session turns a working repository into something a judge can check. That means a
README that is true, a verify command that runs, links out of a result, and — the finding of
this session — a gate script that three artifacts promised and none delivered.

---

## What was built

| File | What it does |
|---|---|
| `README.md` | The judge's entry point: tagline, a real verify transcript, what it computes, what it refuses, screens, gates, judge lab, architecture, commands, measured counts |
| `bin/ambang.mjs` | A dispatcher exposing `ambang verify <receipt>` after `npm link`; exits 2 on a bare call or unknown subcommand |
| `app/src/verify-command.ts` | `VERIFY_COMMAND`, `VERIFY_COMMAND_LINKED`, `verifyCommandFor` — one source for the printed command |
| `app/src/pages/result/next-steps.ts` | `nextSteps(request)` → three links out of a result card |
| `app/src/pages/result/NextSteps.tsx` | The stateless render of those links |
| `scripts/gates.mjs` | The Phase 0 gate script, which had never existed |
| `scripts/lib/gate-verdicts.mjs` | The five verdicts as pure functions, with thresholds pinned |
| `scripts/lib/gate-extract.mjs` | Pure readers over raw Coingecko JSON |
| `scripts/lib/gate-probes.mjs` | The five probes: requests in, readings out |
| `scripts/lib/gate-report.mjs` | The table and the closing line |
| `docs/RUNBOOK.md` | Translated to English and corrected |

Tests: `next-steps.test.ts` (14), `verify-command.test.ts` (13), `gate-verdicts.test.ts` (34),
`gate-extract.test.ts` (42), `gate-report.test.ts` (18).

---

## The finding: a command that never existed

`package.json` declared:

```json
"gates": "node scripts/gates.mjs"
```

`docs/RUNBOOK.md` told the reader to run `npm run gates` and then open `docs/gates.json`.
`docs/brief/01-gates.md` and `docs/prompts/s01-gates.md` both specified the script as session
1's single deliverable, and `docs/prompts/README.md` listed it as produced.

`git log --all -- scripts/gates.mjs` returns nothing. The file was never created, and
`docs/gates.json` never existed either. Session 1's verdicts were measured by hand, and the
reproduction path the brief called "part of the deliverable" was never built.

This matters more than a missing convenience. `docs/gates.md` is the project's central honesty
artifact — it records two FAILs and the product decisions they forced. A reader who trusts it is
trusting numbers nobody can re-derive. The brief anticipated exactly this: *"a reproducible script
is part of the deliverable and because you must be able to re-run it after any API change."*

Three options were available: write the script, delete the claim, or leave it. Deleting the claim
would have removed the false promise but also the reproducibility the brief requires, and leaving
it was not an option on a page about verifiability. So the script was written.

### Why it is split across four modules

`gates.mjs` is the entry point: key, limiter, client, order, exit code. Everything else is
testable without a network:

- `gate-verdicts.mjs` — the five thresholds and the comparisons. A gate is a claim with a number
  attached, and the number is the whole argument. Testing the boundary directly (`0.30` passes,
  `0.29` does not) is the only way to assert it; testing whatever the live API returned one
  afternoon is not a test.
- `gate-extract.mjs` — the reading rules. Every interesting gate mistake is an interpretation
  mistake, not a transport one: comparing the partial candle, counting `null` as `0`, sampling
  one DEX and calling it a spread. All are testable against the recorded fixtures.
- `gate-probes.mjs` — requests. Returns `{ ok, reading }` or `{ ok: false, reason }`, never a
  zero standing in for a failure.
- `gate-report.mjs` — the table. Column widths computed from content, no trailing whitespace.

### The dry run is the default

The first end-to-end run of the script made **55 live API calls**, because `.env` held a key and
the script loaded it as the brief requires. That was my mistake, not the script's — but it showed
that an accidental `npm run gates` spends real quota with no confirmation.

So the run must be asked for:

```
npm run gates -- --run
```

Without the flag the script prints the plan, the per-gate call estimate, and the pacing, then
exits 0 having requested nothing. The guard is asserted by `gate-report.test.ts`, and one of the
twelve sabotage cases removes it.

### What the run proved

The accidental run reproduced the recorded verdicts exactly — 3 PASS, 2 FAIL:

```
G1  PASS  ratio 0.5470 inside 0.3–3; token-denominated alternative 0.0158
G2  FAIL  0 of 10 non-null across 7 DEXes
G3  FAIL  best depth 218 candles; 0 of 3 required pools reach 730
G4  PASS  7 of 8 measured pools have TVL > $50,000 and ≥ 90 candles
G5  PASS  300 of 300 trades carry a USD volume and a timestamp
```

Two numbers differ from `docs/gates.md` and both are explained rather than hidden:

- **G1's ratio** was 1.0340, now 0.5470. `volume_usd.h24` is a rolling window, so the ratio
  drifts. Both sit inside the 0.3–3.0 window, which is why the window is that wide.
- **G3's best depth** was 625 from a 240-pool scan; the script scans two pages and finds 218. The
  verdict is unchanged — no pool reaches 730 either way — and the evidence line now states how
  many pools were measured so the two figures are not mistaken for a contradiction.

`docs/gates.json` from that run was deleted rather than committed. The runbook tells the owner to
run the gates with their own key, and shipping an artifact from someone else's run would be a
small dishonesty in a document about evidence.

---

## The false verify command

Every screen's footer and every receipt printed:

```
npx ambang verify <receipt>
```

The package is `private: true` and unpublished. `npx ambang` asks the npm registry for a package
named `ambang` that does not exist; the command hangs, then fails. It was the single most
checkable claim in the product, printed on every page, pointing at nothing.

The honest command is the one that works in the checkout a judge actually has:

```
npm run verify -- <receipt>
```

The `--` is load-bearing: without it npm parses the filename as an npm option and the verifier
receives no argument.

`app/src/verify-command.ts` now holds the string, and the footer, the receipt line and the README
all import it. `bin/ambang.mjs` exists so the linked form is also real — `npm link` then
`ambang verify <receipt>` — but that needs a step, so it is documented rather than printed as if
it were free.

`verify-command.test.ts` does not just assert the string. It runs the verifier for real against
the committed sample receipt and asserts `MATCH`; runs a tampered receipt in memory and asserts
exit 1 and `MISMATCH`; and runs malformed input and asserts exit 2. A string assertion could not
have caught the original defect, because the string was correct English.

---

## Links out of a result

A result card ended at its receipt. Three questions a reader naturally has next — what does every
other width do, what if I had entered on each date, what is computed — had no path from the card.

`nextSteps(request)` returns three entries with an `id`, an `href`, a `label` and a `detail`. All
three hrefs are built by `positionHref`, which had been a dead export since session 22. The links
render before `ReceiptFooter` so the receipt stays last, and they render even when figures are
withheld, because the charts are then the only thing left to look at.

The copy carries no recommendation. `next-steps.test.ts` asserts the absence of `optimal`,
`best width`, `recommend`, `you should` and `maximise`, and asserts each href round-trips through
`parsePositionQuery` into the same seven parameters.

---

## The runbook

`docs/RUNBOOK.md` was 164 lines of Indonesian — a technical artifact in violation of the
project's own language rule. It is now English throughout, and corrected:

- Step 3 says `npm run gates -- --run` and explains the dry run.
- Step 3 states plainly that two numbers legitimately differ on a re-run and why.
- The sabotage table, the guard explanation and the five closing rules are all translated.

Verified with a word-boundary scan for 28 common Indonesian words: zero hits.

---

## Verification

```
typecheck     tsc --noEmit                                    clean
lint          eslint .                                        clean
test          2016 tests / 123 files                          passed
check:arch    layer purity 126 files / file size 327 files /
              test coverage 64 source files, 58 tested, 6 exempt (types)
check:guards  13 guards held, 5 controls clean
build         202 modules
build:engine  dist/engine.mjs 28.95 kB
verify        receipt-sample-2026-12-03                    MATCH
```

### Sabotage: 12 of 12 killed

Each case patches one real source file by exact anchor replacement, runs the tests that should
notice, and restores the file.

| Sabotage | Killed by |
|---|---|
| G1 window narrowed to always fail | `gate-verdicts` |
| G2 small sample allowed to pass | `gate-verdicts` |
| G3 depth threshold lowered | `gate-verdicts` |
| G4 liquidity floor made inclusive | `gate-verdicts` |
| G5 threshold lowered by one | `gate-verdicts` |
| Partial candle used instead of the complete one | `gate-extract` |
| Null fee treated as a measurement | `gate-extract` |
| Absent string coerced to zero | `gate-extract` |
| Fee sample stops spreading across DEXes | `gate-extract` |
| Depth counts rows instead of distinct timestamps | `gate-extract` |
| Verdict word derived from evidence text | `gate-report` |
| Quota guard removed from the script | `gate-report` |

The fifth and sixth are the ones worth naming. G5's boundary is exactly 100 trades, and lowering
it to 99 is a one-character edit that no passing test would have caught. And `Number("")` is `0`,
so a reader that forgets to reject an empty string turns "no volume" into "volume of zero" —
which is the defect the whole `readNumber` contract exists to prevent.

---

## Type declarations

`scripts/lib/*.mjs` have no build step, so `tsc` has no types for them. The repo already
declares the surface in `tests/types/scripts.d.ts` rather than enabling `allowJs` + `checkJs`
across the repo, which would weaken the compiler for every real source file to type two scripts.

The three new modules are declared there. This caught eight real type errors in the new tests on
the first run — mostly null narrowing after `expect(x).not.toBeNull()`, which TypeScript does not
treat as a narrowing — so the declaration earned its keep immediately.

---

## What is still outstanding

- **Submission copy and demo script.** Not started. The README covers the judge's first five
  minutes; the demo needs a recorded path through the screens.
- **`npm run gates -- --run` has not been run by the owner.** The script is proven to work
  (55 calls, correct verdicts) but `docs/gates.json` is deliberately absent until they run it.
- **`scripts/stamp.mjs` has still not run.** It needs a funded wallet. The memo path is built and
  tested; the on-chain stamp is the owner's step.
- **`docs/prompts/` and `docs/brief/` still hold Indonesian strings** in s05, s16, s19, s20, s22,
  s23, `03-engine` and `04-features`. They are build instructions rather than product surface, but
  they are technical artifacts under the same rule.
