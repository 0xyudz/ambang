/**
 * The fee audit, as sentences.
 *
 * ## What the model actually does, and where it is wrong
 *
 * The daily fee is `volume * feeTier * share * fractionInRange`, and the fraction is
 * the overlap of the candle's **high–low span** with the band, divided by the span.
 * A candle says four prices and one volume and nothing about *when* the price was at
 * each, so the model treats time as spread evenly across the span. That is the
 * largest approximation in the product, and this panel is the only place it is
 * checked against trades that actually happened.
 *
 * Measured on the two recorded days, at a $1,000 position:
 *
 *   - **Orca, ±30%**: the model charged **$15.39**; the tape shows **at least
 *     $5.49**. The band's upper edge sat near where the day's candles were, so the
 *     span overlap claimed half a day in range while the price spent far less of it
 *     there. The model **overcharged 2.8x**.
 *   - **PancakeSwap, ±1%**: the model charged **$0.78**; the tape shows **$1.05**.
 *     Here the span crossed the band's edge, so the overlap under-credited the time
 *     actually spent inside. The model **undercharged 35%**.
 *   - **PancakeSwap, ±2% and wider**: **$1.14** against **$1.14**. The band contains
 *     the whole candle, the fraction is exactly 1, and the two agree to 0.04%. The
 *     model is right here, and saying so is as important as reporting the failures.
 *
 * So the error is not a constant offset that a calibration could remove. Its sign
 * depends on which bound the day's span crossed, which is why the panel prints the
 * two figures rather than a correction factor.
 *
 * ## Why every measured figure says "at least" when the tape is a prefix
 *
 * An Orca day needs more pages than a run's quota allows, so that tape covers 69% of
 * the day. The measured fee is therefore a floor. Printing it as an exact value
 * would be the same overclaim the model makes, only in the other direction.
 *
 * ## Why the subject is the fee and not the position
 *
 * The panel reports what a number was worth, never whether the range is good. The
 * one-question contract allows this because the subject is the model's arithmetic,
 * not the reader's position.
 */
import { labelledLine } from "./labelled-line.js";
import { formatUsd, formatUsdCompact } from "./usd.js";
import { formatPct, formatPctPoints, formatRatio } from "./pct.js";
import type { FeeAudit, FeeAuditOutcome, FeeAuditUnavailable } from "../types/fee-audit.js";

/** Two figures within this fraction of each other are treated as agreeing. */
const AGREEMENT_TOLERANCE = 0.005;

/**
 * The two fees, side by side, with the gap between them.
 *
 * The estimate is printed first because it is the number the card already showed:
 * the reader has seen it, and this line is the correction.
 *
 * Three shapes, because `ratio === null` is not one case. A model that charged
 * nothing because nothing traded inside the band agrees with the tape; a model that
 * charged nothing while volume traded inside it missed the day. Printing one
 * sentence for both would turn agreement into a finding.
 */
export function feeGapLine(outcome: FeeAudit): string {
  const { gap } = outcome;
  const bound = gap.complete ? "" : "at least ";

  if (gap.ratio === null && gap.measuredUsd === 0) {
    return labelledLine(
      "Tape",
      `the model charged ${formatUsd(0)} for ${outcome.day} and the trade tape agrees: no recorded ` +
        "volume traded inside this band, so there was nothing to earn",
    );
  }

  if (gap.ratio === null) {
    return labelledLine(
      "Tape",
      `the model charged ${formatUsd(gap.estimatedUsd)} for ${outcome.day}, but the trade tape shows ` +
        `${bound}${formatUsd(gap.measuredUsd)} of fee from ` +
        `${formatUsdCompact(outcome.measured.volumeInBandUsd)} of volume traded inside the band — ` +
        "the candle's span never overlapped it, so the model saw none of it",
    );
  }

  return labelledLine(
    "Tape",
    `the model charged ${formatUsd(gap.estimatedUsd)} for ${outcome.day} and the trade tape ` +
      `shows ${bound}${formatUsd(gap.measuredUsd)} — ${formatRatio(gap.ratio)} the model's figure`,
  );
}

