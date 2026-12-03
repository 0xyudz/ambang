# Language policy

Decided 2026-12-04, superseding the Indonesian-surface rule in the original brief.

## The rule

| Surface | Language |
|---|---|
| Product UI: tagline, labels, buttons, empty states, warnings, chart axes | **English** |
| Number formatting | **`en-US`** — `$1,234.56`, `0.25%` |
| Code, identifiers, comments, test names, commits, docs, prompts | **English** |
| The wordmark | **Ambang** — a proper noun, not translated |
| The memo prefix | `ambang:v1` — a wire format, not copy |

Nothing is mixed. There is no Indonesian string in the UI and no Indonesian
identifier in the code.

## Why it changed

The track is judged by an international panel through a written submission. An
Indonesian-only surface forces every judge to evaluate the product through a
translation they did not ask for, and the entry's strongest claim — that the
numbers can be checked — is exactly the claim a judge cannot check if they cannot
read the screen. English removes that tax at no cost to the product's identity:
the name, the metaphor and the CLI stay Indonesian.

## What stayed Indonesian, and why

- **The name.** `Ambang` means *threshold*, and the whole product vocabulary is
  built on it: the range bounds are thresholds, the break-even point is a
  threshold, the health bands sit around a threshold. Translating the name would
  delete the metaphor and leave a generic range calculator.
- **The CLI.** `npm run verify -- <receipt>` is the artifact a judge copies out
  of the README. It is a command, not copy. (`ambang verify <receipt>` also works
  after `npm link`; the npm-script form is the one printed, because the package is
  private and unpublished so an `npx` invocation would ask the registry for a
  package that is not there.)

## How the split is enforced

- `core/format/usd.ts` pins `DISPLAY_LOCALE = "en-US"` and is the only place a
  locale appears. A formatter that inherited the machine locale would render
  `$1.234,56` on a judge's machine while the screenshot shows `$1,234.56`, and
  the test would still pass on the author's machine.
- `tests/unit/format/usd.test.ts` and `pct.test.ts` assert exact strings, so a
  locale regression fails loudly rather than looking plausible.
- `tests/unit/app/pool-row.test.tsx` asserts the rendered English copy and the
  em dash with its reason, so a missing value cannot quietly become `0`.
- `core/format/assumptions.ts` builds the sentence that travels with every
  figure. It is English, and it is built in `core/` so the UI has nothing to
  invent and no way to drop the caveat.

## The rename that came with it

`nota` was the Indonesian word for the simulation receipt. With the surface in
English, the artifact is now `receipt` everywhere: `buildReceipt`, the `Receipt`
type, `build-receipt.ts`, `tests/fixtures/receipt-sample.json`, the verifier's
output, and the memo sample id. `ReceiptRef` stays the two-field structural
slice the Solana adapter takes, because `adapters/` may not import
`application/`.

The on-chain memo format did not change: `ambang:v1:<resultId>:<resultHash>`.
The prefix is a wire format, not copy, and changing it would invalidate any
receipt already stamped.
