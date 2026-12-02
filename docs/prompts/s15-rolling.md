# Session 15 â€” rolling entry distribution

Read: `docs/brief/03-engine.md` section 9.

Create four files:

```
core/engine/rolling/entry-dates.ts
core/engine/rolling/outcomes.ts
core/engine/rolling/percentiles.ts
tests/unit/rolling/percentiles.test.ts
```

## The point of this feature

One backtest is a story. A distribution is evidence. If a range worked for an entry on
3 March, that says nothing. If it worked for 47 of 60 possible entry dates, that is a claim
a judge can weigh.

This is also the honest counter to APR: APR is one number from one path. This is the spread
of outcomes across every path you could have taken.

## `entry-dates.ts`

```ts
export function enumerateEntryDates(
  candles: readonly Candle[],
  horizonDays: number,
  minEntryDates: number,
): readonly number[];
```

- Returns the timestamps of every candle that has at least `horizonDays` candles after it.
- If fewer than `minEntryDates` dates qualify, throw:
  `Need at least 10 entry dates with a 30-day horizon; the snapshot supports 4.`
  A distribution over 4 samples is not a distribution, and presenting it as one would be
  dishonest.
- Returned in ascending order, no duplicates.

## `outcomes.ts`

```ts
export type EntryOutcome = {
  readonly entryTs: number;
  readonly netUsd: number;
  readonly netPct: number;
  readonly exitCount: number;
  readonly timeInRange: number;
};

export function computeOutcomes(
  base: CurveInput,
  entryDates: readonly number[],
  horizonDays: number,
): readonly EntryOutcome[];
```

For each entry date, slice the candles from that date forward `horizonDays`, then run
`simulate` with `lookbackDays: horizonDays`.

- One failing entry must not abort the run. Collect the failures and return them alongside
  the successes â€” the caller reports "N of M dates could not be simulated". Silently dropping
  them would bias the distribution upward, because failures cluster in weird markets.
- Return `{ outcomes, failures }`.

This is the second place where dropping failures would quietly lie, so make the count
visible in the return type. Do not make it optional.

## `percentiles.ts`

```ts
export type Distribution = {
  readonly count: number;
  readonly failures: number;
  readonly winRate: number;
  readonly median: number;
  readonly p5: number;
  readonly p95: number;
  readonly worst: number;
  readonly best: number;
};

export function summarizeOutcomes(outcomes: readonly EntryOutcome[], failures: number): Distribution;
```

- Linear interpolation between ranks, not nearest-rank. State the method in a comment so the
  methodology page can repeat it.
- `winRate = count(netUsd > 0) / count`.
- `p5` is the value at the 5th percentile â€” the "if this goes badly" number, and the one the
  UI leads with.
- Empty input returns a `Distribution` with `count: 0` and `null`-able numbers. Since the
  type says `number`, either make the numeric fields `number | null` or throw on empty.
  **Make them `number | null`.** A distribution over zero samples must render `â€”`, and the
  type should force the UI to handle it.

## Tests

`percentiles.test.ts`:

- 100 values 1..100: median `50.5`, p5 `5.95`, p95 `95.05` under linear interpolation.
  Compute the expected values by hand and put the arithmetic in a comment.
- A single value returns that value for every percentile.
- `winRate` with 3 positive and 1 zero is `0.75` â€” zero is not a win.
- Empty input returns nulls, not zeros.
- `failures` passes through untouched.

Also assert the interpolation method against a known external definition, and cite it in a
comment.

## Do not

- Do not label any of this "backtest" in the UI. It is a distribution of simulated entries.
  The word backtest implies a strategy was validated; this validates a range, not a strategy.
- Do not drop the worst case from the display because it is ugly. It is the most useful
  number on the page.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-15: rolling entry distribution with failure accounting`
