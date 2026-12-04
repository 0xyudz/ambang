/**
 * The assumption lines for the two figures the card would otherwise show bare.
 *
 * `core/format/assumptions.ts` covers Fee, IL and Net, because those three are
 * where a wrong assumption is easiest to hide. But the card also prints time in
 * range and the cost threshold, and the product's rule is that *every* figure
 * carries its assumption — not every figure the author remembered.
 *
 * Both of these are checkable claims rather than prose:
 *
 *   - **Time in range** is measured on a countable number of daily closes against
 *     two specific prices. Printing `49.81%` without those three facts makes the
 *     number unfalsifiable, which is the opposite of what this product is for.
 *   - **The cost threshold** is `|IL| + entry + exit`, and the line spells the sum
 *     out. A reader can add the three numbers and get the total, and can see that
 *     rebalance costs are deliberately **not** in it — that exclusion is a
 *     decision, and a decision a reader cannot see is a decision they cannot
 *     disagree with.
 *
 * The threshold line is built from the same terms `core/engine/break-even.ts`
 * uses. It does not call that function because it does not need the answer, only
 * the terms; but the two must agree, so the test pins the sum against a real
 * `Summary` whose `breakEvenDay` was produced by that module.
 */
import { labelledLine } from "./labelled-line.js";
import { assertBounds, assertPrice } from "./price-bounds.js";
import { formatPctPoints } from "./pct.js";
import { formatUsd, formatUsdWhole } from "./usd.js";
import { closeCountLabel } from "./window-span.js";import type { Bounds } from "../engine/range/bounds.js";
import type { Summary } from "../types/simulate-io.js";

export type SummaryLineInput = {
  readonly summary: Summary;
  readonly bounds: Bounds;
};

/**
 * How many closes, and between which two prices.
 *
 * A `null` `timeInRange` is not rendered as a percentage at all, so the line says
 * why instead of describing a measurement that did not happen.
 */
export function timeInRangeAssumption(input: SummaryLineInput): string {
  const { summary, bounds } = input;
  assertBounds(bounds);

  if (summary.timeInRange === null) {
    return labelledLine(
      "Time",
      "not measured: this window has no closes to test against the bounds",
    );
  }

  // The sample size is a count of closes, so it is named in the series' own
  // unit. Saying "90 daily closes" for an hourly window would understate the
  // sample by a factor of 24, which is the same error as calling it 720 days.
  const closes = closeCountLabel(summary.daysSimulated, summary.interval);
  return labelledLine(
    "Time",
    `${closes} against ${formatUsd(bounds.lower)}\u2013${formatUsd(bounds.upper)}`,
  );
}

/**
 * The three terms of the threshold, so the sum can be checked by hand.
 *
 * `|IL|` is written as an absolute value because the threshold is a quantity of
 * fee that has to be earned; a negative IL of `-$162.75` contributes `$162.75` to
 * it. The entry/exit figure is one number because the engine charges the same
 * swap cost on both legs, and splitting it would imply two different charges.
 */
export function costThresholdAssumption(input: SummaryLineInput): string {
  const { summary } = input;
  assertBounds(input.bounds);

  const entryExit = summary.entryCost + summary.exitCost;
  const terms =
    `|IL| ${formatUsd(Math.abs(summary.ilUsd))} + entry/exit ${formatUsd(entryExit)} ` +
    `= ${formatUsdWhole(Math.abs(summary.ilUsd) + entryExit)}`;

  return labelledLine("Threshold", `${terms} \u00b7 rebalances excluded`);
}

/**
 * The counterfactual behind `netVsHodlUsd`.
 *
 * The figure is meaningless without saying what it was compared against, and the
 * comparison is not "the price went up": it is the same entry composition held
 * unchanged for the same window, with no range, no rebalancing and no fees. A
 * reader who assumed a spot return would be comparing two different things.
 *
 * `heldValue` is not on `Summary`, so the line names the counterfactual rather
 * than quoting a number it would have to reconstruct: `netUsd - netVsHodlUsd` is
 * `heldValue - size`, and printing that difference as "what holding was worth"
 * would be a derived figure presented as a measured one.
 */
export function netVsHodlAssumption(): string {
  return labelledLine(
    "HODL",
    "the same entry composition, held unchanged: no range, no rebalancing, no fees",
  );
}

export type RangeLineInput = {
  readonly entryPrice: number;
  readonly spot: number;
  readonly spotVsEntryPct: number;
  readonly widthPct: number;
};

/**
 * Which price the range was drawn around.
 *
 * The brief's S2 sketches `spot $72.38 -> ambang $65.14-$79.62`, which reads as a
 * range centred on spot. It is not: the engine centres the range on the **entry**
 * price, the close of the first candle in the window, because the user's question
 * is "given that I enter here, is this range right?". On the committed snapshots
 * the two differ by 30%, and a range centred on spot would put the entry outside
 * its own bounds.
 *
 * So the card shows both prices and says which one the bounds came from. A reader
 * who compares the bounds against today's price and finds them far away is being
 * told why, in the same breath.
 */
export function rangeAssumption(input: RangeLineInput): string {
  assertPrice(input.entryPrice, "entry price");
  assertPrice(input.spot, "spot price");

  const width = formatPctPoints(input.widthPct);
  const moved = movedClause(input.spotVsEntryPct);

  return labelledLine(
    "Range",
    `centred on the entry price, not today's price \u00b7 \u00b1${width} of entry \u00b7 ${moved}`,
  );
}

/** `spot is 30.33% below entry`, or the flat case, which has no direction. */
function movedClause(spotVsEntryPct: number): string {
  if (spotVsEntryPct === 0) return "spot is unchanged from entry";

  const direction = spotVsEntryPct < 0 ? "below" : "above";
  return `spot is ${formatPctPoints(Math.abs(spotVsEntryPct))} ${direction} entry`;
}

/**
 * What an exit count counts.
 *
 * `exitCount` is the number of rebalance decisions, not the number of days the
 * price spent outside the bounds. Those differ by a lot — one exit followed by a
 * month outside is one decision — and the cost model charges per decision, so a
 * reader who assumed days would expect a much larger cost than the one shown.
 */
export function exitCountAssumption(summary: Summary): string {
  const count = summary.exitCount === 1 ? "1 decision" : `${summary.exitCount} decisions`;
  return labelledLine(
    "Exits",
    `${count}, not days outside the range \u00b7 each one charged two swap costs`,
  );
}
