# Session 21 — The result page

## What shipped

The screen the judges will look at longest. `#/result?pool=…&date=…&size=…&width=…&lookback=…&fee=…&costs=…`
now runs the simulation in the browser and renders a card whose every number
carries its assumption, in visible text, under the number it belongs to.

```
Ambang ±10%  →  In range
$93.71 – $114.53
Range     centred on the entry price, not today's price · ±10.00% of entry · spot is 30.33% below entry
2 risks: 50% of time outside the range · 3 rebalances

FEE                                                        $520
                                         band $260 – $1,040
Fee       fee tier 0.25% — a typical tier for this venue, not your pool's tier · TVL assumed constant · band $260–$1,040
IL                                                     -$162.75
IL        CLMM model · entry $104.12
NET                                                     +$346.51
Net       including entry/exit cost $2.72 · 3 rebalance · slippage 0.01%
VS HODL                                                 +$490.74
HODL      the same entry composition, held unchanged: no range, no rebalancing, no fees
TIME IN RANGE                                              49.8%
Time      90 daily closes against $93.71–$114.53
COST THRESHOLD                                       15 of 90 days
Threshold |IL| $162.75 + entry/exit $2.72 = $165 · rebalances excluded
EXITS                                                          3
Exits     3 decisions, not days outside the range · each one charged two swap costs

Ambang safe  75.3 / 100  In range
Time in range 17.4/35   Fee covers cost 30/30   Drawdown 13.5/20   Cost ratio 14.4/15
Computed by Ambang from simulation output. Not a Coingecko field.

RECEIPT  sha256:161e…  Copy hash  Download receipt
CHECK IT YOURSELF  node scripts/verify.mjs <resultId>.json  Copy command
```

Measured on the committed Raydium snapshot, `$1,000`, ±10%, 90 days, costs on.

## The rule is enforced by a type, not by care

"Every number carries its assumption, visible, not in a tooltip" is a rule that
breaks by **addition** — someone adds a ninth figure and forgets the second line,
and the card looks exactly like one whose figure needs no assumption.

So the figures are data. `resultFigures()` returns `ResultFigure[]` with a
required `assumption: string`; `Figure` requires one; `AssumptionLine` throws on
an empty string. A figure cannot enter the card without a claim attached.

```ts
export type ResultFigure = {
  readonly key: string;
  readonly label: string;
  readonly value: FigureValue;
  /** Required: a figure without its assumption is the thing this product forbids. */
  readonly assumption: string;
};
```

`tests/unit/app/result/result-figures.test.ts` asserts the property over a real
`SimulateOutput`, and `result-card-render.test.tsx` asserts it over rendered HTML:
seven figures, seven `<p class="assumption">` blocks, in order, none empty.

## Why the figures can block the card

Three of the seven lines need a number the output does not contain: the slippage
the engine actually charged, re-derived from the snapshot's reserve. When the
reserve is unusable the line cannot be built, and `assumptionLines` returns
`{ ok: false, reason }`.

The card then **withholds the figures** and prints the reason. It does not print
them with three lines missing. A card reading `Fee $520`, `IL -$162`, `Net $346`
with no explanation of where the cost figures came from is the black box this
product replaces. The verdict and the receipt footer still render — the run
happened and is still checkable.

## The range is centred on the entry price, and the card says so

The brief sketches `spot $72.38 -> ambang $65.14-$79.62`, which reads as a range
around spot. It is not: the engine centres the range on the **entry** price — the
close of the first candle in the window — because the question is "given that I
enter here, is this range right?". On the committed snapshot the two differ by
30%, and a range centred on spot would put the entry outside its own bounds.

Bounds that sit 30% above the current price look broken unless the card says which
price they came from. So `rangeAssumption` states it, beside the bounds:

```
Range     centred on the entry price, not today's price · ±10.00% of entry · spot is 30.33% below entry
```

The bounds were also printed twice at first — small under the verdict and again as
the large headline. That reads as two different figures until the reader compares
them digit by digit, so `RangeVerdict` now owns both the bounds and the note, and
renders each once.

## APR is omitted, not estimated

The brief sketches an APR comparison and then says: if the pool's APR cannot be
computed from the snapshot, omit the block entirely and do not estimate it. A
snapshot records candles, a reserve and a volume — no APR. Estimating one from a
trailing window and presenting it as "the pool's APR today" would be a fabricated
figure in the place a judge is most likely to check it. `result-card-render.test.tsx`
asserts the card contains no `APR` or `apy`.

## The link is a contract, written and read in one file

`RunButton` used to build the query itself and the result page parsed it — two
copies of one contract, and a renamed key produces a result page that reports a
missing parameter while both files look correct. Both ends now live in
`result-params.ts`: `resultQuery` / `resultHref` write, `parseResultQuery` reads.

