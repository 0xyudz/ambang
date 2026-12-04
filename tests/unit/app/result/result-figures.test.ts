import { describe, it, expect } from "vitest";

import { resultFigures } from "../../../../app/src/pages/result/result-figures.js";
import { assumptionLines } from "../../../../core/format/assumption-lines.js";
import type { AssumptionInput } from "../../../../core/format/assumptions.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The card's figures, as data, so the product rule can be asserted as a property.
 *
 * The rule is that every number carries a visible assumption. Written as JSX, that
 * holds only as long as every author remembers the second line, and the failure is
 * invisible: a card missing one assumption looks exactly like a card whose figure
 * needs none. Here the figures are a list, and the property is checked over the
 * list — including over a figure whose value could not be measured, because "no
 * data" is still a claim and still needs its line.
 *
 * The fixtures are the **measured** numbers from the committed Raydium snapshot,
 * so a formatter that drifted would be caught against real magnitudes rather than
 * against round numbers chosen to make the assertions easy.
 */

const CONFIG = {
  version: "1.0.0",
  costs: { swapFee: 0.0025, gasUsd: 0.02, slippageCoefficient: 0.5, slippageCap: 0.05 },
} as unknown as AmbangConfig;

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "5586527.3295",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: { value: 0.0025, source: "dex-default" },
  },
  fetchedAt: "2026-12-02T00:00:00Z",
  provenance: [],
  series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]] },
  canonicalHash: "sha256:cf75",
};

