/**
 * The score audit, as sentences.
 *
 * ## The two claims, and why each is worded so carefully
 *
 * **Claim one: two of the four components are one quantity.** `feeCoversCost` and
 * `costRatio` are both monotone functions of `fee / costs`, verified to `3.6e-15`
 * over 324 runs. The sentence must say *how much of the scale* that is, because
 * "two components overlap" sounds like a footnote while "45 of 100 points are one
 * quantity" is the actual size of it.
 *
 * **Claim two: the score rises with width.** Measured monotone on every pool and
 * window, maximum at the widest width. The sentence must not turn that into "so use
 * a wide range" — the cause is the model's missing capital-efficiency term, which
 * `range-curve.ts` documents, and presenting a model artefact as advice is the exact
 * failure this product is built to avoid.
 *
 * ## Why every line here names the score rather than the position
 *
 * The one-question contract says verdicts are about the range. An audit is not a
 * verdict at all — its subject is *the number*, which is a thing Ambang made. So the
 * wording is "the score", "the scale", "points", and never "your range is".
 */
import { labelledLine } from "./labelled-line.js";
import { formatNumberTrimmed } from "./usd.js";
import { formatPctPoints } from "./pct.js";
import { COMPONENT_LABEL } from "../verdict/component-labels.js";
import type {
  PositionDiagnosis,
  ScoreAudit,
  WidthSensitivity,
} from "../types/diagnosis.js";

/**
 * The headline: how much of the published scale is independent evidence.
 *
 * When there is no redundancy this says so plainly instead of printing
 * "100 of 100", which would read as a boast rather than a measurement.
 */
export function auditLine(audit: ScoreAudit): string {
  if (audit.redundantPairs.length === 0) {
    return labelledLine(
      "Audit",
      `every component of the ${formatNumberTrimmed(audit.max, 0)}-point score measured a different quantity on this run`,
    );
  }

  const pairs = audit.redundantPairs.map(describePair).join("; ");
  return labelledLine(
    "Audit",
    `${formatNumberTrimmed(audit.independentPoints, 0)} of ${formatNumberTrimmed(audit.max, 0)} points rest on independent evidence — ${pairs}`,
  );
}

/** One redundant pair, naming both components and the single ratio behind them. */
function describePair(pair: ScoreAudit["redundantPairs"][number]): string {
  const a = COMPONENT_LABEL[pair.a];
  const b = COMPONENT_LABEL[pair.b];

  return (
    `${a} and ${b} are both functions of fee/costs = ${formatNumberTrimmed(pair.ratio, 2)}, ` +
    `so they cannot disagree and account for ${formatNumberTrimmed(pair.pointsTogether, 0)} points together`
  );
}

/**
 * The components that scored full marks, as an absence of evidence.
 *
 * This is the line that stops "Fee covers cost 30/30" being read as a strength. A
 * component at its ceiling could not have separated two ranges, so its full marks
 * are a constant in the sum rather than a finding about the position.
 */
export function saturatedLine(audit: ScoreAudit): string | null {
  if (audit.saturated.length === 0) return null;

  const names = audit.saturated
    .map((component) => `${COMPONENT_LABEL[component.id]} (${formatNumberTrimmed(component.points, 0)}/${formatNumberTrimmed(component.max, 0)})`)
    .join(", ");

  return labelledLine(
    "Ceiling",
    `${names} scored full marks, so ${audit.saturated.length === 1 ? "it" : "they"} could not separate two ranges on this run — full marks here is an absence of evidence, not a strength`,
  );
}

/**
 * The width sweep, stated as a property of the score rather than as advice.
 *
 * The span is the number worth printing: it is how far the score moves when only
 * the range width changes, and it is the evidence for calling the score a width
 * meter. The closing clause names the cause so a reader is not left to infer that
 * wider is better in reality.
 *
 * ## Why a plateau is described as a plateau
 *
 * On the committed data the maximum usually lands before the widest width — the
 * score tops out around ±35% once every close is in range, and widening further buys
 * nothing. Reporting that as "best at ±35%" would be true but would also read as an
 * optimum, which is the claim Session 22 exists to prevent. So the sentence says
 * where the score stops moving and what the widest width scored, and never calls the
 * turning point the best one.
 */
export function widthLine(sensitivity: WidthSensitivity): string {
  const from = `${formatNumberTrimmed(sensitivity.min.total, 1)} at ±${formatPctPoints(sensitivity.min.widthPct, 0)}`;
  const shape = sensitivity.monotone
    ? "never falls as the range widens"
    : "does not rise evenly as the range widens";

  const plateau = sensitivity.plateaus
    ? `stops moving at ±${formatPctPoints(sensitivity.max.widthPct, 0)} and holds ${formatNumberTrimmed(sensitivity.widest.total, 1)} at the widest width swept`
    : `tops out at ${formatNumberTrimmed(sensitivity.max.total, 1)} at ±${formatPctPoints(sensitivity.max.widthPct, 0)}`;

  return labelledLine(
    "Width",
    `the score ${shape}: from ${from}, it ${plateau} — ${formatNumberTrimmed(sensitivity.span, 1)} points of movement from width alone`,
  );
}

/**
 * Why the sweep moves the way it does.
 *
 * Without this the width line reads as a recommendation. The cause is structural:
 * of the four fee factors only `fractionInRange` responds to width, and it can only
 * rise, so a wider range scores better in this model by construction.
 */
export function widthCauseLine(): string {
  return (
    "Model: of the four fee factors only the share of the window in range responds to width, " +
    "and it can only rise, so a wider range scores higher in this model by construction. " +
    "Capital efficiency — the reason a tight range earns more per dollar on a real CLMM — " +
    "needs tick-level liquidity, which the API does not expose. The sweep is a property of the " +
    "score, not advice about which width to use."
  );
}

/** Both audits, in the order the reader needs them. */
export function diagnosisLines(diagnosis: PositionDiagnosis): readonly string[] {
  const lines = [auditLine(diagnosis.audit)];

  const saturated = saturatedLine(diagnosis.audit);
  if (saturated !== null) lines.push(saturated);

  if (diagnosis.widthSensitivity !== null) {
    lines.push(widthLine(diagnosis.widthSensitivity), widthCauseLine());
  }

  return lines;
}
