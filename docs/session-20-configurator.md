# Session 20 — Configurator with live absolute bounds

## What shipped

`#/size?pool=...` is now a working screen: four inputs, a live absolute-bounds
preview, and one action that carries every parameter in a link. The page's job is
the product's whole argument — a width of "±10%" is not a decision until it reads
`$93.71 – $114.53`, and that translation has to happen while the slider is still
moving.

Nothing is simulated on this screen. The page configures a question; the result
page answers it. That separation is what lets the bounds update on every keystroke
without running the engine sixty times a second.

## Files

| File | Effective lines | Responsibility |
|---|---|---|
| `config/parse-config.ts` | 44 | browser-safe validator, no `node:fs` |
| `config/load-config.ts` | 35 | disk read + deep freeze; the Node boundary |
| `app/src/pages/configurator/ConfiguratorPage.tsx` | 33 | route shell, three load states |
| `app/src/pages/configurator/form-key.ts` | 4 | the remount key, in its own module |
| `app/src/pages/configurator/ConfiguratorForm.tsx` | 115 | the form; the only caller of `fieldBounds` |
| `app/src/pages/configurator/SizeInput.tsx` | 57 | size, and the share of the pool it buys |
| `app/src/pages/configurator/WidthInput.tsx` | 107 | slider + number field on one value |
| `app/src/pages/configurator/LookbackInput.tsx` | 82 | presets gated by snapshot depth |
| `app/src/pages/configurator/BoundsPreview.tsx` | 53 | spot, two thresholds, two offsets |
| `app/src/pages/configurator/FeeTierField.tsx` | 53 | fee in percent, with its source named |
| `app/src/pages/configurator/CostToggle.tsx` | 25 | include costs, or do not |
| `app/src/pages/configurator/RunButton.tsx` | 51 | the link, or the reason there is none |
| `app/src/pages/configurator/useSimulationParams.ts` | 100 | raw string state, validation, first blocker |
| `app/src/pages/position/useSnapshotLookup.ts` | 88 | one snapshot, as a load state (shared by four screens) |
| `app/src/pages/configurator/param-fields.ts` | 119 | field specs, bounds, `SimParams` assembly |
| `app/src/pages/configurator/bounds-preview.ts` | 88 | `previewBounds`, `lookbackOptions`, the 99 cap |
| `app/src/pages/configurator/width-context.ts` | 41 | the measured time-in-range line |
| `app/src/styles/configurator.css` | 230 | form layout, slider, preview grid |
| `app/src/App.tsx` (modified) | 74 | `#/size` now renders the page |
| `app/src/main.tsx` (modified) | 13 | stylesheet import |

Tests, mirroring the source tree:

| File | Effective lines |
|---|---|
| `tests/unit/config/parse-config.test.ts` | 84 |
| `tests/unit/config/load-config.test.ts` | 25 |
| `tests/unit/app/configurator/bounds-preview.test.ts` | 199 |
| `tests/unit/app/configurator/bounds-preview-render.test.tsx` | 70 |
| `tests/unit/app/configurator/param-fields.test.ts` | 140 |
| `tests/unit/app/configurator/width-context.test.ts` | 68 |
| `tests/unit/app/configurator/run-button.test.tsx` | 92 |
| `tests/unit/app/configurator/field-bounds-render.test.tsx` | 134 |
| `tests/unit/app/configurator/form-key.test.ts` | 28 |

Sixteen files beyond the six the contract listed. Each one exists because the
alternative was untested logic inside a component: `param-fields.ts` and
`bounds-preview.ts` are the two that matter, because they are where a wrong number
would be born and where a test can catch it without a DOM.

## The preview is centred on the entry price, not on spot

The contract draws the preview as `spot $72.38 → bounds $65.14–$79.62`. The engine
does not do that: `simulate` centres the range on `candles[0].close` of the
lookback window. The question the product answers is "given that I enter *here*, is
this range right?", and a range that does not contain its own entry price cannot
answer it. On the committed Raydium snapshot a spot-centred ±10% range would not
even contain the entry price.

