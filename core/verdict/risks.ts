/**
 * The risks a range carries, generated from the summary rather than written by a
 * template.
 *
 * ## Why this is in `core/` and not in the component
 *
 * "Which risks exist, and in what order" is a judgement about the simulation
 * output. If the component decided it, the order would be whatever the JSX
 * happened to list, and a position with a negative net could appear after a
 * position with three rebalances. So each risk carries a **severity** in `[0, 1]`
 * and the list is sorted by it. The component renders what it is given.
 *
 * ## Every risk is about the range
 *
 * No rule here mentions the token. Each one is a statement about what this
 * position did over this window: how long it sat outside its own bounds, whether
 * its fees ever covered its costs, how many times it had to be moved, and whether
 * it lost money. That is the one-question contract, enforced by the input type:
 * a `Summary` has no token fields to leak.
 *
 * ## Why a risk can be absent
 *
 * A rule returns `null` when the thing it measures is not a risk, and that is not
 * the same as a severity of zero. A position that was in range every day has no
 * "time outside" risk — it does not have a zero-severity one. The distinction
 * matters because the empty list is a claim: `No risk detected in this window.`
 */
import { formatPctPoints } from "../format/pct.js";
import { formatUsd, formatUsdWhole } from "../format/usd.js";
import { windowSpanLabel } from "../format/window-span.js";
import type { Summary } from "../types/simulate-io.js";

export type Risk = {
  /** `0..1`. Higher is more serious. Used only for ordering, never displayed. */
  readonly severity: number;
  /** One clause, lowercase, ready to join with ` · `. */
  readonly text: string;
};

/** Rebalance counts are not a bounded scale, so this is where one count stops being noise. */
const REBALANCES_AT_FULL_SEVERITY = 10;

type Rule = (summary: Summary) => Risk | null;

/**
 * Every rule, in tie-break order.
 *
 * The order of this array is the order of equal-severity risks, so it is a
 * deliberate second key rather than an accident of how the code was typed: a
 * position that lost money and also left its range is described money-first.
 */
const RULES: readonly Rule[] = [
  lostMoney,
  feesNeverCoveredCosts,
  timeOutsideRange,
  slowCostThreshold,
  manyRebalances,
];

export function risksFrom(summary: Summary): readonly Risk[] {
  const risks = RULES.map((rule) => rule(summary)).filter((risk): risk is Risk => risk !== null);

  // Sorted by severity, then by rule order. `indexOf` would be quadratic and
  // would depend on object identity; the map below keeps the original position
  // so the tie-break is explicit.
  return risks
    .map((risk, position) => ({ risk, position }))
    .sort((a, b) => b.risk.severity - a.risk.severity || a.position - b.position)
    .map((entry) => entry.risk);
}

/** The sentence under the verdict, or the empty-window claim when there is nothing to say. */
export function riskSentence(risks: readonly Risk[]): string {
  if (risks.length === 0) return "No risk detected in this window.";

  const count = risks.length === 1 ? "1 risk" : `${risks.length} risks`;
  return `${count}: ${risks.map((risk) => risk.text).join(" \u00b7 ")}`;
}

/** The most serious thing the position did, and it is not a percentage of anything. */
function lostMoney(summary: Summary): Risk | null {
  if (summary.netUsd >= 0) return null;

  return {
    severity: 1,
    text:
      `net ${formatUsd(summary.netUsd)} on ${formatUsdWhole(summary.sizeUsd)}: ` +
      "the position lost money over this window",
  };
}

/**
 * Fees that never reached `|IL| + entry + exit` inside the window.
 *
 * This is the strongest single finding the summary can carry, so it outranks the
 * time-outside risk: a position can be out of range for a month and still pay for
 * itself, but one whose fees never cover its costs has already failed at the only
 * thing a range is for.
 */
function feesNeverCoveredCosts(summary: Summary): Risk | null {
  if (summary.breakEvenDay !== null) return null;

  return {
    severity: 1,
    text:
      "fees never covered the cost threshold in " +
      windowSpanLabel(summary.daysSimulated, summary.interval),
  };
}

/**
 * Time spent outside the bounds, as a share of the window.
 *
 * A percentage that rounds to `0%` is not listed: the sentence would claim a risk
 * and then report none. The check is on the rendered text rather than on a
 * hand-picked threshold, so the rule and the copy can never disagree.
 */
function timeOutsideRange(summary: Summary): Risk | null {
  if (summary.timeInRange === null) return null;

  const outsidePct = (1 - summary.timeInRange) * 100;
  const rendered = formatPctPoints(outsidePct, 0);
  if (rendered === formatPctPoints(0, 0)) return null;

  return { severity: 1 - summary.timeInRange, text: `${rendered} of time outside the range` };
}

/**
 * How late in the window the position paid for itself.
 *
 * ## Why there is a floor, and why it is a third of the window
 *
 * "Cost threshold 5 days" is not a risk, it is a good outcome: the position paid
 * for its own entry inside the first week. Listing it would put a warning label
 * on every healthy position, and a list that always has something in it is a list
 * nobody reads. So the rule only fires once the threshold lands past the first
 * third of the window — by then most of the window has been spent working off the
 * fixed cost of getting in, and what is left to earn is less than what was
 * already spent earning it.
 *
 * The brief's worked example lists `cost threshold 34 days` among three risks on
 * a 90-day window, which is 37.8% — inside the range this rule reports and
 * outside the range it ignores. A `null` threshold is not this rule's business;
 * `feesNeverCoveredCosts` reports that, at full severity.
 */
const COST_THRESHOLD_RISK_SHARE = 1 / 3;

function slowCostThreshold(summary: Summary): Risk | null {
  if (summary.breakEvenDay === null || summary.breakEvenDay === 0) return null;
  if (summary.daysSimulated <= 0) return null;

  // Both counts are candle indices, so the ratio is unit-free whatever the
  // resolution is. Only the rendered span needs converting.
  const share = summary.breakEvenDay / summary.daysSimulated;
  if (share <= COST_THRESHOLD_RISK_SHARE) return null;

  return {
    severity: Math.min(1, share),
    text: `cost threshold ${windowSpanLabel(summary.breakEvenDay, summary.interval)}`,
  };
}

/** Each rebalance is a pair of transactions and a fresh set of costs. */
function manyRebalances(summary: Summary): Risk | null {
  if (summary.rebalanceCount === 0) return null;

  const count = summary.rebalanceCount;
  return {
    severity: Math.min(1, count / REBALANCES_AT_FULL_SEVERITY),
    text: count === 1 ? "1 rebalance" : `${count} rebalances`,
  };
}
