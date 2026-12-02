/**
 * The position health score: four components, one number, and an explicit
 * incomplete state.
 *
 * *"Computed by Ambang from simulation output. Not a Coingecko field."*
 *
 * ## Why the total can be incomplete
 *
 * A component with no data must not contribute a silent zero. If `timeInRange`
 * is unknown, the honest report is "the score is incomplete", not "the score is
 * 65 because one of four parts happened to be missing". So any missing component
 * forces `band: "incomplete"` and `isComplete: false`, and the UI shows the band
 * label rather than a bare number.
 *
 * ## Which fee the score uses
 *
 * `Summary.fee` is a three-value band, because the TVL is a single snapshot and
 * the fee is uncertain. A single score cannot be a band, so it uses `mid` — the
 * band's central assumption, which is the observed TVL. Using `low` would score
 * every position pessimistically and `high` optimistically; `mid` is the only
 * edge that corresponds to a measurement rather than a stress case.
 *
 * ## Weights come from config, so `max` moves with them
 *
 * `max` is the sum of the configured weights, not a hardcoded 100. Changing the
 * weights reweights the score without silently changing what "70" means, because
 * the bands are compared against `total` and the caller can see `max`.
 */
import {
  scoreCostRatio,
  scoreDrawdown,
  scoreFeeCoversCost,
  scoreTimeInRange,
} from "./components.js";
import type { Component } from "./components.js";
import type { AmbangConfig, ScoreBands, ScoreWeights } from "../../types/config.js";
import type { Summary } from "../../types/simulate-io.js";

export type HealthBand = "safe" | "borderline" | "out" | "incomplete";

export type HealthResult = {
  readonly total: number;
  readonly max: number;
  readonly band: HealthBand;
  readonly components: readonly Component[];
  readonly isComplete: boolean;
};

export function computePositionHealth(
  summary: Summary,
  config: AmbangConfig,
): HealthResult {
  const { weights, bands } = config.score;
  assertWeights(weights);

  const costs = summary.entryCost + summary.exitCost + summary.rebalanceCost;
  const components: readonly Component[] = [
    scoreTimeInRange(summary.timeInRange, weights.timeInRange),
    scoreFeeCoversCost(summary.fee.mid, costs, weights.feeCoversCost),
    scoreDrawdown(summary.ilPct, weights.drawdown),
    scoreCostRatio(costs, summary.fee.mid, weights.costRatio),
  ];

  const total = components.reduce((sum, component) => sum + component.points, 0);
  const max = components.reduce((sum, component) => sum + component.max, 0);
  const isComplete = components.every((component) => !component.isMissing);

  return { total, max, band: bandFor(total, isComplete, bands), components, isComplete };
}

/**
 * `incomplete` outranks the numeric bands: a partial total is not a verdict.
 * The thresholds are compared with `>=` so the boundary belongs to the better
 * band, matching the brief's `>= 70` and `>= 40`.
 */
function bandFor(total: number, isComplete: boolean, bands: ScoreBands): HealthBand {
  if (!isComplete) return "incomplete";
  if (total >= bands.safe) return "safe";
  if (total >= bands.borderline) return "borderline";

  return "out";
}

/** A negative or non-finite weight would break the `0 <= total <= max` invariant. */
function assertWeights(weights: ScoreWeights): void {
  for (const [name, value] of Object.entries(weights)) {
    if (Number.isFinite(value) && value >= 0) continue;

    throw new RangeError(
      `computePositionHealth: weights.${name} must be a non-negative finite number, ` +
        `got ${String(value)}.`,
    );
  }
}