/**
 * Which way the model was wrong, in one clause.
 *
 * Four states, and the middle two matter most: a model that is right is a result,
 * not an absence. Collapsing agreement into "no discrepancy found" would hide that
 * the audit ran and agreed.
 */
export function feeGapVerdictLine(outcome: FeeAudit): string {
  const { gap } = outcome;

  if (gap.ratio === null && gap.measuredUsd === 0) {
    return labelledLine("Direction", "the two agree: the band was empty and the model charged nothing for it");
  }

  if (gap.ratio === null) {
    return labelledLine("Direction", "the model undercharged: it charged nothing for volume that traded");
  }

  if (Math.abs(gap.ratio - 1) <= AGREEMENT_TOLERANCE) {
    return labelledLine(
      "Direction",
      `the two agree within ${formatPct(AGREEMENT_TOLERANCE, 1)} on this day, which is what a band ` +
        "containing the whole candle should produce",
    );
  }

  return gap.ratio > 1
    ? labelledLine("Direction", "the model undercharged on this day")
    : labelledLine("Direction", "the model overcharged on this day");
}

/**
 * How much of the day the tape actually saw.
 *
 * Without this line the measured fee looks exact, and a reader comparing it to the
 * model would not know the tape is a prefix. It is the disclosure that makes the
 * "at least" in the line above checkable.
 */
export function tapeCoverageLine(outcome: FeeAudit): string {
  const { measured } = outcome;
  const coverage = formatPct(measured.coverage, 1);
  const band = `±${formatPctPoints(bandWidthPct(outcome), 0)}`;

  if (measured.complete) {
    return labelledLine(
      "Coverage",
      `the tape for ${outcome.day} is complete: ${coverage} of the day's candle volume, so the measured ` +
        `fee is a measurement rather than a floor. Band ${band}: [${formatUsd(outcome.lower)}, ${formatUsd(outcome.upper)}]`,
    );
  }

  return labelledLine(
    "Coverage",
    `the tape for ${outcome.day} covers ${coverage} of the day's candle volume, because one day needs ` +
      "more pages than a run's quota allows — so the measured fee is a floor, not a total. " +
      `Band ${band}: [${formatUsd(outcome.lower)}, ${formatUsd(outcome.upper)}]`,
  );
}

/** The band's half-width, recovered from its bounds, for the label. */
function bandWidthPct(outcome: FeeAudit): number {
  const mid = (outcome.lower + outcome.upper) / 2;
  return ((outcome.upper - outcome.lower) / 2 / mid) * 100;
}

/**
 * Why the audit could not run.
 *
 * A table rather than a `switch`, because each reason needs a sentence long enough
 * that a `switch` would push the function past the complexity budget.
 * `no-volume-in-band` is the one that must not read as a failure: it says no bucket
 * of the tape lay inside this band, which is a fact about the measurement — most
 * often that the band sits above or below where the price actually traded.
 */
const UNAVAILABLE_CLAIM: Readonly<Record<FeeAuditUnavailable, string>> = {
  "no-tape":
    "Not measured: no trade tape is recorded for this pool and day. The fee above is the model's " +
    "estimate, and nothing here has checked it against actual trades.",
  "no-volume-in-band":
    "Not measured: the band is narrower than a single price bucket of the recorded tape, so the tape " +
    "cannot resolve whether anything traded inside it. That is a limit of the recording, not a finding " +
    "that the band earned nothing.",
  "no-share":
    "Not measured: the position's share of the pool could not be derived from the recorded TVL, so the " +
    "tape's volume cannot be attributed to this position.",
};

export function feeAuditUnavailableLine(reason: FeeAuditUnavailable): string {
  return labelledLine("Tape", UNAVAILABLE_CLAIM[reason]);
}

/** Every line the panel shows, in the order the reader needs them. */
export function feeAuditLines(outcome: FeeAuditOutcome): readonly string[] {
  if (outcome.kind === "unavailable") return [feeAuditUnavailableLine(outcome.reason)];

  return [feeGapLine(outcome), feeGapVerdictLine(outcome), tapeCoverageLine(outcome)];
}
