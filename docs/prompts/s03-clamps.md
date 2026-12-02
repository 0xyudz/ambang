# Session 3 â€” clamps and their test

Read: `docs/brief/02-architecture.md` and `docs/brief/03-engine.md` section 11.

Create two files:

```
core/validation/clamps.ts
tests/unit/validation/clamps.test.ts
```

## `clamps.ts`

One exported function per parameter. Each takes the value and the bound, returns the value,
and throws a typed error naming the parameter and the bound when it is outside.

```ts
export class ClampError extends Error {
  constructor(readonly param: string, readonly value: number, readonly min: number, readonly max: number)
}
```

Message format, exactly:

```
widthPct must be within [1, 100], got 0.5
```

Exports:

```
clampWidthPct(value, min, max)
clampSize(value, min, max)
clampLookbackDays(value, min, max)
clampFeeTier(value, min, max)
clampSlippage(value, min, max)
clampGasUsd(value, min, max)
```

Bounds come from `config/config.json` â†’ `clamps`, passed in as arguments. `core/` must not
read config itself. That keeps `core/` pure and testable.

Also reject non-finite input. `NaN` must throw with `got NaN`, not silently pass a
comparison.

Six functions, one class, under 150 lines. If it does not fit, that is a signal the bounds
should be a single `clampNumber(param, value, bounds)` helper that the six wrappers call â€”
do that instead of duplicating the comparison six times.

## `clamps.test.ts`

Test 10 from `03-engine.md`. For each of the six functions, assert:

- A value below min throws `ClampError`.
- A value above max throws `ClampError`.
- `NaN` throws.
- A value at min and a value at max both pass.
- The thrown message contains the parameter name and both bounds.

Table-driven, so adding a parameter is one row. 6 functions x 5 cases = 30 assertions
minimum.

## Do not

- Do not read `config/config.json` from `core/`.
- Do not export a generic `validate()` that checks everything at once. Each clamp is
  separate on purpose: the methodology page counts them.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output, including the vitest summary line.

Suggested commit: `session-3: parameter clamps with boundary tests`
