/**
 * Why a live pool's numbers cannot be simulated, measured rather than asserted.
 *
 * ## Why this is a measurement and not a warning
 *
 * The refusal sentence says a live reading is market data rather than evidence, and that is the
 * *contract* reason. It is not the reason a reader looking at this particular pool needs, because
 * the same sentence appears on a healthy pool and on one whose reserve reads `$0.0006` beside
 * `$28 M` of volume. Only one of those two is a broken reading, and a screen that printed the same
 * paragraph for both would be hiding the interesting fact behind the general one.
 *
 * So each finding below is computed from the record's own numbers and printed with the figure it
 * came from. Nothing here decides anything: the run is withheld for every live pool regardless,
 * because the contract is about the *source* and not about the arithmetic. These rows explain what
 * the reader is looking at, and a healthy pool gets an empty list.
 *
 * ## Why the thresholds are named constants
 *
 * A turnover ratio and a price step are both judgements, and a judgement buried in an expression is
 * one nobody can review. They are exported so a test can state the boundary, and so a reader can
 * see the number the finding was measured against rather than trusting a verdict.
 *
 * ## Why a healthy pool produces no findings
 *
 * This is the important half. A panel that always printed three alarming rows would teach a reader
 * to skip it, and the one pool where the numbers really are broken would be met with the same
 * shrug. An empty list means "nothing in this record looks wrong", which is a different and
 * checkable statement.
 *
 * ## Why the missing mechanism is not one of the rows
 *
 * A live record carries no mechanism classification, so the engine can only fall back to the
 * constant-product model. That is a real limitation and it is stated where it cannot be skipped:
 * the pool bar prints `Mechanism unknown` beside the venue, and the model-assumption table names
 * the model. It is not a finding here because it is the same row on *every* live pool — and a row
 * every record prints is the general sentence this panel exists to stop repeating. A reader who
 * learns to skip the mechanism row would skip the reserve row beside it.
 */
import { formatNumberTrimmed, formatUsdFine, missing } from "../../../../core/format/usd.js";
import { candleCountLabel, windowSpanLabel } from "../../../../core/format/window-span.js";
import type { Observation } from "./historical-observations.js";
import type { SizingSubject } from "./sizing-subject.js";

/**
 * A reserve is implausible when one day's volume is this many times the whole pool.
 *
 * Measured live: a PumpSwap pool reported a `$0.00056` reserve beside `$28.4 M` of 24-hour volume —
 * a ratio of about 50 million. No pool turns over its entire reserve ten thousand times in a day,
 * so the figure is not a thin pool; it is a reserve the API did not report correctly.
 */
export const IMPLAUSIBLE_TURNOVER = 10_000;

/**
 * A close this many times the previous one is a discontinuity, not a move.
 *
 * Measured live: the same pool's hourly series stepped from `$0.0000405` to `$0.3109` in fifteen
 * hours — 7,666×. A pool whose price rises four orders of magnitude between two consecutive candles
 * has a series that no simulation can honestly replay.
 */
export const DISCONTINUITY_MULTIPLE = 10;

/** The fewest closes the lookback clamp will accept; below it no window can be simulated. */
const MIN_CLOSES = 7;

/**
 * A reserve below this many dollars cannot support a position of the smallest legal size.
 *
 * Measured live: the Starknet / SOL pool reports `liquidityUsd` of `$0.00056`. The turnover test
 * above cannot catch that case because the same pool's 24-hour volume is also reported as zero —
 * so the ratio is zero and the reserve passes. A sub-dollar reserve beside a `$1,000` position is
 * the whole pool many times over, and the share-of-pool figure computed from it is meaningless.
 * Stating it as a finding is what stops that figure being read as a measurement.
 */
export const DUST_RESERVE_USD = 1;

/** The findings a live record's own numbers support, in the order a reader should meet them. */
export function diagnoseLive(subject: SizingSubject): readonly Observation[] {
  return [
    reserveFinding(subject),
    discontinuityFinding(subject),
    depthFinding(subject),
  ].filter((finding): finding is Observation => finding !== null);
}

/**
 * The reserve against the volume it supposedly served, and against a position of any size.
 *
 * ## Why the two numbers have to be read together
 *
 * Either one alone is unremarkable: a small reserve is a thin pool, and a large volume is a busy
 * one. Only the ratio says the pair cannot both be true, and that is the fact a reader needs before
 * they trust the share-of-pool figure below — which is computed from the reserve.
 *
 * ## Why a sub-dollar reserve is its own finding
 *
 * A pool whose whole reserve is `$0.00056` cannot hold a position of the smallest size this screen
 * accepts, whatever its volume says. The turnover test is silent on it when the volume is also
 * zero, which is exactly the state the measured pool is in — so the dust case needs its own row.
 */
