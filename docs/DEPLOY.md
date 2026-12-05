# Deploy — from a local build to a public URL

Written for this repository, in the order the steps have to happen. Every step says what you
should see, so a step that silently failed is visible before the next one compounds it.

All commands run in PowerShell from `D:\Hackathon Project\ambang`.

Two things are **already done** in the repository, so do not redo them:

- `vite.config.ts` copies `data/` into `dist/data` on every build (`copySnapshots()`), so the
  committed snapshots ship with the bundle. Without it the deployed site would have no data.
- `vercel.json` sets `buildCommand`, `outputDirectory`, `framework`, and a `Cache-Control` on
  `/data/*` so a re-recorded snapshot is not served stale.

---

## Step 0 — Prove the build works locally with no `.env`

This is the claim the deployed site will be judged on: **no environment variables, no API key,
no network.** Prove it before deploying, because a deploy hides the difference.

```powershell
Rename-Item .env .env.off
npm run build
npm run preview
```

Open <http://localhost:4173> and click through all seven routes. Then:

```powershell
Rename-Item .env.off .env
```

Expected: 202 modules transformed, `dist/data/` contains `index.json` plus three snapshot
files, and every screen renders. If any screen is empty, the failure is in the bundle, not in
Vercel — fix it here.

The seven routes, and what each must show:

| Route | Must show |
|---|---|
| `#/pools` | Three pools, each with a history length and a fee-tier provenance |
| `#/size` | Live absolute bounds around the entry price |
| `#/result` | Verdict, figures with their assumptions, receipt |
| `#/stability` | The period profile, every point numbered, the narrowest surviving width in the headline |
| `#/rolling` | A histogram over the entry dates |
| `#/methodology` | Formulas, assumptions, refusals, scanned counts |
| `#/judge-lab` | Six rows, all green after one click |

---

## Step 1 — Create the public repository

There is no `git remote` yet. Create an empty public repo on GitHub (no README, no
`.gitignore`, no licence — this repo already has all three) and then:

```powershell
git remote add origin https://github.com/<you>/ambang.git
git branch -M main
git push -u origin main
```

Expected: `git remote -v` lists `origin`, and the push succeeds.

**Before the first push**, prove no key can travel:

```powershell
git check-ignore -v .env
git log --all --oneline -- .env
git grep -I -n "CG-" $(git rev-list --all) -- . 2>$null
```

- The first command must print `.gitignore:4:.env  .env`.
- The second must print nothing at all — `.env` has never been tracked.
- The third must print **only** two strings, and nothing else:
  - `CG-xxxxxxxxxxxxxxxxxxxxxxxx` from `docs/RUNBOOK.md`, which is the placeholder
  - `CG-test-key-value` from `tests/integration/adapters/client.test.ts`, which is a fake
    the client test asserts is redacted before it can reach a log

  A real key is 30+ characters of mixed case. If the third command prints anything that is not
  one of those two strings, **stop** and rotate the key before pushing.

A force-push does not remove a blob from GitHub's history. One leaked key disqualifies the
submission, so this check is not optional and not repeatable after the fact.

---

## Step 2 — Deploy to Vercel

```powershell
npm i -g vercel
vercel login
vercel --prod
```

Answer the prompts as follows:

| Prompt | Answer | Why |
|---|---|---|
| Set up and deploy? | `y` | |
| Which scope? | your personal account | |
| Link to existing project? | `n` | first deploy |
| Project name? | `ambang` | becomes the subdomain |
| Directory | `.` | `vercel.json` is at the root |
| Override settings? | `n` | `vercel.json` already sets build command, output and framework |

Expected: a build log ending in `Build Completed`, then a `Production: https://…` URL.

**Do not add any environment variable in the Vercel dashboard.** The site has to work without
one — that is the point of the committed snapshots. If you find yourself adding
`COINGECKO_API_KEY` to make the deploy work, something has regressed: `app/` must never import
`adapters/coingecko/`, and `npm run check:guards` fails the build if it does.

---

## Step 3 — Verify the live URL

Open the deployed URL and repeat the seven-route table from Step 0. Then check the two things a
deploy can break and a local build cannot:

```powershell
# 1. The data files are actually served
(Invoke-WebRequest "https://<your-url>/data/index.json").StatusCode   # expect 200

# 2. They are not cached forever
(Invoke-WebRequest "https://<your-url>/data/index.json").Headers["Cache-Control"]
# expect: public, max-age=0, must-revalidate
```

If `/data/index.json` returns 404, the `copySnapshots()` plugin did not run. Check that the
Vercel build command is `npm run build` and not `vite build` — the plugin is registered in
`vite.config.ts`, so both should work, but `npm run build` is what was tested.

If `/data/index.json` returns the HTML shell instead of JSON, a catch-all rewrite is
intercepting it. `vercel.json` deliberately has **no** SPA rewrite: every route is a hash route
(`#/pools`), so the server only ever serves `/index.html` and the static assets. A rewrite
would break `/data/`.

