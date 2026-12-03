# Session 5 — formatting and assumption strings

Read: `docs/brief/04-features.md` section 1 (T4) and section 6.

Create six files:

```
core/format/usd.ts
core/format/pct.ts
core/format/assumptions.ts
tests/unit/format/usd.test.ts
tests/unit/format/pct.test.ts
tests/unit/format/assumptions.test.ts
```

All three get tests in this session. `scripts/check-arch.mjs` requires a matching test for
every `core/` file, and a formatter without a test is exactly the kind of file that drifts
once three people touch the copy.

## Why this exists

The product rule is: never show a number without its assumption. That rule dies the moment
formatting is scattered across components, because each component invents its own phrasing.
So the strings are built once, in `core/`, and the UI only renders them.

## Locale

Product surface is Indonesian, so the displayed number format is Indonesian:
`$1.234,56` — dot as thousands separator, comma as decimal. Currency symbol stays `$`
because the amounts are USD.

`Intl.NumberFormat("id-ID", ...)` is available in Node and the browser. Use it, and pin the
locale in one place so the tests are stable.

## `usd.ts`

```ts
export function formatUsd(value: number): string;      // "$1.234,56"
export function formatUsdCompact(value: number): string; // "$1,2 jt" / "$412"
export function formatUsdSigned(value: number): string;  // "+$184,00" / "-$180,00"
export function formatMissing(reason: string): string;   // "—" plus reason, see below
```

Rules:

- Negative values render with a leading `-` before the symbol: `-$180,00`.
- `formatUsdSigned` always shows the sign, including `+`.
- Zero is `$0,00`. But: **zero is not a valid substitute for missing data.** That is why
  `formatMissing` exists and why callers must use it instead of `0`.
- Non-finite input throws. A `NaN` reaching the screen is a bug, and it must be loud.
- `formatUsdCompact` is for chart axes only: under 1,000 → `$412`; thousands → `$12,4 rb`;
  millions → `$1,2 jt`; billions → `$1,2 mdr`.

`formatMissing(reason)` returns `"—"` and the reason is rendered by the component next to
it. Keep the reason out of the string so the UI can style it separately. Return the object:

```ts
export type MissingValue = { readonly isMissing: true; readonly reason: string };
export function missing(reason: string): MissingValue;
```

and let components branch on `isMissing`. Do not return `"—"` from a function that claims to
return a number's string.

## `pct.ts`

```ts
export function formatPct(fraction: number, digits?: number): string; // -0.0572 -> "-5,72%"
export function formatPctPoints(value: number, digits?: number): string; // 10 -> "10,00%"
```

Two functions because the confusion between a fraction and a percentage point is the single
most common bug in this kind of product. `formatPct` takes `-0.0572` and prints `-5,72%`.
`formatPctPoints` takes `10` and prints `10,00%`. The names make the caller's intent
explicit at every call site.

Default `digits` is 2. Non-finite throws.

## `assumptions.ts`

Builds the strings that appear next to every figure. Signature:

```ts
export type AssumptionInput = {
  readonly feeTier: FeeTier;
  readonly tvlBand: { readonly low: number; readonly mid: number; readonly high: number };
  readonly model: "cp" | "clmm";
  readonly isConservative: boolean;
  readonly slippagePct: number;
  readonly entryCost: number;
  readonly exitCost: number;
  readonly rebalanceCount: number;
};

export function feeAssumption(input: AssumptionInput): string;
export function ilAssumption(input: AssumptionInput): string;
export function netAssumption(input: AssumptionInput): string;
```

Output must be **English**, because it is product surface. Shape, exactly:

```
Fee      fee tier 0.25% — a typical tier for this venue, not your pool's tier · TVL assumed constant · band $280–$590
IL       CLMM model · entry $72.38 · conservative estimate
Net      including entry/exit cost $6.00 · 3 rebalance · slippage 0.10%
```

Rules:

- The fee source must be named from `feeTier.source`, using the wording in
  `core/format/fee-source.ts`: `api` → `measured by Coingecko`,
  `dex-default` → `a typical tier for this venue, not your pool's tier`,
  `user` → `from your input`.
  There are exactly three values. A `name` source was removed after Phase 0 measured that
  Solana pool names never carry a fee percentage; do not reintroduce it.
- Do **not** call a `dex-default` tier "the DEX default". No venue here publishes one tier for
  all its pools — Raydium CLMM has four, Orca nine, PancakeSwap v3 on Solana seventeen — so a
  configured entry is one tier the venue commonly uses, and the pool may sit in any other.
  The wire value stays `"dex-default"`; only the sentence changed.
- When `source` is `user`, append `· estimate, not from the API` so the weaker source is
  visible, not buried.
- When `isConservative` is true, append `· conservative estimate` to the IL line.
- Never emit a fee assumption without the TVL band. If the band is missing, that is a bug —
  throw rather than emit a single number.

## Tests

`usd.test.ts` and `pct.test.ts`:

- Locale separators are exactly as specified (`1.234,56`, not `1,234.56`).
- Negative sign placement.
- `NaN` throws.
- `formatMissing`/`missing` round-trip.
- Compact thresholds at 999 / 1,000 / 999,999 / 1,000,000.
- `formatPct(-0.0572)` → `-5,72%`.
- `formatPctPoints(10)` → `10,00%`.

`assumptions.test.ts` — build an `AssumptionInput` literal and assert the exact output
strings for each of the three builders. Cover every `FeeTierSource` value, the
`isConservative` suffix, and that a missing TVL band throws rather than emitting a single
number.

Assert exact strings. Not `toContain`. The whole point is that the wording is fixed.

## Do not

- Do not put Indonesian labels in `core/format/*` beyond these three assumption builders.
  The UI owns its own labels.
- Do not use `toLocaleString` without pinning the locale. A judge on `en-US` must see the
  same output as me.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-5: Indonesian formatting and assumption strings`
