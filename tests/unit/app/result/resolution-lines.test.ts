import { describe, expect, it } from "vitest";

import { resolutionPanel } from "../../../../app/src/pages/result/resolution-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { ResolutionArm, ResolutionGap } from "../../../../core/types/resolution-gap.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * The panel's lines, as data.
 *
 * ## What is being protected
 *
 * Two claims, and both are broken by addition rather than by intent:
 *
 *   1. The gap is **always** represented. A recorded snapshot with no hourly
 *      series must produce a sentence saying so, not an empty list — an empty list
 *      renders as a heading with nothing under it, which reads as "measured, and
 *      the answer is nothing".
 *   2. The Model line on the rebalance tax is emitted unconditionally. It is the
 *      only place that says two of the ratio's inputs are assumptions, and a
 *      disclosure that appears only when the ratio looks bad is a warning, not a
 *      description.
 *
 * The measured numbers are the committed 2026-12-04 ones.
 */

function summaryOf(feeMid: number, rebalanceCost: number): Summary {
  return {
    sizeUsd: 1000,
    fee: { low: feeMid, mid: feeMid, high: feeMid, tvlAssumed: { low: 1, mid: 1, high: 1 } },
    ilUsd: -10,
    ilPct: -0.01,
    entryCost: 1,
    exitCost: 1,
    rebalanceCount: 1,
    rebalanceCost,
    netUsd: 0,
    netPct: 0,
    netVsHodlUsd: 0,
    timeInRange: 0.5,
    breakEvenDay: null,
    exitCount: 1,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
  };
}

function arm(overrides: Partial<ResolutionArm> = {}): ResolutionArm {
  return {
    candles: 30,
    timeInRange: 0.186,
    exitCount: 1,
    rebalanceCost: 2.6,
    feeMid: 88.76,
    netUsd: -62.9,
    ...overrides,
  };
}

const GAP: ResolutionGap = {
  bounds: { lower: 94.63666201323994, upper: 96.54851377108318 },
  entryPrice: 95.59258789216156,
  openedAt: 1_793_833_200,
  endsAt: 1_793_833_200 + 697 * 3_600,
  daily: arm(),
  hourly: arm({
    candles: 697,
    timeInRange: 0.177,
    exitCount: 6,
    rebalanceCost: 15.58,
    feeMid: 67.95,
    netUsd: -96.69,
  }),
  timeInRangeGapPp: -0.9,
  missedExits: 5,
  netSignFlip: false,
  costsIncluded: true,
};

const MEASURED: ResolutionGapOutcome = { kind: "gap", gap: GAP, shortened: false };

describe("the gap block", () => {
  it("reads the window first, then the difference", () => {
    // "1 exit, 6 exits" is unreadable until the reader knows both runs held one
    // position over one span. The order is the argument.
    const panel = resolutionPanel(MEASURED, summaryOf(7.86, 5.19));

    expect(panel.gap.map((line) => line.key)).toEqual([
      "gap-window",
      "gap-exits",
      "gap-net",
      "gap-time",
    ]);
  });

  it("states the measured undercount", () => {
    const panel = resolutionPanel(MEASURED, summaryOf(7.86, 5.19));
    const exits = panel.gap.find((line) => line.key === "gap-exits");

    expect(exits?.text).toContain("at least 5 exits went unseen");
  });

  it("gives an unavailable comparison a sentence rather than an empty list", () => {
    // An empty list renders as a heading with nothing under it, which reads as a
    // measurement whose answer is nothing. The sentence is the whole point.
    const panel = resolutionPanel({ kind: "unavailable", reason: "no-hourly-series" }, summaryOf(7.86, 5.19));

    expect(panel.gap).toHaveLength(1);
    expect(panel.gap[0]?.kind).toBe("unavailable");
    expect(panel.gap[0]?.text).toContain("no hourly series");
  });

  it("marks a refusal as a refusal, so the renderer cannot style it as a finding", () => {
    const panel = resolutionPanel({ kind: "unavailable", reason: "window-too-short" }, summaryOf(7.86, 5.19));

    expect(panel.gap.every((line) => line.kind === "unavailable")).toBe(true);
  });

  it("says the span is shorter than the card above when the window was cut", () => {
    // The default 90-day position lands here, so this is the sentence most readers
    // see. It has to name the scope or the panel silently checks less than the card.
    const panel = resolutionPanel({ kind: "gap", gap: GAP, shortened: true }, summaryOf(7.86, 5.19));
    const window = panel.gap.find((line) => line.key === "gap-window");

    expect(window?.text).toContain("shorter than the card above");
  });
});

describe("the rebalance tax block", () => {
  it("prints the ratio and the Model line together", () => {
    const panel = resolutionPanel(MEASURED, summaryOf(7.86, 5.19));

    expect(panel.tax.map((line) => line.key)).toEqual(["tax", "tax-model"]);
    expect(panel.tax[0]?.text).toContain("66%");
    expect(panel.tax[1]?.text).toContain("slippage from a config coefficient");
  });

  it("keeps the Model line even when the gap could not be measured", () => {
    // The tax comes from the card's own summary, so it does not depend on hourly
    // data. Dropping it whenever the gap is unavailable would hide the disclosure
    // on every snapshot recorded before hourly history existed.
    const panel = resolutionPanel({ kind: "unavailable", reason: "no-hourly-series" }, summaryOf(7.86, 5.19));

    expect(panel.tax).toHaveLength(2);
    expect(panel.tax[1]?.text.startsWith("Model")).toBe(true);
  });

  it("says the ratio is undefined when the position earned no fee", () => {
    const panel = resolutionPanel(MEASURED, summaryOf(0, 5.19));

    expect(panel.tax[0]?.text).toContain("undefined");
    expect(panel.tax[0]?.text).not.toContain("0%");
  });

  it("always carries a non-empty claim on every line", () => {
    const panel = resolutionPanel(MEASURED, summaryOf(7.86, 5.19));

    for (const line of [...panel.gap, ...panel.tax]) {
      expect(line.text.trim().length).toBeGreaterThan(0);
    }
  });
});
