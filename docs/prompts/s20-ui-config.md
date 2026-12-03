# Session 20 — configurator

Read: `docs/brief/04-features.md` S1 and S2, and section 6.

Create these files:

```
app/src/pages/configurator/ConfiguratorPage.tsx
app/src/pages/configurator/SizeInput.tsx
app/src/pages/configurator/WidthInput.tsx
app/src/pages/configurator/LookbackInput.tsx
app/src/pages/configurator/BoundsPreview.tsx
app/src/pages/configurator/useSimulationParams.ts
```

Six files.

## The rule this page exists to enforce

The user must see the absolute bounds before they commit, not after. A width of "±10%" means
nothing until it reads `ambang $65,14 – $79,62`. That translation is the moment the product
stops being a calculator and becomes a decision tool.

## `useSimulationParams.ts`

Holds `SimParams` plus the validation state. Calls the clamps from `core/validation/clamps.ts`
on every change and surfaces the error message instead of silently correcting the input.

- Never auto-clamp the user's typed value. Show `Width must be between 1% and 99%` and let
  them fix it. Silent correction teaches the user nothing and hides the limit.
- Debounce is unnecessary; the values are local.

## `BoundsPreview.tsx`

```
Spot    $72.38
Lower   $65.14   (-10%)
Upper   $79.62   (+10%)
```

- Spot comes from the last candle close in the snapshot; the bounds are centred on the
  **entry** price, the first close of the window. Show both and say which one the bounds
  came from.
- The percentages shown are the actual realised offsets, computed from the bounds, not the
  requested width. They should match, and if they do not, that is a bug worth seeing.
- Numbers use the `en-US` format from `core/format/usd.ts`.

## `WidthInput.tsx`

A slider plus a number field, bound to the same value.

- Marks at 1, 5, 10, 25, 50, 99.
- The slider is not a substitute for the field. Some users know their number.
- Under the slider, one line of context that updates live:
  `A ±10% width covered 68% of the last window inside the range.` — computed from the
  snapshot, not estimated. If it cannot be computed, omit the line rather than approximate.

## `SizeInput.tsx`

USD amount, with a note showing what that means in pool share:

```
$1,000  ·  0.09% of TVL $1.1 M
```

That share is the number that actually determines the fee, so it belongs next to the size,
not buried in the result.

## `LookbackInput.tsx`

Presets: 30, 90, 180, 365 days, plus a custom field. Options longer than the snapshot's
available history are disabled with the reason visible.

## `ConfiguratorPage.tsx`

Composes the four inputs plus a primary action **Run simulation**, which is disabled while
any input is invalid. Disabled state must carry the reason.

Also a secondary toggle: `Include costs`, on by default, with the label
`entry/exit swap cost, slippage, and rebalance` underneath. The dual-curve comparison depends
on users seeing this toggle exists.

## Do not

- Do not show a result on this page. It configures; the next page reports.
- Do not compute the simulation here. One call to `simulate` happens on the result page,
  through the application layer.
- Do not auto-fill size from a wallet balance. There is no wallet in this session.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
npm run build
```

Paste the build output. Then confirm in the browser that moving the width slider updates the
absolute bounds immediately.

Suggested commit: `session-20: configurator with live absolute bounds`
