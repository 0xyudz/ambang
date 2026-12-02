# Session 13 â€” the simulator

Read: `docs/brief/03-engine.md` in full, and `docs/brief/02-architecture.md` sections 7 and 8.

Create three files:

```
core/engine/simulate.ts
tests/unit/engine/simulate.test.ts
```

Two files. That is the whole session.

## Where `SimulateOutput` lives

In `core/types/simulate-io.ts`, which already exists from session 2. Add the output types
there â€” `SimulateOutput`, `DailyRow`, `Summary` â€” next to `SimulateInput`.

Do **not** create `core/engine/simulate-output.ts`. `scripts/check-arch.mjs` requires every
`core/` file outside `core/types/` to have a matching test, and a file that contains only
type declarations cannot have a meaningful one. Types belong in `core/types/`.

This is the centre of the product. Everything the UI shows comes out of this one function,
and the verification story depends on it being pure and byte-stable.

## Signature

```ts
export function simulate(input: SimulateInput): SimulateOutput;
```

`SimulateInput` is already defined in `core/types/simulate-io.ts` from session 2. `now` and
`resultId` are **injected** through it. This function must never call `Date.now()`, never
generate an id, never touch the network. Given the same input it returns a byte-identical
output â€” that is what makes `verify.mjs` possible.

## Steps, in this exact order

1. **Clamp.** Run every parameter through the clamps from session 3, using the bounds in
   `input.config.clamps`. Throw on violation. Do this first so nothing downstream sees a bad
   value.
2. **Slice.** Take the last `lookbackDays` candles. If there are fewer, throw:
   `Requested 90 days but snapshot has 61.` Do not silently shorten â€” the user asked for a
   number about a specific window.
3. **Spot.** `spot = last candle's close`.
4. **Bounds.** `computeBounds(spot, params.widthPct)`.
5. **Model.** `selectModel(pool.type, params.model)`.
6. **IL.** Run the chosen IL function from entry (`candles[0].close`) to the final price.
7. **Fees.** `computeFeeBand(...)` over the sliced candles.
8. **Costs.** Entry and exit swap costs, plus rebalance cost from `countExits`.
9. **Net.** Assemble.
10. **Health score.** From session 16. Until then, return a `null` score and a
    `scorePending: true` flag, and remove that flag in session 16. Do not invent a score
    now.

## `SimulateOutput`

Add these to `core/types/simulate-io.ts` and export them. Shape:

```ts
export type SimulateOutput = {
  readonly engineVersion: string;
  readonly spot: number;
  readonly bounds: { readonly lower: number; readonly upper: number };
  readonly model: ModelChoice;
  readonly series: readonly DailyRow[];
  readonly summary: Summary;
  readonly health: HealthResult | null;
};

export type DailyRow = {
  readonly t: number;
  readonly close: number;
  readonly fractionInRange: number;
  readonly feeLow: number;
  readonly feeMid: number;
  readonly feeHigh: number;
  readonly cumulativeFeeMid: number;
  readonly ilPct: number;
  readonly valueUsd: number;
};

export type Summary = {
  readonly sizeUsd: number;
  readonly fee: FeeBand;
  readonly ilUsd: number;
  readonly ilPct: number;
  readonly entryCost: number;
  readonly exitCost: number;
  readonly rebalanceCount: number;
  readonly rebalanceCost: number;
  readonly netUsd: number;
  readonly netPct: number;
  readonly netVsHodlUsd: number;
  readonly timeInRange: number | null;
  readonly breakEvenDay: number | null;
  readonly exitCount: number;
  readonly daysSimulated: number;
};
```

Rules that must hold, and that the tests check:

- `timeInRange` is `null`, never `0`, when the series is empty. `0` means "never inside";
  `null` means "we do not know". Those are different claims.
- `breakEvenDay` is `null` when cumulative fee never covers `|IL| + entry + exit`. It is the
  **index** of the first day where it does, so the UI can say "ambang biaya 34 hari".
- `netUsd = fee.mid - abs(ilUsd) - entryCost - exitCost - rebalanceCost`. When
  `params.includeCosts` is false, all cost terms are `0` in the total but still reported in
  the summary so the UI can show what was excluded. Add a `costsIncluded: boolean` field to
  `Summary` â€” the UI must never present a cost-free net without saying so.
- `netVsHodlUsd = netUsd - (value of simply holding the entry composition)`.
- All money is USD. All percentages are fractions, never points.

## Determinism

The output must contain no timestamp except the ones from the candles. `now` is used only to
build the receipt in the application layer, not here. If you find yourself wanting `now` inside
`simulate`, that is a design error â€” stop and tell me.

## Tests

Test 9 plus the following:

- **Purity.** Call `simulate` twice with the same input, canonicalize both outputs, assert
  identical strings. Use the stub hasher, not `node:crypto`.
- **Ordering.** A different insertion order of the same params object gives the same hash.
- **Short window throws.** `lookbackDays` larger than the candle count throws, and the
  message contains both numbers.
- **Clamp violation throws.** `widthPct = 0` throws before any computation happens.
- **No costs means no cost terms.** With `includeCosts: false`, `netUsd` equals
  `fee.mid - abs(ilUsd)`, and `costsIncluded` is `false`.
- **Costs only ever reduce net.** For the same input, `netUsd` with costs is never greater
  than without.
- **Daily rows align with candles.** `series.length === daysSimulated`, and each row's `t`
  matches its candle.

## Do not

- Do not add the health score yet.
- Do not return the raw candles in the output. The output is what gets hashed and shown;
  the candles live in the snapshot and are referenced by `snapshotHash`.
- Do not round anything. Rounding is the formatter's job. If you round inside the engine, two
  machines with different float paths can disagree and the hash breaks.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Test 9 must pass by name.

Suggested commit: `session-13: pure simulator assembling IL, fees, costs and net`
