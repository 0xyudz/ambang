# Session 16 — position health score

Read: `docs/brief/03-engine.md` section 10, and `docs/brief/00-mission.md` section 3.

Create three files:

```
core/engine/score/components.ts
core/engine/score/position-health.ts
tests/unit/score/position-health.test.ts
```

## The contract this must not break

The score's subject is the **position**. Not the token. A judge from the Coingecko team will
look at a 0-100 number on an LP tool and check whether it is a reskinned token screener. It
must be obviously, structurally a position score:

- Every component is computed from the simulation output, not from token data.
- The label next to it, in English, in code and in the README:
  *"Computed by Ambang from simulation output. Not a Coingecko field."*
- No component may take a token price, market cap, holder count, or anything else that is
  not in `SimulateOutput`.

If you find yourself needing a token-level input, stop. The design is wrong.

## `components.ts`

Four components, each its own exported function, each returning `{ points, max, detail }`.

```ts
export function scoreTimeInRange(timeInRange: number | null, weight: number): Component;
export function scoreFeeCoversCost(fee: number, costs: number, weight: number): Component;
export function scoreDrawdown(ilPct: number, weight: number): Component;
export function scoreCostRatio(cost: number, fee: number, weight: number): Component;
```

Scales, exactly:

| Component | Weight | Scale |
|---|---|---|
| timeInRange | 35 | `0%` → 0 points, `100%` → 35 points, linear |
| feeCoversCost | 30 | `fee >= costs` → 30; otherwise `30 * fee / costs` |
| drawdown | 20 | `0%` → 20 points, `-50%` or worse → 0 points, linear between |
| costRatio | 15 | `cost / fee` from `0%` → 15 points to `50%` → 0 points, linear; above 50% stays 0 |

Edge cases that must be handled explicitly, not by accident:

- `timeInRange === null` → return `{ points: 0, max: 35, detail: "no data" }` **and** set a
  flag so the total is reported as incomplete. Do not let a missing value quietly score
  zero and drag the total down as if it were a real bad result.
- `costs === 0` → full points on `feeCoversCost`. There were no costs to cover.
- `fee === 0 && costs > 0` → 0 points.
- `fee === 0 && costs === 0` → 0 points on `costRatio` and a `detail` saying there was
  nothing to compare, not full marks. Full marks for an empty comparison is a lie.
- `ilPct` positive (the position gained) → full 20 points.

## `position-health.ts`

```ts
export type HealthResult = {
  readonly total: number;
  readonly max: number;
  readonly band: "safe" | "borderline" | "out" | "incomplete";
  readonly components: readonly Component[];
  readonly isComplete: boolean;
};

export function computePositionHealth(summary: Summary, config: AmbangConfig): HealthResult;
```

- Bands from `config.score.bands`: `>= 70` → `safe`, `>= 40` → `borderline`, else `out`.
- If any component is missing data, `band` is `"incomplete"` and `isComplete` is `false`.
  The UI shows the band label, never a bare number, when incomplete.
- Weights come from `config.score.weights`. The `max` is the sum of the weights, so changing
  config does not break the scale.

The band labels live in the UI layer, not here, and they are English
(`core/verdict/health-band.ts` holds them):
`safe` → **safe**, `borderline` → **borderline**, `out` → **out of range**,
`incomplete` → **incomplete**.
The verdict phrase is a separate vocabulary and its subject is always the range:
`safe` → **In range**, `borderline` → **At the threshold**, `out` → **Far from the
threshold**, `incomplete` → **Not enough data**.

## Wire it into `simulate()`

Now go back to `core/engine/simulate.ts` and replace the `health: null` placeholder with the
real score, and remove `scorePending`. That is the only change to that file in this session.

## Tests

`position-health.test.ts`:

- All-good position: 100% time in range, fee covers cost, no drawdown, zero cost → 100 of
  100, band `safe`.
- All-bad position: 0% time in range, no fee, -50% IL, cost ratio above 50% → 0, band `out`.
- A single missing component → band `incomplete`, `isComplete: false`.
- Each component is individually pinned at its midpoint, so a change in one scale is caught.
- `max` equals the sum of configured weights, so a config change does not silently rescale.
- The total never exceeds `max` and is never negative.

## Do not

- Do not name it a "token score", "safety score", or "quality score" anywhere.
- Do not add a fifth component. Four is the spec; more components mean more arbitrary
  weights to defend.
- Do not show the score without its four components. A single number with no breakdown is
  exactly the black box this product exists to replace.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-16: position health score with explicit incomplete state`
