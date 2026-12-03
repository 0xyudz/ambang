/**
 * The two sweeps and the sentences derived from them, as one value.
 *
 * ## Why this is a function and not a `useMemo` body
 *
 * The headline above the chart is the product's largest-type claim, and it has to be
 * derived from the curves rather than written. Keeping the derivation here means a
 * test can call it with the committed snapshot and assert the sentences, without
 * rendering a component or mounting React.
 *
 * ## Why `now` and `resultId` are fixed
 *
 * The sweep is deterministic: every point is a `simulate` call over candles, and
 * neither the clock nor an id reaches a number. They are constants rather than
 * injected values because `core/` is forbidden from reading a clock, and a curve
 * that changed with the clock would be one nobody could re-derive.
 *
 * ## Why the optimum is allowed to be `null`
 *
 * `findOptimum` returns `null` for an empty curve, which happens only if the sweep
 * threw or was handed no widths. `curveFinding` states that absence in words rather
 * than inventing a width, because a headline that named a best width for a curve
 * with no points would be the exact failure this product exists to prevent.
 */
import { computeRangeCurve } from "../../../../core/engine/curve/range-curve.js";
import { findOptimum } from "../../../../core/engine/curve/find-optimum.js";
import { curveFinding } from "../../../../core/format/curve-claim.js";
import type { CurveFinding } from "../../../../core/format/curve-claim.js";
import type { Optimum } from "../../../../core/engine/curve/find-optimum.js";
import type { RangeCurve } from "../../../../core/engine/curve/range-curve.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

const FIXED_NOW = "1970-01-01T00:00:00.000Z";
const FIXED_RESULT_ID = "curve";

export type CurveSweeps = {
  readonly withoutCosts: RangeCurve;
  readonly withCosts: RangeCurve;
  readonly optimumWithoutCosts: Optimum | null;
  readonly optimumWithCosts: Optimum | null;
  readonly finding: CurveFinding;
};

export function sweepCurves(input: {
  readonly pool: PoolMeta;
  readonly candles: readonly Candle[];
  readonly params: SimParams;
  readonly config: AmbangConfig;
}): CurveSweeps {
  const shared = {
    pool: input.pool,
    candles: input.candles,
    config: input.config,
    now: FIXED_NOW,
    resultId: FIXED_RESULT_ID,
  };

  // `includeCosts` only changes what `netUsd` means, so both curves are the same
  // engine over the same windows. That is what makes them comparable at all.
  const withoutCosts = computeRangeCurve({
    ...shared,
    params: { ...input.params, includeCosts: false },
  });
  const withCosts = computeRangeCurve({
    ...shared,
    params: { ...input.params, includeCosts: true },
  });

  const optimumWithoutCosts = findOptimum(withoutCosts.points, input.config.curve.plateauTolerance);
  const optimumWithCosts = findOptimum(withCosts.points, input.config.curve.plateauTolerance);

  return {
    withoutCosts,
    withCosts,
    optimumWithoutCosts,
    optimumWithCosts,
    finding: curveFinding({
      withoutCosts: { points: withoutCosts.points, optimum: optimumWithoutCosts },
      withCosts: { points: withCosts.points, optimum: optimumWithCosts },
      plateauTolerance: input.config.curve.plateauTolerance,
    }),
  };
}
