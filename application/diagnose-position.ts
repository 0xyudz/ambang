/**
 * Audits the score the card just published.
 *
 * ## Why this runs beside the card and not inside the engine
 *
 * `HealthResult` is hashed into `resultHash`, so anything added to it moves every
 * receipt ever issued. The audit is a statement *about* the score, computed from the
 * score's own output, so it can live entirely outside the hashed result. That keeps
 * `resultHash` stable while still letting the product report what it found.
 *
 * ## Why the sweep re-derives time in range rather than re-simulating
 *
 * The score responds to width through exactly one component, and that component is
 * `fractionInRangeSeries` over the same candles. So the sweep recomputes the bounds
 * and the fraction at each width and holds every other summary field fixed. Running
 * `simulate` 99 times would produce the same curve and would let the curve disagree
 * with the card if the two ever diverged.
 *
 * The width list comes from `config.curve`, so the sweep covers the same widths the
 * Range Curve screen does and the two cannot report different shapes.
 */
import { auditScore } from "../core/engine/diagnosis/score-audit.js";
import { widthSensitivity } from "../core/engine/diagnosis/width-sensitivity.js";
import { computeBounds } from "../core/engine/range/bounds.js";
import { fractionInRangeSeries } from "../core/engine/range/fraction-in-range.js";
import type { AmbangConfig } from "../core/types/config.js";
import type { Candle } from "../core/types/candle.js";
import type { PositionDiagnosis } from "../core/types/diagnosis.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

export type DiagnosePositionRequest = {
  readonly output: SimulateOutput;
  /** The same window the run used, so the sweep describes the same series. */
  readonly candles: readonly Candle[];
  readonly config: AmbangConfig;
};

export function diagnosePosition(request: DiagnosePositionRequest): PositionDiagnosis {
  const { output, config } = request;
  const summary = output.summary;

  return {
    audit: auditScore({
      health: output.health,
      fee: summary.fee.mid,
      costs: summary.entryCost + summary.exitCost + summary.rebalanceCost,
    }),
    widthSensitivity: widthSensitivity({
      summary,
      config,
      widths: sweepWidths(config),
      // The same function the engine uses, so a width's time in range here is the
      // one the engine would have measured, not a second definition of it.
      timeInRangeAt: (widthPct) =>
        fractionInRangeSeries(request.candles, computeBounds(output.entryPrice, widthPct)),
    }),
  };
}

/**
 * The widths to sweep, from the same config the Range Curve reads.
 *
 * `maxWidthPct` is clamped to `MAX_SIMULATABLE_WIDTH_PCT` because a 100% half-width
 * makes the lower bound zero and `computeBounds` refuses it. The curve's own
 * enumerator tolerates that by skipping; here it would produce a `null` time in
 * range, which the sweep already skips — but clamping keeps the last point in the
 * sweep a width that was actually measured.
 */
function sweepWidths(config: AmbangConfig): readonly number[] {
  const { minWidthPct, maxWidthPct, stepPct } = config.curve;
  const ceiling = Math.min(maxWidthPct, MAX_SIMULATABLE_WIDTH_PCT);
  const widths: number[] = [];

  for (let width = minWidthPct; width <= ceiling; width += stepPct) widths.push(width);
  return widths;
}

/** A 100% half-width makes the lower bound zero, so it cannot be simulated. */
const MAX_SIMULATABLE_WIDTH_PCT = 99;
