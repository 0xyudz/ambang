# Session 10 â€” range bounds, fraction in range, exit counting

Read: `docs/brief/03-engine.md` sections 2 and 8.

Create five files:

```
core/engine/range/bounds.ts
core/engine/range/fraction-in-range.ts
core/engine/range/exit-count.ts
tests/unit/range/fraction-in-range.test.ts
tests/unit/range/bounds.test.ts
```

## `bounds.ts`

```ts
export type Bounds = { readonly lower: number; readonly upper: number };

export function computeBounds(spot: number, widthPct: number): Bounds;
```

- `widthPct` is a **half-width**: `widthPct = 10` means spot Â±10%.
- `lower = spot * (1 - widthPct / 100)`, `upper = spot * (1 + widthPct / 100)`.
- Throws when `spot <= 0`, `widthPct <= 0`, or `widthPct >= 100` (a 100% half-width gives a
  lower bound of zero, which is not a valid price).

Tests:

- `spot = 100, widthPct = 10` â†’ `{ lower: 90, upper: 110 }`
- `widthPct = 1` â†’ `{ 99, 101 }`
- `widthPct = 99` â†’ `{ 1, 199 }`
- `widthPct = 100` throws
- `spot = 0` throws
- symmetric around spot for any valid width

## `fraction-in-range.ts`

```ts
export function fractionInRange(candle: Candle, bounds: Bounds): number;
```

```
if (high === low)  frac = (low >= lower && low <= upper) ? 1 : 0
else               overlap = max(0, min(high, upper) - max(low, lower))
                   frac = overlap / (high - low)
```

Returns `0..1`. Test 6: a candle fully inside the range gives exactly `1`; a candle fully
outside gives exactly `0`; a candle half in gives `0.5`.

Also test:

- A candle that straddles the entire range (low below lower, high above upper) gives `1` â€”
  price was inside the whole time it was inside, and the approximation says the range was
  fully traversed. State this in a comment: this is where the uniform-distribution
  approximation is most wrong, and the methodology page must say so.
- A degenerate candle (`high === low`) exactly at the boundary counts as inside.
- A zero-width range never divides by zero.

Add a companion function in the same file:

```ts
export function fractionInRangeSeries(candles: readonly Candle[], bounds: Bounds): number;
```

returning the mean over the series, and returning `0` for an empty series â€” with a comment
that `0` here means "no data", and the caller must render `â€”` rather than `0%`. Better:
return `null` for empty. Do that. `null` is honest; `0` is a lie.

## `exit-count.ts`

```ts
export function countExits(candles: readonly Candle[], bounds: Bounds): number;
```

Counts the number of transitions from "inside" to "outside", not the number of outside
candles. A position that leaves once and stays out for 30 days exits once, and that is one
rebalance decision, not thirty.

- "Inside" for a candle means its close is within `[lower, upper]`. Using close rather than
  the fraction keeps the definition unambiguous and testable.
- A series that starts outside counts an exit at index 0? No â€” the position was entered
  inside by construction, so starting outside is a data problem. Throw if the first candle
  is outside, with a message naming the first close and the bounds.

Tests:

- Inside for 5 candles then outside for 5 â†’ `1`
- Inside, outside, inside, outside â†’ `2`
- Always inside â†’ `0`
- First candle outside â†’ throws
- A candle exactly at the boundary counts as inside

## Do not

- Do not compute fees or revenue here.
- Do not read the clock.
- Do not use the fraction to decide in/out. Close price decides; fraction only measures how
  much time was spent inside.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Test 6 must pass by name.

Suggested commit: `session-10: range bounds, fraction in range, exit counting`
