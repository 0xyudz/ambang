/**
 * Decides which IL model actually runs, and says whether the answer is a
 * conservative estimate.
 *
 * The product must never quietly use the wrong curve. A constant-product formula
 * applied to a concentrated pool understates IL badly — measured in this repo at
 * `k = 2` with a ±1% range, CP reports −5.72% where CLMM reports −33.06% — so
 * the choice has to be visible rather than implied by a default.
 *
 * ## Why the fallback direction is always toward `cp`
 *
 * When the venue's curve is unknown, `cp` is used. That is not because `cp` is
 * more accurate for an unknown pool — nobody knows that — but because the choice
 * is then *labelled*. `isConservative` is what the UI turns into
 * "conservative estimate", and a labelled estimate is honest while an unlabelled
 * guess is not.
 *
 * ## Why a CLMM pool can still be asked for `cp`
 *
 * A user may want the naive number as a comparison, and refusing would make the
 * methodology page's "here is what the wrong model would say" argument
 * impossible to demonstrate. The request is honoured and flagged, so the UI can
 * mark it.
 *
 * `reason` is English because it is a code-level string surfaced in the
 * methodology page and the logs. The conservative label is derived from
 * `isConservative` in the component, never stored here.
 */
import type { PoolType } from "../../types/pool-meta.js";

export type RequestedModel = "cp" | "clmm";

export type ModelChoice = {
  readonly model: RequestedModel;
  readonly isConservative: boolean;
  readonly reason: string;
};

const POOL_TYPE_UNKNOWN =
  "Pool type unknown; constant-product model used as a conservative estimate.";
const POOL_IS_CONSTANT_PRODUCT =
  "Pool is constant product; concentrated model does not apply.";
const HONOURED = "Concentrated-liquidity model applied as requested.";
const NAIVE_ON_CLMM =
  "Constant-product model requested on a concentrated pool; " +
  "the result understates impermanent loss.";

export function selectModel(poolType: PoolType, requested: RequestedModel): ModelChoice {
  if (poolType === "unknown") {
    return { model: "cp", isConservative: true, reason: POOL_TYPE_UNKNOWN };
  }

  if (poolType === "clmm") {
    return requested === "clmm"
      ? { model: "clmm", isConservative: false, reason: HONOURED }
      : { model: "cp", isConservative: true, reason: NAIVE_ON_CLMM };
  }

  // Constant-product pool. `clmm` cannot apply here, so the request is
  // downgraded — but the result is not "conservative": the pool really is a
  // constant-product pool, so `cp` is the accurate model, not a cautious one.
  return requested === "clmm"
    ? { model: "cp", isConservative: false, reason: POOL_IS_CONSTANT_PRODUCT }
    : { model: "cp", isConservative: false, reason: "Constant-product model applied as requested." };
}
