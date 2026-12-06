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
 *   - **PancakeSwap, ±1%**: the model charged **$0.78**; the tape shows **$1.13**.
 *     Here the span crossed the band's edge, so the overlap under-credited the time
 *     actually spent inside. The model **undercharged 31%**. The tape is complete, so
 *     this is a measurement and not a floor.
 *   - **PancakeSwap, ±2% and wider**: **$1.14** against **$1.14**. The band contains
 *     the whole candle, the fraction is exactly 1, and the two agree to 0.04%. The
 *     model is right here, and saying so is as important as reporting the failures.
 *   - **Orca, ±30%**: the model charged **$15.39**; the tape shows **at least
 *     $10.99**. This one is a floor, and the distinction is not academic: the tape
 *     covers 69.36% of the day, and normalising the measured figure to a full day
 *     gives **$15.84** — so the model is within 3% here, and the ratio the panel
 *     prints is an artefact of the prefix rather than a finding about the model.
 *     See `docs/findings-phase3.md`.
 *
 * So the error is not a constant offset that a calibration could remove. Its sign
 * depends on which bound the day's span crossed, which is why the panel prints the
 * two figures rather than a correction factor — and why it prints "at least"
 * whenever the tape is incomplete.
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
import type { TapeCoverage } from "../engine/tape/tape-coverage.js";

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
 *
 * ## Why a floor can only prove one direction
 *
 * `ratio = measured / estimated`, and `measured` is a **floor** whenever the tape is
 * a prefix. That asymmetry is not symmetric:
 *
 *   - `ratio > 1` proves the model undercharged, because the true measured figure is
 *     at least this one, so it is at least this much larger.
 *   - `ratio < 1` proves **nothing**. The true measured figure could be `0.71×` the
 *     model's or `3×` it; the floor is consistent with both.
 *
 * The Orca ±30% case is exactly this. The tape floor is `$10.99` from 69.36% of the
 * day; normalised it is `$15.84` against the model's `$15.39`. So the model is
 * **2.8% low**, and a panel reading the raw ratio would have printed
 * "the model overcharged" — the opposite of what the measurement says. The prefix,
 * not the arithmetic, decided the verdict.
 *
 * So an incomplete tape with `ratio < 1` reports that the direction is not
 * established and says why. Reporting a direction it cannot support would be the
 * same defect as a clamped coverage ratio: a number printed as if it meant
 * something the data does not contain.
 */
export function feeGapVerdictLine(outcome: FeeAudit): string {
  const { gap } = outcome;

  if (gap.ratio === null) return nullRatioVerdict(outcome);

  if (Math.abs(gap.ratio - 1) <= AGREEMENT_TOLERANCE) {
    return labelledLine(
      "Direction",
      `the two agree within ${formatPct(AGREEMENT_TOLERANCE, 1)} on this day, which is what a band ` +
        "containing the whole candle should produce",
    );
  }

  if (gap.ratio > 1) return labelledLine("Direction", "the model undercharged on this day");
  if (!gap.complete) return floorVerdict(outcome);

  return labelledLine("Direction", "the model overcharged on this day");
}

/**
 * `ratio === null` means the model charged nothing, which is two different claims.
 *
 * A band the price never entered and a day the model missed entirely both produce a
 * zero estimate, and the tape tells them apart: no volume in the band is agreement,
 * volume in the band is a missed day.
 */
function nullRatioVerdict(outcome: FeeAudit): string {
  return outcome.gap.measuredUsd === 0
    ? labelledLine(
        "Direction",
        "the two agree: the band was empty and the model charged nothing for it",
      )
    : labelledLine("Direction", "the model undercharged: it charged nothing for volume that traded");
}

/**
 * `ratio < 1` on a tape that does not cover the whole day.
 *
 * The measured figure is a floor, so it cannot say which side of the model's figure
 * the true value falls on. Naming the coverage is what makes the non-answer
 * checkable rather than merely cautious.
 */
function floorVerdict(outcome: FeeAudit): string {
  const { coverage } = outcome.measured;
  const seen =
    coverage.clamped === null
      ? "is a floor"
      : `covers only ${formatPct(coverage.clamped, 1)} of the day and is a floor`;

  return labelledLine(
    "Direction",
    `the tape measured less than the model charged, but it ${seen}: a floor cannot establish the ` +
      "direction, because the volume it did not record may carry the measured fee past the model's " +
      "figure. Read the two amounts, not their ratio",
  );
}

/**
 * How much of the day the tape actually saw, and why the two volumes differ.
 *
 * Without this line the measured fee looks exact, and a reader comparing it to the
 * model would not know the tape is a prefix. It is the disclosure that makes the
 * "at least" in the line above checkable.
 *
 * ## Why the ratio can exceed 100% and the copy says so
 *
 * `coverage` used to be a bare ratio, and the complete PancakeSwap tape measured
 * `1.000367` — $1,006,864.28 of tape volume against a candle volume of
 * $1,006,495.14. Printing "100.04% of the day" describes a day that cannot exist,
 * and clamping to 100% hides the $369.13. The excess is the ordinary disagreement
 * between two measurement pipelines — the tape sums per-trade `volume_in_usd`, the
 * candle sums whatever the OHLCV aggregator recorded — so the line states the
 * excess and names the cause instead of quietly normalising it away.
 */
export function tapeCoverageLine(outcome: FeeAudit): string {
  const { coverage } = outcome.measured;
  const band =
    `Band ±${formatPctPoints(bandWidthPct(outcome), 0)}: ` +
    `[${formatUsd(outcome.lower)}, ${formatUsd(outcome.upper)}]`;

  return labelledLine("Coverage", `${coverageClause(outcome.day, coverage)}. ${band}`);
}

/**
 * The coverage sentence, without the band.
 *
 * Split out because the causes need different explanations and the band is the same
 * either way; keeping them together pushed this past the complexity budget and made
 * the band string appear twice.
 *
 * The `no-candle-volume` branch is first and has no percentage in it, because there
 * is no denominator. That is the whole reason the coverage is a union: the type
 * rules out `formatPct(null)` rather than trusting this function to remember.
 */
function coverageClause(day: string, coverage: TapeCoverage): string {
  if (coverage.cause === "no-candle-volume") {
    return (
      `the candle for ${day} records no volume, so there is no day volume to compare the tape ` +
      "against and the measured fee cannot be expressed as a share of the day"
    );
  }

  if (coverage.cause === "prefix") {
    return (
      `the tape for ${day} covers ${formatPct(coverage.clamped, 1)} of the day's candle volume and ` +
      "stopped at the run's page quota, so it is a prefix of the day: the measured fee is a floor, " +
      "not a total"
    );
  }

  if (coverage.exceededOne) {
    return (
      `the tape for ${day} is complete and sums to ${formatUsd(coverage.tapeVolumeUsd)} against a ` +
      `candle volume of ${formatUsd(coverage.candleVolumeUsd)} — 100% of the day plus ` +
      `${formatUsd(coverage.tapeVolumeUsd - coverage.candleVolumeUsd)}. The two come from separate ` +
      "pipelines (per-trade volume against the OHLCV aggregator), so a small excess is a measurement " +
      "difference rather than a day that traded more than it contained; the measured fee is a " +
      "measurement rather than a floor"
    );
  }

  return (
    `the tape for ${day} is complete: ${formatPct(coverage.clamped, 1)} of the day's candle ` +
    "volume, so the measured fee is a measurement rather than a floor"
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