---

## Step 4 — Re-capture the screenshots from the live URL

The screenshots in `docs/screenshots/` were captured from `http://localhost:4173`. The
submission must show the **deployed** app, so re-run the capture against the live URL.

```powershell
npm run screenshots -- https://<your-url> docs/screenshots
```

`scripts/capture-screenshots.mjs` is a Playwright driver: it visits each route at 1280×1000
with `deviceScaleFactor: 2`, waits for `networkidle`, clicks the judge-lab button and waits for
the six checks to finish, then writes full-page PNGs. Playwright is **not** a project
dependency — it is resolved at runtime from the npx cache, because nothing in the product needs
a 300 MB browser and a judge's `npm install` should not download one. If it is missing, the
script prints the command that fixes it and exits `2` rather than throwing.

The eight files it writes are the ones `README.md` embeds — the names must stay:

```
01-pools.png  02-configurator.png  03-result.png  04-stability.png
05-rolling.png  06-methodology.png  07-judge-lab.png  08-wrapper-basis.png
```

The stability capture waits on `svg.profile` and a printed `.profile__value` rather than a
timeout, because the grid is computed row by row in the browser: photographing it early captures
the progress line, and a screenshot of a loading state in a README is a screenshot of nothing.
Waiting for one printed share means the capture is of a drawn line rather than an empty frame.

The wrapper-basis capture uses a **different pool** — Micron, not the SOL/USDC pair the other
seven use. SOL has no wrapper market, so its card correctly renders that panel as "not
measured"; a judge looking only at `03-result.png` would conclude the feature does not exist.
The eighth capture waits on `.basis-panel__row` for the same reason as the stability wait: the
panel heading renders in every state, including the one where the scan has not arrived.

Then confirm the judge lab row is green in the captured image. A screenshot of a red judge lab
is worse than no screenshot.

---

## Step 5 — Stamp one receipt on-chain

This is the last definition-of-done item that no one else can do for you: it spends money.

```powershell
npm run build:engine
npm run verify -- tests/fixtures/receipt-sample.json    # must print MATCH
npm run stamp
```

`scripts/stamp.mjs` writes `ambang:v1:<resultId>:<resultHash>` as a single Solana memo
transaction, signed by `MEMO_SIGNER_SECRET_KEY` from `.env`. It holds no user funds.

Expected: a transaction signature, and a memo visible on any explorer. Paste the signature into
the submission; it is the evidence that the receipt is not only reproducible but published.

Do **not** run this with a wallet that holds value. The key only ever needs to pay one memo fee.

---

## Step 6 — Run the gates yourself

```powershell
npm run gates -- --run
```

`npm run gates` without `--run` is a **dry run**: it prints what it would measure and exits `0`
without touching the API. The `--run` flag is what makes ~55 live calls.

Expected: exit code `0` and `docs/gates.json` written. Commit that file — it is the evidence
file the methodology page's gate table cites. If it exits `1`, a gate measured and failed: fix
the finding or state the limitation, never delete the file. Exit `2` means unmeasurable (no
key, no network) and is not a pass.

---

## Step 7 — The video

Three minutes, five beats. Record it against the **deployed** URL, not localhost, so the
address bar is part of the evidence.

| Beat | Length | Content |
|---|---|---|
| The problem | 20s | APR is a past number on someone else's range, over a period they picked |
| The tool | 90s | Pick a pool → set a width → read the bounds → run it → read the card |
| The insight | 40s | The stability profile: the width axis is monotone on every pool, so the period became the axis — and one pool has no width that survives every period |
| The proof | 40s | The judge lab, then the verifier on a terminal |
| Close | 10s | The one-liner and the repo link |

Upload it somewhere publicly viewable and put the link in the submission.

---

## What is still not done, and why

These are open on purpose. Each one has an owner, and none of them is blocked by code.

| Item | Owner | Note |
|---|---|---|
| `LICENSE` | you | Deliberately skipped. If you add one, use MIT with your name and 2026, and it must not contradict the attribution terms |
| Public GitHub repo | you | Step 1 |
| Vercel deploy | you | Step 2 — `vercel.json` is written and tested locally |
| Screenshots from the live URL | you | Step 4 — the local set exists as a placeholder |
| On-chain memo | you | Step 5 — needs a funded signer |
| `docs/gates.json` | you | Step 6 — the evidence must be your own run, not one made while testing the gate script |
| Three-minute video | you | Step 7 |
| Submission form | you | Before 15 Dec 2026, 23:59 UTC |

The one thing that must **not** be on this list when you submit is a claim the repository
cannot back. If a step above fails, the honest move is to state the limitation in the README —
on this track, an admitted limit raises credibility and a discovered overclaim ends the entry.
