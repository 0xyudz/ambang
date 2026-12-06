/**
 * Decides which IL model actually runs, and flags when the answer may understate
 * the loss.
 *
 * The product must never quietly use the wrong curve. A constant-product formula
 * applied to a concentrated pool understates IL badly — measured in this repo at
 * `k = 2` with a ±1% range, CP reports −5.72% where CLMM reports −33.06% — so
 * the choice has to be visible rather than implied by a default.
 *
 * ## What `isConservative` actually means, and why the label changed
 *
 * The field was described, and rendered, as a "conservative estimate". That is the
 * wrong direction: "conservative" reads as *erring toward the safe side*, so a
 * reader concludes the true loss is no worse than the number shown. For both cases
 * that set the flag, the opposite is likely true — the constant-product curve
 * reports the **smaller** loss on a concentrated pool, so the figure shown is
 * plausibly a floor, not a ceiling. The UI now says "may understate IL".
 *
 * The flag's name and the `reason` strings are unchanged, because both are inside
 * `resultHash` through `ModelChoice` and renaming either would invalidate every
 * stored receipt. The on-screen wording lives in `core/format/assumptions.ts`,
 * outside the hash, and that is what changed.
 *
 * ## Why the fallback direction is always toward `cp`
 *
 * When the venue's curve is unknown, `cp` is used. That is not because `cp` is
 * more accurate for an unknown pool — nobody knows that — but because the choice
 * is then *labelled*. A labelled guess is honest while an unlabelled one is not.
 *
 * ## Why a CLMM pool can still be asked for `cp`
 *
 * A user may want the naive number as a comparison, and refusing would make the
 * methodology page's "here is what the wrong model would say" argument
 * impossible to demonstrate. The request is honoured and flagged, so the UI can
 * mark it.
 *
 * `reason` is English because it is a code-level string surfaced in the
 * methodology page and the logs.
 */
import type { PoolType } from "../../types/pool-meta.js";

export type RequestedModel = "cp" | "clmm";

export type ModelChoice = {
  readonly model: RequestedModel;
  /**
   * `true` when the constant-product curve is being applied to a pool that may be
   * concentrated, so the IL shown may be **lower** than the truth.
   *
   * Read it as "may understate", never as "safe". The name is hashed into
   * `resultHash`, so it is kept; `UNDERSTATEMENT_CAVEAT` in
   * `core/format/assumptions.ts` is the wording a reader sees.
   */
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
  // downgraded — but the result is not flagged: the pool really is a
  // constant-product pool, so `cp` is the accurate model, not a cautious one.
  return requested === "clmm"
    ? { model: "cp", isConservative: false, reason: POOL_IS_CONSTANT_PRODUCT }
    : { model: "cp", isConservative: false, reason: "Constant-product model applied as requested." };
}