/** The real output of the committed Raydium snapshot at 90 days, ±10%, fee 0.25%. */
function output(overrides: Partial<SimulateOutput> = {}): SimulateOutput {
  return {
    engineVersion: "1.0.0",
    spot: 72.54385429203911,
    entryPrice: 104.12072280825339,
    spotVsEntryPct: -30.327169908689168,
    bounds: { lower: 93.70865052742805, upper: 114.53279508907873 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary: {
      sizeUsd: 1000,
      fee: {
        low: 260.09099397570867,
        mid: 520.1354394553407,
        high: 1040.0847349021478,
        tvlAssumed: { low: 11_173_054.659, mid: 5_586_527.3295, high: 2_793_263.66475 },
      },
      ilUsd: -162.75120731970839,
      ilPct: -0.16275120731970839,
      entryCost: 1.3624670872952938,
      exitCost: 1.3624670872952938,
      rebalanceCount: 3,
      rebalanceCost: 8.174802523771762,
      netUsd: 346.50822382419386,
      netPct: 0.34650822382419386,
      netVsHodlUsd: 490.74,
      timeInRange: 0.4981378925353193,
      breakEvenDay: 15,
      exitCount: 3,
      daysSimulated: 90,
      interval: "day",
      costsIncluded: true,
    },
    health: { total: 75.29747931448982, max: 100, band: "safe", isComplete: true, components: [] },
    ...overrides,
  };
}

function assumptionsFor(target: SimulateOutput): AssumptionInput {
  const lines = assumptionLines({
    output: target,
    params: {
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      model: "clmm",
      includeCosts: true,
      gasUsd: 0.02,
      swappedFraction: 0.5,
      feeTier: 0.0025,
    },
    snapshot: SNAPSHOT,
    config: CONFIG,
  });
  if (!lines.ok) throw new Error(lines.reason);
  return lines.input;
}

function figuresOf(target: SimulateOutput) {
  return resultFigures({ output: target, assumptions: assumptionsFor(target) });
}

describe("every figure carries an assumption line", () => {
  it("gives each of the seven figures a non-empty claim", () => {
    const figures = figuresOf(output());

    expect(figures).toHaveLength(7);
    for (const figure of figures) {
      expect(figure.assumption.trim().length).toBeGreaterThan(0);
    }
  });

  it("starts each line with the label of the figure it belongs to", () => {
    // The card's label and the line's label are not always the same words: the
    // figure reads `Time in range` and the line reads `Time`, because the line has
    // to fit a fixed column. So the pairing is stated here rather than derived, and
    // a figure whose line got swapped would fail on its own row.
    const expected: Readonly<Record<string, string>> = {
      fee: "Fee",
      il: "IL",
      net: "Net",
      hodl: "HODL",
      time: "Time",
      threshold: "Threshold",
      exits: "Exits",
    };

    for (const figure of figuresOf(output())) {
      expect(figure.assumption.startsWith(expected[figure.key]!)).toBe(true);
    }
  });

  it("gives each figure a unique key, so React cannot pair a bar with the wrong one", () => {
    const keys = figuresOf(output()).map((figure) => figure.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("still gives the time-in-range figure a claim when the value is missing", () => {
    // "No data" is a claim about the window, not an absence of one. The dash and
    // its line must appear together, or the reader is shown a blank with no reason.
    const withoutTime = output();
    const figures = figuresOf({
      ...withoutTime,
      summary: { ...withoutTime.summary, timeInRange: null },
    });

    const time = figures.find((figure) => figure.key === "time");
    expect(time?.value.kind).toBe("missing");
    expect(time?.assumption).toContain("not measured");
  });

  it("still gives the threshold figure a claim when the fee never covered it", () => {
    const withoutBreakEven = output();
    const figures = figuresOf({
      ...withoutBreakEven,
      summary: { ...withoutBreakEven.summary, breakEvenDay: null },
    });

    const threshold = figures.find((figure) => figure.key === "threshold");
    expect(threshold?.value.kind).toBe("missing");
    expect(threshold?.assumption).toContain("rebalances excluded");
  });
});

describe("the figures are the measured values", () => {
  it("prints the fee as a band, never as one number", () => {
    const fee = figuresOf(output()).find((figure) => figure.key === "fee");

    expect(fee?.value.kind).toBe("band");
  });

  it("prints the net as a signed dollar figure", () => {
    const net = figuresOf(output()).find((figure) => figure.key === "net");

    expect(net?.value).toEqual({ kind: "text", text: "+$346.51" });
  });

  it("prints IL with its sign, because a positive IL would be a gain", () => {
    const il = figuresOf(output()).find((figure) => figure.key === "il");

    expect(il?.value).toEqual({ kind: "text", text: "-$162.75" });
  });

  it("prints time in range as a percentage of days", () => {
    const time = figuresOf(output()).find((figure) => figure.key === "time");

    expect(time?.value).toEqual({ kind: "text", text: "49.8%" });
  });

  it("prints the cost threshold against the window it was measured in", () => {
    // "day 15" alone does not say whether that is early or late; naming both
    // sides of the window does. Both are candle indices converted to a span.
    const threshold = figuresOf(output()).find((figure) => figure.key === "threshold");

    expect(threshold?.value).toEqual({ kind: "text", text: "15 days of 90 days" });
  });

  it("converts both sides of the threshold for an hourly window", () => {
    // The same pair of indices over an hourly series is 15 hours inside 30 days.
    // Calling the numerator "15 days" would overstate it by a factor of 24.
    const daily = output();
    const threshold = figuresOf({
      ...daily,
      summary: { ...daily.summary, daysSimulated: 720, breakEvenDay: 15, interval: "hour" },
    }).find((figure) => figure.key === "threshold");

    expect(threshold?.value).toEqual({ kind: "text", text: "15 hours of 30 days" });
  });

  it("says the fee never covered the threshold rather than printing a zero", () => {
    const withoutBreakEven = output();
    const threshold = figuresOf({
      ...withoutBreakEven,
      summary: { ...withoutBreakEven.summary, breakEvenDay: null },
    }).find((figure) => figure.key === "threshold");

    expect(threshold?.value.kind).toBe("missing");
    if (threshold?.value.kind !== "missing") return;
    expect(threshold.value.value.reason).toContain("never covered");
  });
});

describe("the fee line follows the tier the run used", () => {
  it("says 0.25% when the snapshot's typical tier was used", () => {
    const fee = figuresOf(output()).find((figure) => figure.key === "fee");

    expect(fee?.assumption).toContain("fee tier 0.25%");
    expect(fee?.assumption).toContain("a typical tier for this venue");
  });
});
