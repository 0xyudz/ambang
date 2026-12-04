/**
 * The Resolution Gap, as sentences.
 *
 * ## The claim this copy has to get right
 *
 * Daily candles cannot see an exit that happens and reverses inside one day. So
 * the daily figures are not *wrong about the closes* — they are right about every
 * close they measured — they are **blind to the intraday path** between them. The
 * hourly arm sees more of that path, which makes the daily exit count a **floor**
 * and the hourly count a better estimate that is still not the truth.
 *
 * Every sentence here therefore says "at least", never "exactly". The measured
 * numbers are: at ±10% on Orca SOL/USDC the daily series reports **1** exit where
 * the hourly series reports **6**; at ±30% it reports **0** where the hourly
 * series reports **4**; on PancakeSwap USDT/USDC at ±1% it reports **0** and
 * **+$16.00** where the hourly series reports **9** and **-$7.11**.
 *
 * ## Why the copy is here and not in the component
 *
 * A component that builds this sentence inline is a component where the qualifier
 * can be dropped in a refactor and nothing fails. As a function, the qualifier is
 * what the tests assert, and `tests/unit/format/resolution-gap-copy.test.ts` pins
 * the "at least" against a real `ResolutionGap`.
 */
import { labelledLine } from "./labelled-line.js";
import { formatPctPoints } from "./pct.js";
import { formatUsd, formatUsdSigned } from "./usd.js";
import { windowSpanLabel } from "./window-span.js";
import type { ResolutionGap, ResolutionUnavailable } from "../types/resolution-gap.js";

/**
 * Why a gap could not be measured, as one sentence.
 *
 * Each reason is a different fact about the data, and collapsing them into "not
 * available" would leave a reader unable to tell a young pool from a bug.
 *
 * A record rather than a `switch`: nine branches put the function over the
 * cyclomatic-complexity budget, and a table makes the exhaustiveness the compiler
 * already checks visible at a glance. Adding a reason to the union fails to compile
 * until it has a sentence here.
 */
const UNAVAILABLE_CLAIM: Readonly<Record<ResolutionUnavailable, string>> = {
  "no-hourly-series":
    "this snapshot records no hourly series, so there is nothing finer to compare against",
  "hourly-starts-after-entry": "the hourly series begins after this position was opened",
  "hourly-ends-before-window": "the hourly series stops before this window ends",
  "entry-price-disagrees":
    "the two series do not share an entry price, so they describe different positions",
  "bounds-disagree": "the two runs produced different bounds, so they are not the same position",
  "window-too-short": "the window is too short to hold enough hourly closes to compare",
  "computation-failed":
    "the hourly comparison could not be computed for this run; this is a defect in the tool, not a property of the position",
};

export function unavailableReason(reason: ResolutionUnavailable): string {
  return UNAVAILABLE_CLAIM[reason];
}

/** `Time` — what the daily series measured, against what the hourly one did. */
export function timeInRangeGapLine(gap: ResolutionGap): string {
  if (gap.timeInRangeGapPp === null) {
    return labelledLine("Time", "not comparable: one of the two series had no closes to measure");
  }

  const daily = formatPctPoints((gap.daily.timeInRange ?? 0) * 100, 1);
  const hourly = formatPctPoints((gap.hourly.timeInRange ?? 0) * 100, 1);
  const direction = gap.timeInRangeGapPp >= 0 ? "more" : "less";

  return labelledLine(
    "Time",
    `${daily} on daily closes, ${hourly} on hourly ones: ${formatPctPoints(Math.abs(gap.timeInRangeGapPp), 1)} ${direction} time in range when watched hourly`,
  );
}

/**
 * `Exits` — the finding, stated as a floor rather than as a correction.
 *
 * The `at least` is load-bearing. The hourly count is not the true count: an exit
 * inside a single hour is invisible to hourly candles too, so the hourly number is
 * the best available estimate and the daily number is a lower bound. Writing
 * "the daily series missed 5 exits" would claim the hourly series found them all.
 */
export function exitGapLine(gap: ResolutionGap): string {
  if (gap.missedExits <= 0) {
    return labelledLine(
      "Exits",
      `the daily series saw all ${count(gap.daily.exitCount)} this window contains at hourly resolution`,
    );
  }

  return labelledLine(
    "Exits",
    `the daily series saw ${count(gap.daily.exitCount)}; hourly closes show ${count(gap.hourly.exitCount)}, so at least ${count(gap.missedExits)} went unseen`,
  );
}

/**
 * `Net` — what the missed exits do to the money, in the same breath.
 *
 * Two cases, and the second is the one worth surfacing: a sign flip means the
 * daily series reports a profit on a position that lost money. That is not a
 * precision difference, it is the answer to the user's question being wrong.
 *
 * When costs were excluded the two nets are identical by construction, and the
 * line says why instead of reporting a difference of zero as if it were a finding.
 */
export function netGapLine(gap: ResolutionGap): string {
  if (!gap.costsIncluded) {
    return labelledLine(
      "Net",
      "unchanged by resolution: costs were excluded, so no rebalance was charged either way",
    );
  }

  const daily = formatUsdSigned(gap.daily.netUsd);
  const hourly = formatUsdSigned(gap.hourly.netUsd);

  if (gap.netSignFlip) {
    return labelledLine(
      "Net",
      `${daily} on daily closes, ${hourly} on hourly ones: the finer series turns a profit into a loss`,
    );
  }

  return labelledLine(
    "Net",
    `${daily} on daily closes, ${hourly} on hourly ones, once the missed rebalances are charged`,
  );
}

/**
 * The window both arms cover, so a reader can see the comparison is like for like.
 *
 * The hourly arm is 23 hours shorter than the daily one by construction: the
 * position did not exist during the first day of the daily window, so the hourly
 * comparison starts at the entry. Saying the span out loud is what stops a reader
 * assuming the two arms covered different amounts of time for another reason.
 *
 * ## Why `shortened` is part of the line
 *
 * The panel compares the longest window the hourly series supports, which is 31
 * days, while the card above it may show 90. A reader who was not told would
 * reasonably assume the panel had checked the whole 90 days. The number is the
 * same either way; the scope is not.
 */
export function windowGapLine(gap: ResolutionGap, shortened: boolean): string {
  const days = (gap.endsAt - gap.openedAt) / 86_400;
  const span = windowSpanLabel(Math.round(days * 24), "hour");
  const entry = formatUsd(gap.entryPrice);
  const held = `the same position opened at ${entry} and held ${span} in both runs`;

  if (!shortened) {
    return labelledLine("Window", `${held}, so only the resolution differs`);
  }

  return labelledLine(
    "Window",
    `${held} \u2014 the longest hourly closes cover, so shorter than the card above`,
  );
}

function count(exits: number): string {
  return exits === 1 ? "1 exit" : `${exits} exits`;
}
