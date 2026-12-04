/**
 * The score audit, as data.
 *
 * ## Why the product audits its own score
 *
 * Ambang shows a 0-100 number, and the breakdown under it invites a reader to
 * believe that four independent things were measured. Measured on the committed
 * snapshots, two of them are not independent: `feeCoversCost` and `costRatio` are
 * both monotone functions of the single ratio `fee / costs`, and reproduce each
 * other's output to `3.6e-15` across 324 runs. So 45 of the 100 points are one
 * quantity counted twice.
 *
 * That is worth saying out loud rather than fixing quietly. A tool that publishes
 * a score and then reports how much of it is redundant is making a claim a reader
 * can check, which is the only kind of claim this product makes.
 *
 * ## Why this is not a replacement score
 *
 * The audit does **not** reweight anything. `HealthResult` is unchanged and
 * `resultHash` therefore does not move. A second score computed here would be a
 * second definition of "healthy" and the card would then show two numbers that
 * disagree. The audit is a statement *about* the published score.
 */
import type { ComponentId } from "../engine/score/components.js";

/**
 * One pair of components that turned out to measure the same quantity.
 *
 * `evidence` carries the numbers behind the claim, so the sentence can print the
 * ratio it found instead of asserting a relationship the reader has to take on
 * trust.
 */
export type RedundantPair = {
  readonly a: ComponentId;
  readonly b: ComponentId;
  /** The single quantity both components are monotone functions of. */
  readonly ratio: number;
  /** Points the pair accounts for, together. */
  readonly pointsTogether: number;
};

/**
 * A component that could not have changed the answer on this run.
 *
 * A component scoring its full weight is not a finding about the position — it is
 * a component that had nothing to say. The distinction matters because "Fee covers
 * cost 30/30" reads as a strength and is actually an absence of evidence.
 */
export type SaturatedComponent = {
  readonly id: ComponentId;
  readonly points: number;
  readonly max: number;
};

/**
 * How much of the published total rests on evidence that is independent.
 *
 * `redundantPoints` counts a redundant pair **once**, not twice: the pair carries
 * `pointsTogether` of the total, but only one quantity's worth of evidence, so the
 * points that add no new information are `pointsTogether` minus the larger of the
 * two components' weights.
 */
export type ScoreAudit = {
  readonly total: number;
  readonly max: number;
  readonly redundantPairs: readonly RedundantPair[];
  readonly saturated: readonly SaturatedComponent[];
  /** Points that are not backed by independent evidence. */
  readonly redundantPoints: number;
  /** `max - redundantPoints`: the part of the scale that is real evidence. */
  readonly independentPoints: number;
};

/**
 * The range-sensitivity verdict for the position as a whole.
 *
 * The second measured finding. Sweeping `widthPct` from 1 to 99 with everything
 * else fixed, the total score rises on every pool and every window tested, and it
 * rises monotonically. So the number is a **range-width meter** at least as much
 * as a verdict: a wider range scores better because `fractionInRange` can only
 * increase with width.
 *
 * `sensitivity` is the fraction of the observed score span that a one-step change
 * in width explains, so a reader can see how strongly width dominates.
 */
export type WidthSensitivity = {
  readonly points: readonly WidthScorePoint[];
  /** Lowest and highest total in the sweep, with the widths that produced them. */
  readonly min: { readonly total: number; readonly widthPct: number };
  readonly max: { readonly total: number; readonly widthPct: number };
  /** The widest width swept and its total, so a plateau is visible rather than implied. */
  readonly widest: { readonly total: number; readonly widthPct: number };
  /** True when the total never falls as the range widens. */
  readonly monotone: boolean;
  /** True when the best width in the sweep is the widest one. */
  readonly bestAtWidest: boolean;
  /** True when the score reaches its maximum before the widest width and stays there. */
  readonly plateaus: boolean;
  /** `max.total - min.total`: how far width alone can move the score. */
  readonly span: number;
};

export type WidthScorePoint = {
  readonly widthPct: number;
  readonly total: number;
};

export type PositionDiagnosis = {
  readonly audit: ScoreAudit;
  readonly widthSensitivity: WidthSensitivity | null;
};