The fee travels as a **fraction**, the unit `SimParams` holds, so the round trip is
`String(feeTier)` and back with no arithmetic in between. The result page reads it
with `readFeeFraction`, not `readField("feeTier", …)`: the latter expects percent
and divides by 100, which would return `0.000025` for `0.0025` — a factor-of-100
error. The smaller hazard behind the same door: routing a fraction through percent
multiplies by 100 and divides back, and that is not exact for every legal tier —
`String(0.0007 * 100)` is `"0.06999999999999999"`. A fee that moved in the last
place hashes differently, and the verifier would call a correct run a mismatch.

## Finding — the result page credited the user with a fee the app pre-filled

Caught by reading the real card, not by a test. The rendered line said:

```
Fee       fee tier 0.25% — from your input
```

Nobody typed it. The configurator pre-fills a Raydium pool's tier from
`config.feeTier.dexDefaults`, the snapshot records `feeTier: null` (Phase 0: 0 of
12 pools across 7 DEXes), and `feeTierUsed` had only two steps — recorded value,
then `user`. The middle step of the chain was missing:

```ts
const recorded = input.snapshot.pool.feeTier;
if (recorded !== null && recorded.value === input.params.feeTier) return recorded;

const typical = typicalTier(input.snapshot.pool.dex, input.config.feeTier);
if (typical !== null && typical.value === input.params.feeTier) return typical;

return { value: input.params.feeTier, source: "user" };
```

This is the same three-step chain `app/src/state/fee-prefill.ts` uses, reached
through `core/fee/typical-tier.ts` because `app/` may not import the Coingecko
adapter. The value comparison is what keeps it safe: a user who overwrites the
pre-fill with a different tier still gets `user`, because the number no longer
matches anything the product supplied. Both directions are pinned in
`assumption-lines.test.ts`.

The card now reads `fee tier 0.25% — a typical tier for this venue, not your
pool's tier`, which is the same claim the pool list and the configurator make.

## Hashing in the browser

The page must rebuild the `resultHash` that `scripts/verify.mjs` rebuilds on a
judge's machine. `Hasher` is a **synchronous** `(input: string) => string` — a
deliberate decision from session 4 — so `crypto.subtle` (async) cannot be used and
widening the type would ripple through the engine, the receipt builder, the
verifier and the whole suite.

So the algorithm is written out once in `core/hash/sha256.ts`, no dependency.
`tests/unit/hash/sha256.test.ts` pins the FIPS 180-2 vectors and then compares
against `node:crypto` across the padding boundaries (55/56/63/64/119/120 bytes),
multi-byte UTF-8 and a long string. An implementation that agreed only on `"abc"`
would pass a vector test and fail that comparison.

`snapshotHashPayload` moved from `adapters/storage/snapshot-reader.ts` to
`core/hash/snapshot-payload.ts`: the reader imports `node:fs`, so every caller
that wanted to check a hash pulled a Node built-in into its import graph. There is
now one definition of "what the hash covers", reachable from the builder, the
reader, the use cases, the browser and the verifier.

## The link's date, not the newest snapshot

A result link that names a pool and a date is evidence: the receipt records both,
and running a newer file would produce a card that is correct about a question nobody
asked. So an exact pair is loaded exactly and never widened — `lookupForRef` turns it
into an `exact` lookup, and the loader does not consult the index at all.

A link that names *nothing* is a different state. The nav links to `#/result` with an
empty query, and that means "the newest snapshot at the product's default position",
which is what `#/curve` and `#/rolling` had always done.

**Session 26 correction.** The first version of this screen refused the bare route
outright, so clicking `Result` in the main nav rendered "This link does not name a
pool and a snapshot date" — a sentence about a link nobody wrote. `#/size` had the
same defect in its own words. Both now fall back through one shared rule; see
`app/src/pages/position/catalogue-lookup.ts` and the session 26 note.

## Files

| File | Claim |
|---|---|
| `ResultPage.tsx` | Route shell: parse the link, load what it means |
| `ResultScreen.tsx` | The states, as a pure function of the load |
| `ResultCard.tsx` | Layout; withholds figures when an assumption cannot be built |
| `RangeVerdict.tsx` | The verdict, the bounds, the centring note, the risks |
| `result-figures.ts` | The seven figures as data, each with a required assumption |
| `figure-list.tsx` / `Figure.tsx` | Render the list; a figure cannot omit its line |
| `FigureValueView.tsx` / `BandDisplay.tsx` / `MissingFigure.tsx` | Three value kinds; the band is never one number |
| `AssumptionLine.tsx` | Visible, muted, refuses an empty string |
| `HealthBreakdown.tsx` | Four bars keyed by `Component.id`, never by position |
| `ReceiptFooter.tsx` | Short hash, full hash, download, verify command |
| `result-params.ts` | The URL contract: writer and reader in one file |
| `useRunSimulation.ts` | The evidence chain: fetch, verify, simulate, receipt |
| `position/useSnapshotLookup.ts` | Which file to load, for all four screens |

