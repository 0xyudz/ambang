# Session 14 â€” range curve

Read: `docs/brief/03-engine.md` section 8.

Create three files:

```
core/engine/curve/range-curve.ts
core/engine/curve/find-optimum.ts
tests/unit/curve/range-curve.test.ts
```

## Why this is the headline feature

The curve answers the product's actual question â€” "how wide should my range be" â€” as a
picture instead of a number. And it produces the strongest demo moment: **adding costs moves
the optimum outward.** A tight range earns more fee per dollar but exits constantly, and
each exit costs. Once you price the exits, the best width is wider than the fee-only curve
suggests.

That dual curve is what the video shows.

## `range-curve.ts`

```ts
export type CurvePoint = {
  readonly widthPct: number;
  readonly netUsd: number;
  readonly feeUsd: number;
  readonly ilUsd: number;
  readonly costUsd: number;
};

export type CurveInput = {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
  readonly now: string;
  readonly resultId: string;
};

export function computeRangeCurve(input: CurveInput): readonly CurvePoint[];
```

Sweeps `widthPct` from `config.curve.minWidthPct` to `config.curve.maxWidthPct` in
`config.curve.stepPct` steps, calling `simulate()` for each and extracting the summary.

- Reuse the same `SimulateInput` construction for every point. Do not duplicate the
  parameter assembly â€” write one small helper and call it.
- Points where `simulate` throws (for example a width that makes the entry price fall
  outside the range) are **skipped and counted**, not silently dropped. Return the curve plus
  a `skipped` count. If more than 10% of points fail, throw â€” something is wrong upstream.

Change the return to `{ points, skipped }` to carry that count. A curve with invisible holes
is a misleading curve.

## `find-optimum.ts`

```ts
export type Optimum = {
  readonly widthPct: number;
  readonly netUsd: number;
  readonly plateau: { readonly from: number; readonly to: number } | null;
};

export function findOptimum(points: readonly CurvePoint[], plateauTolerance: number): Optimum | null;
```

- Returns `null` for an empty curve.
- Finds the maximum `netUsd`.
- Detects a plateau: every contiguous width whose `netUsd` is within `plateauTolerance`
  (relative) of the best. If that span is wider than a single step, return it as `from`/`to`.
- A single width is returned only when the peak is genuinely sharp.

Why the plateau matters: reporting `widthPct: 27` implies the model can tell 27 from 25.
It cannot. Reporting `plateau: { from: 22, to: 34 }` is a claim the model can support, and a
judge who understands LP will notice the difference.

## Tests

`range-curve.test.ts`, using a synthetic but *realistic-shaped* candle series built from a
recorded fixture â€” not invented prices. If the fixture is too short, use it anyway and
document the limitation in the test name.

- The curve is U-shaped or at least has an interior minimum in `netUsd`'s negative
  counterpart: the optimum is not at either end of the sweep, for a pool with meaningful
  volume. If the fixture cannot show this, assert the weaker property and say so in a
  comment â€” do not tune the fixture until it passes. That would be fabricating a result.
- `findOptimum` returns `null` for `[]`.
- A flat curve of equal values returns a plateau spanning the whole range.
- A single sharp peak returns `plateau: null`.
- Tolerance is relative, not absolute: doubling every value must not change the plateau.

## Do not

- Do not run the sweep with `includeCosts: false` only. The curve exists to show both, so
  build it for one flag and let the caller call it twice.
- Do not cache results across calls. Purity first; the sweep is 100 `simulate` calls on a
  90-day series, which is fast enough.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-14: range curve sweep with plateau-aware optimum`