So the preview calls the same `computeBounds` with the same entry price the engine
will use, and reports spot separately, with the distance between them:

```
Spot              $72.54   last close in the snapshot
Lower threshold   $93.71   -10.00%
Upper threshold   $114.53  10.00%

Centred on the entry price $104.12, the first close of the lookback window — the
price you would have entered at. The pool has since moved -30.33% against it.
```

A preview that showed different bounds from the ones the simulation uses would be
the most damaging bug this screen could have: it would teach a number the result
page then contradicts.

The offsets under the bounds are recomputed from the bounds themselves, not echoed
from the requested width. They match the width to the last digit today; if they
ever stop matching, the arithmetic is wrong and the screen shows it instead of
hiding it.

## The width cap is 99, and the reason is visible

`config/config.json` allows `widthPct` up to 100. `computeBounds` refuses 100,
because a 100% half-width has a lower bound of zero and no valid range exists.
The form's legal range is the **intersection**, computed in one place:

```ts
export function simulatableWidthBounds(config: AmbangConfig): Clamp {
  const { min, max } = config.clamps.widthPct;
  return { min, max: Math.min(max, MAX_SIMULATABLE_WIDTH_PCT) };
}
```

`previewBounds` returns a reason for an unusable width rather than throwing. It is
a render path; a throw unmounts the page. Measured, with `width=100` typed into the
field:

```
A 100% half-width has no valid range: the lower bound would be zero or below.
The widest usable width is 99%.
```

and with `lookback=365` on a 216-candle snapshot:

```
A 365-day lookback needs 365 candles and this snapshot has 216.
Choose a shorter lookback.
```

## The fee is percent on screen and a fraction in `SimParams`

The engine wants `0.003` for 0.30%; a person types `0.3`. The conversion lives in
the field spec's `toEngine`, so it happens once, at the boundary, and the message
states the limit in the unit the user is typing in. `fieldDisplayBounds("feeTier")`
does the inverse for the input's own `min`/`max`, so the control and the message
cannot state different numbers.

## Bounds come from the config, and the inputs take them as props

Every `min`/`max` on every input is read from `fieldBounds` / `fieldDisplayBounds`.
A hand-typed literal is a second definition of the limit, and it drifts the first
time the config changes. The leaf components take `bounds` as a **required prop**
rather than reading the config themselves, so a render test can hand them a
different range and prove the value is followed:

```tsx
<WidthInput ... bounds={{ min: 2, max: 40 }} />
// -> min="2" max="2" and a mark scale that ends at 40%, not 99%
```

Without that, a test asserting `max="99"` would pass for a literal `99` that
happened to match. That is not hypothetical: the first sabotage run of "hand-typed
`max`" **survived**, and this is the change that killed it.

`ConfiguratorForm` is the single place that calls `fieldBounds`/`fieldDisplayBounds`.

## `formKey`, a defect found in the browser

Navigating from PancakeSwap to Orca without a reload left Orca's fee field empty
with `Fee tier is required.`, on a pool whose chain result supplies 0.30%. React
reuses component state when the element type and position match, so the previous
pool's empty fee survived the change of subject.

The fix is a remount key, not a reset effect:

```ts
export function formKey(pool: string, snapshot: Snapshot): string {
  return `${pool}/${snapshot.fetchedAt}`;
}
```

A reset inside the hook on a changed `feeTier` prop would have to distinguish "the
prop changed because the pool changed" from "the prop changed because the user
edited the field", and it would still leave the size and width from the old pool in
place. Re-verified in the browser after the fix: PancakeSwap → Orca in-app now
shows `0.3` / `Pre-filled from the DEX default.` with the run button enabled and
zero console errors.

