/**
 * The figures on the result card, as data.
 *
 * ## Why the card's figures are a list and not JSX
 *
 * The brief's rule is that every number carries its assumption, visible, not in a
 * tooltip. As JSX, that rule is a property of how carefully the file was typed,
 * and the way it breaks is by addition: a ninth figure gets added and its second
 * line does not, and the card looks exactly like one whose figure needs no
 * assumption.
 *
 * As data it is a property of the type. `ResultFigure.assumption` is a required
 * `string`, and `AssumptionLine` refuses an empty one, so a figure cannot enter
 * this list without a claim attached. `tests/unit/app/result/result-figures.test.ts`
 * then asserts the property over a **real** `SimulateOutput`, not over a
 * hand-typed example.
 *
 * ## Why the values are a discriminated union rather than strings
 *
 * The fee is not one number — it is a figure plus its TVL band, because a single
 * fee value would claim a precision the data does not have. And a value that could
 * not be measured must render as a dash with a reason, never as `0`. Both are
 * decisions about *how to render*, and neither belongs in a formatter that returns
 * a string. So the descriptor says what the value **is** and `FigureList` decides
 * how it looks.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { missing, formatUsdSigned } from "../../../../core/format/usd.js";
import { windowSpanLabel } from "../../../../core/format/window-span.js";
import {
  costThresholdAssumption,
  exitCountAssumption,
  netVsHodlAssumption,
  timeInRangeAssumption,
} from "../../../../core/format/summary-lines.js";
import {
  feeAssumption,
  ilAssumption,
  netAssumption,
} from "../../../../core/format/assumptions.js";
import type { MissingValue } from "../../../../core/format/usd.js";
import type { AssumptionInput } from "../../../../core/format/assumptions.js";
import type { FeeBand } from "../../../../core/engine/fees/sensitivity-band.js";
import type { SimulateOutput, Summary } from "../../../../core/types/simulate-io.js";

/** What a figure's value is, before any rendering decision is made. */
export type FigureValue =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "band"; readonly band: FeeBand }
  | { readonly kind: "missing"; readonly value: MissingValue };

export type ResultFigure = {
  /** Unique within the list, so React can key on it rather than on position. */
  readonly key: string;
  readonly label: string;
  readonly value: FigureValue;
  /** Required: a figure without its assumption is the thing this product forbids. */
  readonly assumption: string;
};

export type ResultFiguresInput = {
  readonly output: SimulateOutput;
  /** The assumptions already resolved by `assumptionLines`, so nothing is derived twice. */
  readonly assumptions: AssumptionInput;
};

/**
 * Seven figures, in the order the card reads them.
 *
 * Fee, IL and Net first because they answer "what did it earn, what did it lose,
 * what is left". HODL next because it is the counterfactual that makes Net mean
 * something. Then the three facts about the position's behaviour: how long it was
 * inside, when it paid for itself, and how often it had to be moved.
 *
 * Split into two builders because seven literal objects in one function is a
 * 48-line function, and the two halves are read by different questions anyway.
 */
export function resultFigures(input: ResultFiguresInput): readonly ResultFigure[] {
  return [...moneyFigures(input), ...behaviourFigures(input)];
}

/** What the position earned, lost, kept, and what holding would have done instead. */
function moneyFigures({ output, assumptions }: ResultFiguresInput): readonly ResultFigure[] {
  const { summary } = output;

  return [
    {
      key: "fee",
      label: "Fee",
      value: { kind: "band", band: summary.fee },
      assumption: feeAssumption(assumptions),
    },
    {
      key: "il",
      label: "IL",
      value: { kind: "text", text: formatUsdSigned(summary.ilUsd) },
      assumption: ilAssumption(assumptions),
    },
    {
      key: "net",
      label: "Net",
      value: { kind: "text", text: formatUsdSigned(summary.netUsd) },
      assumption: netAssumption(assumptions),
    },
    {
      key: "hodl",
      label: "vs HODL",
      value: { kind: "text", text: formatUsdSigned(summary.netVsHodlUsd) },
      assumption: netVsHodlAssumption(),
    },
  ];
}

/** How the position behaved: time inside, when it paid for itself, how often it moved. */
function behaviourFigures({ output }: ResultFiguresInput): readonly ResultFigure[] {
  const { summary, bounds } = output;

  return [
    {
      key: "time",
      label: "Time in range",
      value: timeValue(summary.timeInRange),
      assumption: timeInRangeAssumption({ summary, bounds }),
    },
    {
      key: "threshold",
      label: "Cost threshold",
      value: thresholdValue(summary.breakEvenDay, summary),
      assumption: costThresholdAssumption({ summary, bounds }),
    },
    {
      key: "exits",
      label: "Exits",
      value: { kind: "text", text: String(summary.exitCount) },
      assumption: exitCountAssumption(summary),
    },
  ];
}

/**
 * `null` is unknown, not zero.
 *
 * `timeInRange` is `null` when the window had no closes to test, and printing
 * `0.0%` there would report the worst possible measurement instead of the absence
 * of one. The dash carries the reason so the figure is still explainable.
 */
function timeValue(timeInRange: number | null): FigureValue {
  if (timeInRange === null) {
    return { kind: "missing", value: missing("This window has no daily closes to measure.") };
  }
  return { kind: "text", text: formatPct(timeInRange, 1) };
}

/**
 * When the position paid for itself, as `15 days of 90 days`.
 *
 * The denominator is the point: "day 15" alone does not say whether that is early
 * or late in the window being simulated. `null` means the fee never covered
 * `|IL| + entry + exit`, which is a result rather than a missing value, so the
 * dash carries that sentence instead of a generic reason.
 *
 * **Both** figures are candle indices, so both are converted to real spans. On a
 * daily series they read `15 days of 90 days`, exactly as before. On an hourly
 * series the same pair of indices is 15 hours inside a 30-day window, and calling
 * the numerator `15 days` would overstate the threshold by a factor of 24 — the
 * error the whole interval fix exists to remove.
 */
function thresholdValue(breakEvenDay: number | null, summary: Summary): FigureValue {
  const span = windowSpanLabel(summary.daysSimulated, summary.interval);
  if (breakEvenDay === null) {
    return {
      kind: "missing",
      value: missing(`The fee never covered |IL| + entry + exit inside these ${span}.`),
    };
  }
  return {
    kind: "text",
    text: `${windowSpanLabel(breakEvenDay, summary.interval)} of ${span}`,
  };
}
