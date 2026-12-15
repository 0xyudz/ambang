/**
 * The resolution panel's sentences, as data.
 *
 * ## Why this is a list of strings and not JSX
 *
 * The card's own figures are data for a reason stated in `result-figures.ts`: the
 * rule "every number carries its claim" breaks by addition, and as JSX the rule is
 * a property of how carefully the file was typed. This panel has the same problem
 * with a sharper edge, because its finding is a **comparison** — two exit counts,
 * two nets — and a comparison whose second half is missing still renders.
 *
 * So the panel renders exactly the lines this function returns, and a state that
 * produces no lines is a state the panel cannot show.
 *
 * ## Why the tax block is not part of the gap block
 *
 * The tax is computed from the card's own daily summary, so it exists whether or
 * not an hourly series was recorded. The gap needs hourly data and will often be
 * unavailable. Sharing a block would make the tax disappear on every snapshot
 * recorded before the hourly series existed, for a reason that has nothing to do
 * with it.
 */
import { rebalanceTax } from "../../../../core/engine/resolution/rebalance-tax.js";
import {
  exitGapLine,
  netGapLine,
  timeInRangeGapLine,
  unavailableReason,
  windowGapLine,
} from "../../../../core/format/resolution-gap-copy.js";
import { rebalanceTaxAssumption, rebalanceTaxLine } from "../../../../core/format/rebalance-tax-copy.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * One line of the panel.
 *
 * `kind` is what the renderer keys on: a line that reports a finding and a line
 * that reports why there is none must not look alike, and the difference has to be
 * in the data rather than in a CSS class guessed from the text.
 */
export type ResolutionLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "unavailable";
};

export type ResolutionPanel = {
  /** The comparison itself: four lines, or one reason there is none. */
  readonly gap: readonly ResolutionLine[];
  /** The maintenance ratio, which does not depend on the hourly series. */
  readonly tax: readonly ResolutionLine[];
};

/**
 * Builds both halves.
 *
 * The gap half is ordered so the reader meets the window before the difference:
 * "1 exit, 6 exits" is unreadable until you know both runs held the same position
 * over the same span. The tax half always ends with the Model line, never
 * conditionally — see `rebalance-tax-copy.ts` for why.
 */
export function resolutionPanel(
  outcome: ResolutionGapOutcome,
  summary: Summary,
): ResolutionPanel {
  return {
    gap: gapLines(outcome),
    tax: [
      { key: "tax", text: rebalanceTaxLine(rebalanceTax(summary)), kind: "finding" },
      { key: "tax-model", text: rebalanceTaxAssumption(), kind: "finding" },
    ],
  };
}

function gapLines(outcome: ResolutionGapOutcome): readonly ResolutionLine[] {
  if (outcome.kind === "unavailable") {
    return [
      {
        key: "gap-unavailable",
        text: `Not measured: ${unavailableReason(outcome.reason)}.`,
        kind: "unavailable",
      },
    ];
  }

  const { gap, shortened, limitations } = outcome;

  return [
    { key: "gap-window", text: windowGapLine(gap, shortened), kind: "finding" },
    { key: "gap-exits", text: exitGapLine(gap), kind: "finding" },
    { key: "gap-net", text: netGapLine(gap), kind: "finding" },
    { key: "gap-time", text: timeInRangeGapLine(gap), kind: "finding" },
    // Last, and marked as a limitation rather than a finding: it qualifies the four
    // numbers above it. A hole in the hourly window means the hourly arm saw fewer
    // observations than a contiguous series would have, so the gap measured is a floor on
    // what a finer series would show — never a reason to withhold the measurement.
    ...limitations.map((text, index) => ({
      key: `gap-limitation-${String(index)}`,
      text,
      kind: "unavailable" as const,
    })),
  ];
}