> Superseded in session 21a: the note now reads "Pre-filled with a typical tier for
> this venue. Check your pool: it may charge a different one." No venue here has a
> single default fee. See `docs/session-21a-fee-provenance.md`.

It lives in `form-key.ts`, not beside the component, because a `.tsx` file that
exports anything other than components cannot be hot-reloaded. Measured in the dev
server log on every edit:

```
[vite] hmr invalidate /app/src/pages/configurator/ConfiguratorPage.tsx
       Could not Fast Refresh ("formKey" export is incompatible).
```

That is not cosmetic: every save forced a full page reload, which is how the stale
`$1.00` and the empty fee field both went unnoticed for a while. After the move the
same touch produces `hmr update` with zero invalidations.

## `$1.00` was not a bug

The bounds preview rendered `$1.00` once during development. It was a stale
hot-reload artifact: the module in the browser returned `entryPrice 104.12 /
spot 72.54` correctly, and the production bundle never showed it. The `$1.00`
reading belongs to PancakeSwap's genuine USDT/USDC stablecoin pool, which is the
third committed snapshot.

Rather than just concluding that, four regression tests now pin the literal Raydium
prices (`104.12072280825339`, `72.54385429203911`, `93.70865052742805`,
`114.53279508907873`, `-30.327169908689168`). Every other preview test compares
the preview against `computeBounds`, so a bug that corrupted the candle data on the
way in would pass all of them — both sides would be wrong together.

## Deviations from the contract

1. **Sixteen files, not six.** `param-fields.ts`, `bounds-preview.ts`,
   `width-context.ts`, `useSnapshotLookup.ts` (originally `useSnapshotForPool.ts`),
   `RunButton.tsx`, `CostToggle.tsx`,
   `FeeTierField.tsx` and `configurator.css` are additions; `parse-config.ts` /
   `load-config.ts` were split so the browser can validate config without `node:fs`.
2. **The contract's Indonesian error string became an English one.** It now reads
   `Width must be between 1% and 99%.` — and the upper number changed with the
   `MAX_SIMULATABLE_WIDTH_PCT` cap, not just the language.
3. **The preview is centred on the entry price, not on spot**, for the reason above.
   This contradicts the contract's sketch deliberately.
4. **Leaf inputs take `bounds` as a required prop**, so render tests can prove the
   value is followed rather than matching a literal.
5. **`formKey` is an addition** that the contract did not anticipate; it came from a
   browser measurement, not from review. It is a separate module because a
   non-component export breaks Fast Refresh in a `.tsx` file.
6. **The run button is a link, not a submit.** All parameters ride in the URL
   (`#/result?pool&date&size&width&lookback&fee&costs`), so a result is linkable and
   a judge can re-run the same question.
7. **`MANUAL_DEPOSIT_SWAPPED_FRACTION = 0.5` is fixed.** There is no zap screen, so
   the assumption is stated once rather than exposed as a control the user cannot
   ground.

## Verification

```
lint        clean
typecheck   clean
test        1124 passed (64 files)   — 1024 before this session
check:arch  layer purity 63 files / file size 163 files, largest 322 /
            test coverage 46 source files, 40 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
build       67 modules
            dist/index.html                0.55 kB │ gzip:  0.35 kB
            dist/assets/index-BC-ZvK7t.css 8.59 kB │ gzip:  2.19 kB
            dist/assets/index-CmQFqa2t.js 259.24 kB │ gzip: 80.66 kB
            dist/engine.mjs preserved, dist/data 5 files
```

## Browser check

Dev server and `vite preview`, zero console errors on all three pools.

Raydium CLMM, defaults (`$1,000`, ±10%, 90 days, costs on):

```
SOL / USDC · raydium-clmm · snapshot 2026-12-02
$1,000.00 · 0.0179% of the $5,586,527 TVL — a lower bound on a concentrated pool,
which holds idle capital at the current price.

Spot              $72.54   last close in the snapshot
Lower threshold   $93.71   -10.00%
Upper threshold   $114.53  10.00%

50% of the last 90 days sat inside these bounds. Time in range is approximated
from daily candles: they carry a high and a low, not the order they happened in.
```

