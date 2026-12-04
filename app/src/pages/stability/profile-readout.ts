/**
 * What the readout says for the period the reader is on.
 *
 * ## Why the readout exists when every point already prints its share
 *
 * The point's number says *what* the share was. The readout says what it was
 * *computed over*: how many starting points, and whether any windows were refused.
 * A share over 27 windows and a share over 212 are not equally strong evidence, and
 * the chart draws them as the same size dot. This is the one place with room to say
 * so.
 *
 * ## Why an unmeasured period says why
 *
 * "—" on the chart is a refusal, and a refusal without a reason is indistinguishable
 * from a bug. The reason is built from the period's own counts, so the sentence
 * cannot disagree with the numbers behind it.
 */
import { formatPctPoints } from "../../../../core/format/pct.js";
import { unmeasurableReason } from "../../../../core/format/stability-copy.js";
import type { PeriodPoint, PeriodProfile } from "../../../../core/format/period-profile.js";

/** The instruction shown before the reader has chosen a period. */
export const PROFILE_IDLE =
  "Hover a point, or focus the chart and use the left and right arrow keys, to read the sample behind it.";

export function periodReadout(
  profile: PeriodProfile,
  selected: number | null,
  minWindows: number,
): string {
  if (selected === null) return PROFILE_IDLE;

  const point = profile.points[selected];
  if (point === undefined) return PROFILE_IDLE;

  const label = `±${formatPctPoints(profile.widthPct, 0)} held for ${String(point.windowDays)} days`;

  if (point.survival === null) {
    return `${label}: not measured. ${unmeasurableReason(point.windowDays, point.windows, point.failures, minWindows)}`;
  }

  return `${label}: ${formatPctPoints(point.survival * 100, 0)} of ${describeWindows(point)} ended ahead after costs.`;
}

/**
 * The sample, in words.
 *
 * `1 starting point` rather than `1 starting points`, because the singular case is
 * the one where the sample is so thin that the sentence must not read as boilerplate.
 */
function describeWindows(point: PeriodPoint): string {
  const base = `${String(point.windows)} starting ${point.windows === 1 ? "point" : "points"}`;
  if (point.failures === 0) return base;

  return `${base} (${String(point.failures)} more could not be simulated and are not counted)`;
}