Supporting `core/` modules: `core/format/assumption-lines.ts` (the union, the fee
provenance chain, slippage re-derived by calling the engine's own function),
`core/format/summary-lines.ts` (`timeInRange`, `costThreshold`, `netVsHodl`,
`range`, `exitCount`), `core/format/labelled-line.ts` (`LABEL_COLUMN = 10`),
`core/format/price-bounds.ts` (`assertBounds`, `assertPrice`),
`core/verdict/{health-band,risks,component-labels}.ts`.

## Verification

```
lint         eslint .                                     clean
typecheck    tsc --noEmit                                 clean
test         vitest run                                   1355 tests / 82 files passed
check:arch   layer purity 80 files / file size 205 files, largest 322 /
             test coverage 57 source files, 51 tested, 6 exempt (types)
check:guards 13 held, 5 controls clean
build        119 modules
             dist/index.html                 0.55 kB │ gzip:  0.35 kB
             dist/assets/index-DM0qSXTH.css 13.17 kB │ gzip:  2.90 kB
             dist/assets/index-BLpd2-Ms.js 294.12 kB │ gzip: 91.54 kB
             dist/engine.mjs preserved (28668 bytes), dist/data 5 files
```

The fixture `tests/fixtures/receipt-sample.json` was regenerated from a real run
after `Component.id` joined the hashed output: `resultHash` is now
`sha256:9c3774d4673be5d2692c854ee8b588f930d633b9c8b30060b55a2c605d837848`,
health `75.4020290863995 / safe`, component ids
`timeInRange,feeCoversCost,drawdown,costRatio`.

## Sabotage checks

One file per case, backup restored in the same command, markers asserted zero, no
leftover `__bk` files. Every case kills at least one test.

| Sabotage | File | Tests failed |
|---|---|---|
| SHA-256 padding boundary (`+9` → `+8`) | `core/hash/sha256.ts` | **3** |
| Fee band ordering guard removed | `core/format/assumptions.ts` | **2** |
| Risk severity floor removed (`1/3` → `0`) | `core/verdict/risks.ts` | **8** |
| `feeTierUsed` always claims the user typed it | `core/format/assumption-lines.ts` | **2** |
| `readFeeFraction` routed through the percent path | `param-fields.ts` | **7** |
| `netAssumption` always says costs were included | `core/format/assumptions.ts` | **1** |
| Component id mislabelled (`drawdown` → `costRatio`) | `core/engine/score/components.ts` | **1** |
| A figure rendered with no assumption | `result-figures.ts` | **22** |
| `resultQuery` renames a key the reader expects | `result-params.ts` | **2** |
| `BandDisplay` treats a one-value band as usable | `BandDisplay.tsx` | **1** |
| `labelledLine` column changed to 8 | `core/format/labelled-line.ts` | **6** |
| `requestRef` drops the link's date | `position-link.ts` | **2** |

## Browser check — `vite preview`, production bundle

Chromium, 1280×1200, driven through the real UI: pool list → configurator → Run →
result. Zero console errors and zero page errors on the happy paths. (The one 404
in the log is the deliberate missing-snapshot probe below.)

```
pool rows: 3
#fee value: "0.25"
run href:   #/result?pool=3ucNos4…&date=2026-12-02&size=1000&width=10&lookback=90&fee=0.0025&costs=1
verdict:    Ambang ±10% | → | In range
bounds:     $93.71 – $114.53
figures:    7, assumption lines: 7
```

The assumption column's CSS is load-bearing and was read off the production DOM:

```
fontFamily: "JetBrains Mono", SFMono-Regular, Consolas, … , monospace
whiteSpace: pre-wrap
fontSize:   12.48px
color:      rgb(111, 125, 140)
```

No horizontal overflow: `.assumption` `scrollWidth` equals `clientWidth`, card is
860px, `document.body.scrollWidth` does not exceed the viewport.

Costs toggled off through the URL (`costs=0`) changes the wording, not just the
number:

```
Net       excluding entry/exit cost $2.72 · 3 rebalance · slippage 0.01%
```

Dead ends, each naming the thing the user can fix:

| Link | Message |
|---|---|
| no `date` | `This link does not name a pool and a snapshot date. Pick a pool on the Find Pool screen and size the position again.` |
| `width=100` | `The link's width is not usable. Width must be between 1% and 99%.` |
| unknown pool | `Snapshot NoSuchPool…/2026-12-02 is not available (HTTP 404).` |

A **bare** `#/result` is not a dead end. It is the nav's own href, and it renders the
newest snapshot at the product's default position — the same fallback `#/curve` and
`#/rolling` use, through the same `lookupForRef` rule. The refusal above is for a link
that *names* something unusable, which is a different state. (This was a real bug:
until session 26 the nav's `#/result` and `#/size` both rendered an empty state.)

The receipt footer's hash toggle expands `sha256:161e…` to the full 64-character
digest, and the download button produces `<resultId>.json` — the exact filename the
printed `node scripts/verify.mjs …` command names.

## Not done here

The chart screens (`#/curve`, `#/rolling`) and the trust surfaces (`#/methodology`,
`#/judge-lab`) are still placeholders. The card links to none of them yet, because
none of them exist to link to.
