/**
 * How much of the score is a range-width meter.
 *
 * ## The finding
 *
 * Sweeping `widthPct` from 1 to 99 with size, window, model and fee tier fixed, the
 * published total rises **monotonically** on every pool and every window tested, and
 * its maximum sits at the widest width. On Orca at 30 days it runs 44.5 -> 99.0; on
 * PancakeSwap at 90 days, 89.9 -> 97.0.
 *
 * The cause is the same one `core/engine/curve/range-curve.ts` documents: of the four
 * fee factors only `fractionInRange` responds to width, and it can only rise. So the
 * score cannot rank two ranges the way a reader assumes it does — a wider range
 * scores better, always, and the number is therefore partly a description of width.
 *
 * ## What this module is careful not to say
 *
 * It does not say the score is meaningless, and it does not name a best width. The
 * monotone sweep is a property of the model's missing capital-efficiency term, not a
 * recommendation, and the copy that consumes this data must not present the widest
 * width as the answer. The one thing it *can* honestly report is the span: how far
 * width alone moves the number.
 */
import { computePositionHealth } from "../score/position-health.js";
import type { HealthResult } from "../score/position-health.js";
import type { AmbangConfig } from "../../types/config.js";
import type { Summary } from "../../types/simulate-io.js";
import type { WidthScorePoint, WidthSensitivity } from "../../types/diagnosis.js";

/**
 * The score at every width, reusing the components that do not depend on width.
 *
 * ## Why this does not re-run `simulate`
 *
 * `timeInRange` is the only component that responds to width in a way the score
 * sees, and it is exactly the component `fractionInRange` already produced. So the
 * caller supplies one function that returns the time in range at a given width, and
 * everything else is held at the measured summary. Re-running the whole engine 99
 * times would produce the same curve at a hundred times the cost, and — worse — it
 * would let the curve disagree with the card if the engine ever changed in between.
 *
 * `fee` is held fixed rather than re-derived. That is deliberate and it is the
 * conservative choice: it makes the sweep report the score's response to width
 * **alone**, which is the question being asked. Re-deriving the fee would fold the
 * volume-in-range effect into the answer and the two effects could not be separated.
 */
export type WidthSweepInput = {
  readonly summary: Summary;
  readonly config: AmbangConfig;
  readonly widths: readonly number[];
  /** The time in range at one width, or `null` when the engine refused it. */
  readonly timeInRangeAt: (widthPct: number) => number | null;
};

export function widthSensitivity(input: WidthSweepInput): WidthSensitivity | null {
  const points = scoreAtEachWidth(input);
  if (points.length < 2) return null;

  const totals = points.map((point) => point.total);
  const minIndex = indexOfMin(totals);
  const maxIndex = indexOfMax(totals);
  const lastIndex = points.length - 1;

  return {
    points,
    min: endpoint(points, totals, minIndex),
    max: endpoint(points, totals, maxIndex),
    widest: endpoint(points, totals, lastIndex),
    monotone: isMonotone(totals),
    bestAtWidest: maxIndex === lastIndex,
    // A plateau means the maximum is reached before the widest width and the score
    // then holds. On the committed data this is the common case: the score tops out
    // around ±35% because every close is in range from there on, and the extra width
    // buys nothing. Saying "best at the widest width" would overstate what happened.
    plateaus: maxIndex < lastIndex && (totals[lastIndex] ?? 0) >= (totals[maxIndex] ?? 0) - 1e-9,
    span: (totals[maxIndex] ?? 0) - (totals[minIndex] ?? 0),
  };
}

/** One `{ total, widthPct }` pair, read from parallel arrays by index. */
function endpoint(
  points: readonly WidthScorePoint[],
  totals: readonly number[],
  index: number,
): { readonly total: number; readonly widthPct: number } {
  return { total: totals[index] ?? 0, widthPct: points[index]?.widthPct ?? 0 };
}

/** One score per width the engine could evaluate. */
function scoreAtEachWidth(input: WidthSweepInput): readonly WidthScorePoint[] {
  const points: WidthScorePoint[] = [];

  for (const widthPct of input.widths) {
    const timeInRange = input.timeInRangeAt(widthPct);
    if (timeInRange === null) continue;

    const health = computePositionHealth({ ...input.summary, timeInRange }, input.config);
    if (!health.isComplete) continue;

    points.push({ widthPct, total: health.total });
  }

  return points;
}

/**
 * True when no step falls.
 *
 * `1e-9` of slack rather than a strict comparison: two widths whose scores differ
 * only in the last bits are the same score, and a strict test would report a
 * non-monotone sweep on floating-point noise. The claim being made is about shape,
 * not about bit-exactness.
 */
function isMonotone(totals: readonly number[]): boolean {
  for (let index = 1; index < totals.length; index += 1) {
    const previous = totals[index - 1] ?? 0;
    const current = totals[index] ?? 0;
    if (current < previous - 1e-9) return false;
  }
  return true;
}

function indexOfMin(values: readonly number[]): number {
  let best = 0;
  for (let index = 1; index < values.length; index += 1) {
    if ((values[index] ?? 0) < (values[best] ?? 0)) best = index;
  }
  return best;
}

function indexOfMax(values: readonly number[]): number {
  let best = 0;
  for (let index = 1; index < values.length; index += 1) {
    if ((values[index] ?? 0) > (values[best] ?? 0)) best = index;
  }
  return best;
}

/** Re-exported so a caller can type against the same shape the audit returns. */
export type { HealthResult };
