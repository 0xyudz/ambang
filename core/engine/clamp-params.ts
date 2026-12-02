/**
 * Runs every user-supplied parameter through its clamp before anything else.
 *
 * Clamping first means nothing downstream can see a bad value, so the engine
 * never has to defend against `widthPct = 0` twice. Each parameter has its own
 * exported clamp in `validation/clamps.ts`; this file only supplies the bounds
 * from config and fixes the order, so the methodology page's "N parameters, N
 * clamps, N tests" claim stays true.
 *
 * ## Why `availableDays` is not a parameter here
 *
 * An earlier version narrowed the `lookbackDays` maximum to
 * `min(configMax, availableDays)`, on the theory that the data should bind before
 * the config. It made the window guard in `sliceWindow` unreachable: every request
 * longer than the snapshot was rejected by the clamp first, with a message about
 * configured bounds, and the "Requested N days but snapshot has M" message could
 * never be produced. Two guards where one is dead code is worse than one guard
 * that names both numbers.
 *
 * So this function answers exactly one question — is the parameter inside the
 * configured bounds — and `sliceWindow` answers the other: can the snapshot fill
 * the window. The contract separates those steps for the same reason.
 */
import {
  clampFeeTier,
  clampGasUsd,
  clampLookbackDays,
  clampSize,
  clampSlippage,
  clampWidthPct,
} from "../validation/clamps.js";
import type { AmbangConfig } from "../types/config.js";
import type { SimParams } from "../types/sim-params.js";

export function clampParams(params: SimParams, config: AmbangConfig): SimParams {
  const { clamps } = config;

  return {
    size: clampSize(params.size, clamps.size.min, clamps.size.max),
    widthPct: clampWidthPct(params.widthPct, clamps.widthPct.min, clamps.widthPct.max),
    lookbackDays: clampLookbackDays(
      params.lookbackDays,
      clamps.lookbackDays.min,
      clamps.lookbackDays.max,
    ),
    model: params.model,
    includeCosts: params.includeCosts,
    gasUsd: clampGasUsd(params.gasUsd, clamps.gasUsd.min, clamps.gasUsd.max),
    swappedFraction: clampSlippage(params.swappedFraction, clamps.slippage.min, clamps.slippage.max),
    feeTier: clampFeeTier(params.feeTier, clamps.feeTier.min, clamps.feeTier.max),
  };
}
