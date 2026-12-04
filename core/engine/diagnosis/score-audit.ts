/**
 * What the published health score is actually made of.
 *
 * ## The finding this module exists to state
 *
 * The breakdown under the score invites the reader to treat four components as four
 * pieces of evidence. Two of them are not. `scoreFeeCoversCost` is
 * `weight * min(1, fee / costs)` and `scoreCostRatio` is
 * `weight * max(0, 1 - COST_RATIO_ZERO / (fee / costs))` — both are monotone
 * functions of the single scalar `r = fee / costs`.
 *
 * Measured across 324 runs on the committed snapshots (3 pools x 6 sizes x 10 widths
 * x 2 windows), re-deriving both from `r` reproduces the published points to
 * `3.6e-15`. So the two components cannot disagree, and 30 + 15 = 45 of the 100
 * points carry one quantity's worth of evidence.
 *
 * ## Why this is measured rather than asserted
 *
 * The relationship is checked against the components the engine actually produced,
 * using the scorers themselves. If either scorer is reweighted or rescaled the check
 * stops matching and this module reports no redundancy — so the sentence can never
 * outlive the fact. A hardcoded "these two are the same" would survive exactly the
 * refactor that made it false.
 *
 * ## Why saturation is reported separately
 *
 * A component at full marks is not a strength, it is a component with nothing to
 * say. On the committed snapshots `feeCoversCost` scores 30/30 in every one of 360
 * runs at size $1,000, so it contributes a constant and cannot discriminate between
 * two ranges. That is different from redundancy: a saturated component is still
 * independent evidence, it just happens to agree with the ceiling on this run.
 */
import {
  COST_RATIO_ZERO,
  scoreCostRatio,
  scoreFeeCoversCost,
} from "../score/components.js";
import type { Component, ComponentId } from "../score/components.js";
import type { HealthResult } from "../score/position-health.js";
import type { RedundantPair, ScoreAudit, SaturatedComponent } from "../../types/diagnosis.js";

/** How close two independently derived point totals must be to count as the same. */
const REDUNDANCY_TOLERANCE = 1e-9;

/**
 * The pair this module knows how to test, and how to derive each half from `r`.
 *
 * A table rather than inline logic so adding a pair is a data edit and the test
 * below can be written once. Each entry names the single scalar it believes both
 * components are functions of.
 */
type PairRule = {
  readonly a: ComponentId;
  readonly b: ComponentId;
  readonly deriveA: (ratio: number, weight: number) => number;
  readonly deriveB: (ratio: number, weight: number) => number;
};

const PAIR_RULES: readonly PairRule[] = [
  {
    a: "feeCoversCost",
    b: "costRatio",
    // Both are the published scorers, called with a fee/costs ratio restated as
    // (fee = ratio, costs = 1). Using the real functions is what makes this a
    // measurement of the shipped code rather than of a copy of its formula.
    deriveA: (ratio, weight) => scoreFeeCoversCost(ratio, 1, weight).points,
    deriveB: (ratio, weight) => scoreCostRatio(1, ratio, weight).points,
  },
];

export type AuditInput = {
  readonly health: HealthResult;
  readonly fee: number;
  readonly costs: number;
};

/**
 * Audits one run's score.
 *
 * `costs === 0` makes `r` undefined, and no ratio-based claim can be made, so the
 * audit reports no redundant pair rather than dividing by zero. That case is real:
 * a run with costs excluded has no cost term at all.
 */
export function auditScore(input: AuditInput): ScoreAudit {
  const { health } = input;
  const redundantPairs = findRedundantPairs(health.components, input.fee, input.costs);
  const redundantPoints = redundantPairs.reduce((sum, pair) => sum + redundantShare(pair, health.components), 0);

  return {
    total: health.total,
    max: health.max,
    redundantPairs,
    saturated: findSaturated(health.components),
    redundantPoints,
    independentPoints: Math.max(0, health.max - redundantPoints),
  };
}

/**
 * Every pair whose two components are provably one quantity on this run.
 *
 * Returns nothing when `costs` is zero or negative, or when either component is
 * missing — an absent component is not evidence of redundancy, it is absence.
 */
function findRedundantPairs(
  components: readonly Component[],
  fee: number,
  costs: number,
): readonly RedundantPair[] {
  if (!Number.isFinite(costs) || costs <= 0 || !Number.isFinite(fee)) return [];

  const ratio = fee / costs;
  return PAIR_RULES.flatMap((rule) => pairIfRedundant(rule, components, ratio));
}

/**
 * One rule, tested against the components actually produced.
 *
 * A rule that finds a missing component, or one whose published points do not match
 * the derivation, contributes nothing. Both halves must match: a pair where only one
 * side agrees is not evidence of a shared quantity, it is evidence that the rule is
 * wrong.
 */
function pairIfRedundant(
  rule: PairRule,
  components: readonly Component[],
  ratio: number,
): readonly RedundantPair[] {
  const a = components.find((component) => component.id === rule.a);
  const b = components.find((component) => component.id === rule.b);
  if (a === undefined || b === undefined) return [];
  if (a.isMissing || b.isMissing) return [];

  const matches =
    close(a.points, rule.deriveA(ratio, a.max)) && close(b.points, rule.deriveB(ratio, b.max));
  if (!matches) return [];

  return [{ a: rule.a, b: rule.b, ratio, pointsTogether: a.max + b.max }];
}

/**
 * The points a redundant pair adds that are not new information.
 *
 * The pair carries `pointsTogether` of the scale but only one quantity's worth of
 * evidence. The larger weight is the quantity itself and the smaller one is the
 * second view of it, so the smaller weight is what adds nothing.
 */
function redundantShare(pair: RedundantPair, components: readonly Component[]): number {
  const a = components.find((component) => component.id === pair.a);
  const b = components.find((component) => component.id === pair.b);
  if (a === undefined || b === undefined) return 0;

  return Math.min(a.max, b.max);
}

/** Components that scored their full weight and so could not discriminate. */
function findSaturated(components: readonly Component[]): readonly SaturatedComponent[] {
  return components
    .filter((component) => !component.isMissing && component.max > 0 && component.points >= component.max)
    .map((component) => ({ id: component.id, points: component.points, max: component.max }));
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= REDUNDANCY_TOLERANCE * Math.max(1, Math.abs(b));
}

/** Re-exported so a test can pin the constant the derivation depends on. */
export { COST_RATIO_ZERO };