function reserveFinding(subject: SizingSubject): Observation | null {
  const tvl = subject.tvlUsd;
  const volume = subject.volumeUsd24h;

  if (tvl === null) {
    return {
      id: "reserve",
      label: "Reserve",
      value: missing("The response carried no usable reserve figure, so nothing can be checked."),
      note: "The pool's whole reserve as the API reported it.",
    };
  }

  if (tvl === 0) {
    return {
      id: "reserve",
      label: "Reserve",
      value: missing("The API reports a zero reserve for this pool."),
      note: "A pool with no reserve has no liquidity, so a position in it would earn nothing.",
    };
  }

  if (tvl < DUST_RESERVE_USD) {
    return {
      id: "reserve",
      label: "Reserve",
      value: formatUsdFine(tvl),
      note:
        "This pool's whole reserve is under a dollar. No position of the smallest size this " +
        "screen accepts could be a share of it, so the share below is not a measurement.",
    };
  }

  if (volume === null) return null;

  const turnover = volume / tvl;
  if (turnover < IMPLAUSIBLE_TURNOVER) return null;

  return {
    id: "reserve",
    label: "Reserve",
    value: formatUsdFine(tvl),
    note:
      `One day's traded volume is ${formatNumberTrimmed(turnover, 0)}× this reserve. No pool ` +
      "turns its whole reserve over that many times in a day, so the reserve figure is not a " +
      "measurement this screen can use.",
  };
}

/**
 * The largest step between two consecutive closes, when it is large enough to matter.
 *
 * ## Why the ratio rather than a percentage
 *
 * A move from `$0.00004` to `$0.31` is a 766,600% change; stated as a multiple it is 7,666×, which
 * a reader can compare against the threshold. Both are true and the multiple is the one that makes
 * the finding checkable against the constant above.
 */
function discontinuityFinding(subject: SizingSubject): Observation | null {
  const step = largestStep(subject.candles);
  if (step === null) return null;

  if (step.multiple < DISCONTINUITY_MULTIPLE) return null;

  const unit = subject.words.unit;
  return {
    id: "discontinuity",
    label: "Price step",
    value: `${formatNumberTrimmed(step.multiple, 0)}×`,
    note:
      `One ${unit} close to the next multiplies the price by this much. A series that steps that ` +
      "far is not a price history this screen can replay honestly.",
  };
}

/**
 * The biggest ratio between consecutive closes, or `null` when there is no pair to compare.
 *
 * A zero or negative close is skipped rather than divided by: the ratio is undefined there, and the
 * bounds preview already reports that series as unusable. Comparing against the previous close
 * rather than the previous *low* is deliberate — a candle's own high/low span is the width decision
 * the form is making, not a discontinuity between candles.
 */
function largestStep(
  candles: SizingSubject["candles"],
): { readonly multiple: number } | null {
  let largest = 0;

  for (let index = 1; index < candles.length; index += 1) {
    const previous = candles[index - 1]![4];
    const current = candles[index]![4];
    if (!(previous > 0) || !(current > 0)) continue;

    const ratio = Math.max(current / previous, previous / current);
    if (ratio > largest) largest = ratio;
  }

  return largest > 0 ? { multiple: largest } : null;
}

/**
 * How much history the response actually carried.
 *
 * ## Why this is a finding only below the clamp's floor
 *
 * A short series is not a defect: a pool created yesterday has an hour of candles, and that is a
 * fact about the pool. It becomes a finding when it cannot fill the shortest window the lookback
 * clamp accepts, because then no configuration on this screen can be run at all.
 */
function depthFinding(subject: SizingSubject): Observation | null {
  if (subject.candles.length >= MIN_CLOSES) return null;

  const interval = subject.interval;
  return {
    id: "depth",
    label: "History",
    value: missing(
      `The response carried ${candleCountLabel(subject.candles.length, interval)}, and the ` +
        `shortest lookback this screen accepts needs ${String(MIN_CLOSES)}.`,
    ),
    note:
      subject.candles.length === 0
        ? "No candles were returned, so there is no window to replay."
        : `It covers ${windowSpanLabel(subject.candles.length, interval)}.`,
  };
}