Slider live: `width=25` moves the bounds to `$78.09`/`$130.15` and the measured
line to `80% of the last 90 days`. Presets `30d/90d/180d/365d(disabled)`, with the
disabled title `This snapshot holds 216 days.`

Input bounds read off the production DOM, all from `config/config.json`:

```
#size             min=10    max=10000000
#width            min=1     max=99
.width-slider     min=1     max=99
.lookback__custom min=7     max=730
#fee              min=0     max=10
```

Orca: `$1,000.00 · 0.0053% of the $19,038,618 TVL`, fee pre-filled `0.3` /
`Pre-filled from the DEX default.`, run reason `$1,000 at ±10.00%, 90 days, costs
included.`

PancakeSwap: entry `$1.00`, spot `$1.00`, bounds `$0.90–$1.10`, `-0.38%`, all four
presets available (511 candles). The fee field is empty because that pool's chain
result has no tier — the G2 finding surfacing in the product, unchanged from
session 19 and still awaiting a product decision.

## Sabotage checks

Backup restored in the same command, markers asserted zero, no leftover `__bk`
files. Every case kills at least one test.

| Sabotage | File | Tests failed |
|---|---|---|
| Width cap back to the configured 100 | `bounds-preview.ts` | **8** |
| Preview centred on spot instead of the entry price | `bounds-preview.ts` | **7** |
| Fee stored as percent instead of a fraction | `param-fields.ts` | **1** |
| Disabled button with no reason | `RunButton.tsx` | **2** |
| Every lookback preset offered regardless of depth | `bounds-preview.ts` | **3** |
| Fee input `max` hand-typed as `10` | `FeeTierField.tsx` | **1** |
| Width field renders the raw config width, ignoring the engine cap | `param-fields.ts` | **5** |
| Width slider takes the shipped `99` instead of its bound | `WidthInput.tsx` | **1** |
| Preview echoes the requested width instead of the realised offset | `bounds-preview.ts` | **1** |
| Fee display bound forgets the fraction→percent conversion | `param-fields.ts` | **4** |
| `formKey` ignores the pool | `form-key.ts` | **2** |
| `formKey` ignores the snapshot | `form-key.ts` | **1** |
| `formKey` unstable, remounting every render | `form-key.ts` | **1** |

Two cases were rewritten after surviving, and both were real findings:

- *"Fee input `max` hand-typed as `10`"* first survived because `bounds.max * 100`
  **equalled** `10`, so the sabotage changed nothing. The fix was not a better
  sabotage: the multiplication moved out of the component into
  `fieldDisplayBounds`, where the conversion is a function a test can call.
- *"Preview echoes the requested width"* survived because `toBeCloseTo(-10, 10)`
  accepts both `-10` and `-9.999999999999998`. The test now compares with `toBe`
  against the quotient and asserts `not.toBe(-10)`, which only a derived value
  passes.

The first is the more useful one: a sabotage that survives because the
implementation had two spellings of the same number is a design smell, and removing
the duplicate spelling is a better outcome than adding a test that notices it.

## Not done here

The run button links to `#/result?...`, which is still a placeholder. The fee
decision (two of three pools render `fee tier —` because `dexDefaults` keys
`raydium`/`orca`/`meteora`/`pumpswap` do not match the API's
`raydium-clmm`/`pancakeswap-v3-solana`) is session 21's first task, alongside how
the result page presents a fee figure whose source is a documented default rather
than a measurement.

> Resolved in session 21a. The key was the smaller half of the defect: the fee is
> inside the snapshot hash, so adding `raydium-clmm` to the config changed nothing
> on screen until the pre-fill moved to read time. The word "default" is also gone,
> because no venue here has one. See `docs/session-21a-fee-provenance.md`.
