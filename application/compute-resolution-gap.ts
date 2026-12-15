/**
 * The Resolution Gap for one recorded snapshot and one set of parameters.
 *
 * ## Why this is a use case and not part of `simulate`
 *
 * `simulate` answers "what does this position do on this series". The gap answers
 * "does the answer change if the series is finer", which needs a *second* series
 * and therefore the snapshot rather than the engine's candle array. Adding it to
 * `simulate` would change `SimParams` and move `resultHash` for every stored
 * receipt, which is a large cost for a figure the card can compute beside it.
 *
 * So the gap is computed here, from the same snapshot, and the receipt keeps
 * hashing exactly what it hashed before. A reader who verifies a receipt is still
 * verifying the card's own numbers.
 *
 * ## Why both arms are run here, over the panel's own window
 *
 * An earlier version took the card's daily output as one arm, which made the
 * comparison exactly the card's own numbers. It also made the panel refuse
 * whenever the card's window was longer than the hourly series can cover — and the
 * product's default window is 90 days, so the panel was dead on the page every
 * reader arrives at.
 *
 * Both arms are therefore simulated over the window the panel can actually
 * compare, and `windowGapLine` prints that span. The card above may cover 90 days
 * while the panel covers 31; that is visible in the sentence, and it is honest,
 * whereas a refusal was merely correct and useless.
 *
 * ## Why the hourly arm is a whole `simulate` and not a rebalance patch
 *
 * Resolution changes more than the exit count. `fractionInRange` is measured per
 * candle, so an hourly arm sees intraday movement that a daily candle averages
 * away, and the fee — scaled by that fraction — moves with it. Measured at ±10% on
 * Orca SOL/USDC: daily fee `$88.76`, hourly fee `$67.95`. Patching only the
 * rebalance term would report the exits and hide the larger fee effect.
 */
import { simulate } from "../core/engine/simulate.js";
import { requireRun } from "../core/engine/gate/require-run.js";
import { alignWindow } from "../core/engine/resolution/align-window.js";
import { resolutionGap } from "../core/engine/resolution/resolution-gap.js";
import { resolutionWindow } from "../core/engine/resolution/window-limit.js";
import { seriesLimitations } from "../core/validation/series-coverage.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { Candle } from "../core/types/candle.js";
import type { RunGate } from "../core/types/authorization.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";
import type { Snapshot } from "../core/types/snapshot.js";
import type { ResolutionGap, ResolutionUnavailable } from "../core/types/resolution-gap.js";

export type ResolutionGapRequest = {
  readonly snapshot: Snapshot;
  /** The parameters the card ran. Size, width, model and fee tier are reused. */
  readonly params: SimParams;
  readonly config: AmbangConfig;
  /** Injected so the engine never reads the clock. */
  readonly now: string;
  /**
   * The gate the card's own run was issued under.
   *
   * Both arms here are the *same* position on the same pool at two resolutions, so
   * they inherit the card's authorization rather than obtaining a second one. A
   * refused gate means the card has no numbers, and a comparison of two runs that were
   * never authorised would be a second set of unauthorised numbers beside the first.
   */
  readonly gate: RunGate;
};

export type ResolutionGapOutcome =
  | {
      readonly kind: "gap";
      readonly gap: ResolutionGap;
      /** True when the compared window is shorter than the card's. */
      readonly shortened: boolean;
      /**
       * What the hourly rows this comparison actually read did not cover.
       *
       * A hole is a limitation of the finding, not a reason to withhold it: the hourly arm
       * measured the hours that were recorded, and a reader is told which stretch is thinner
       * than the daily arm. Empty when the window's hourly rows are contiguous.
       */
      readonly limitations: readonly string[];
    }
  | { readonly kind: "unavailable"; readonly reason: ResolutionUnavailable };

/**
 * Runs both arms and compares them.
 *
 * The window is checked first: asking `simulate` for 720 hourly candles in a
 * 90-day window would throw from the clamp, and a thrown clamp is not an
 * explanation a reader can use.
 */
export function computeResolutionGap(request: ResolutionGapRequest): ResolutionGapOutcome {
  // The precondition, before the window is even checked. Both arms run the engine, and
  // a refused gate means there is no authorised position for them to measure.
  requireRun(request.gate);

  const window = resolutionWindow(request.params.lookbackDays, request.config);
  if (window.kind === "unavailable") return window;

  const dailyCandles = request.snapshot.series.day.slice(-window.days);
  const aligned = alignWindow(dailyCandles, request.snapshot.series.hour);
  if (aligned.kind === "unavailable") return aligned;

  const daily = armOf(request, aligned.window.daily, window.days);
  const hourly = armOf(request, aligned.window.hourly, aligned.window.hourly.length);

  const compared = resolutionGap({
    daily,
    hourly,
    openedAt: aligned.window.openedAt,
    endsAt: aligned.window.endsAt,
    costsIncluded: request.params.includeCosts,
  });

  if (compared.kind === "unavailable") return compared;

  // What the hourly rows this comparison read did not cover. Measured over the aligned
  // window rather than the whole recorded series, because the comparison is about that
  // window: a hole outside it says nothing about this finding.
  return {
    kind: "gap",
    gap: compared.gap,
    shortened: window.shortened,
    limitations: seriesLimitations(aligned.window.hourly, "hour"),
  };
}

/**
 * One engine run over one series.
 *
 * Only `lookbackDays` differs between the arms, and it differs because it is a
 * **candle count**: the hourly arm needs `24N - 23` of them to cover the same span.
 * Every other field is passed through untouched, so size, width, model, fee tier
 * and the cost inclusion flag are identical and cannot be a source of difference.
 */
function armOf(
  request: ResolutionGapRequest,
  candles: readonly Candle[],
  count: number,
): SimulateOutput {
  return simulate({
    pool: request.snapshot.pool,
    candles,
    params: { ...request.params, lookbackDays: count },
    config: request.config,
    now: request.now,
    resultId: `${request.snapshot.pool.address}-resolution-${count}`,
  });
}
