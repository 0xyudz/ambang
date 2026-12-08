import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import {
  costThresholdAssumption,
  exitCountAssumption,
  netVsHodlAssumption,
  rangeAssumption,
  timeInRangeAssumption,
} from "../../../core/format/summary-lines.js";
import { readSnapshot } from "../../../adapters/storage/snapshot-reader.js";
import { simulate } from "../../../core/engine/simulate.js";
import { computeBounds } from "../../../core/engine/range/bounds.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { SimParams } from "../../../core/types/sim-params.js";
import type { Summary } from "../../../core/types/simulate-io.js";
import { fileURLToPath } from "node:url";

/**
 * The two figures the card prints without an assumption line of their own.
 *
 * The point of these tests is that the sentence is **checkable**: a reader who
 * wants to disagree with `49.81% in range` should be able to see which prices it
 * was measured against and how many closes there were, and a reader who wants to
 * disagree with the cost threshold should be able to add the terms themselves.
 *
 * The threshold sum is pinned against a real run, so the line and
 * `core/engine/break-even.ts` cannot drift apart.
 */

const DATA_DIR = fileURLToPath(new URL("../../../data", import.meta.url));
const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const BOUNDS = computeBounds(100, 10);

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: CONFIG.costs.gasUsd,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

function summaryOf(overrides: Partial<Summary> = {}): Summary {
  return {
    sizeUsd: 1000,
    fee: { low: 260, mid: 520, high: 1040, tvlAssumed: { low: 1, mid: 1, high: 1 } },
    ilUsd: -162.75,
    ilPct: -0.16275,
    entryCost: 1.36,
    exitCost: 1.36,
    rebalanceCount: 3,
    rebalanceCost: 8.16,
    netUsd: 346.51,
    netPct: 0.3465,
    netVsHodlUsd: 490.74,
    timeInRange: 0.4981,
    breakEvenDay: 15,
    exitCount: 3,
    daysSimulated: 90,
    interval: "day",
    costsIncluded: true,
    ...overrides,
  };
}

describe("timeInRangeAssumption", () => {
  it("names the number of closes and both bounds", () => {
    expect(timeInRangeAssumption({ summary: summaryOf(), bounds: BOUNDS })).toBe(
      "Time      90 daily closes against $90.00\u2013$110.00",
    );
  });

  it("uses the singular for a one-close window", () => {
    expect(
      timeInRangeAssumption({ summary: summaryOf({ daysSimulated: 1 }), bounds: BOUNDS }),
    ).toContain("1 daily close ");
  });

  it("counts hourly closes in hours, not in days", () => {
    // The whole point of the interval fix: 720 hourly closes is the sample size,
    // and calling it "720 daily closes" would understate it by a factor of 24.
    const line = timeInRangeAssumption({
      summary: summaryOf({ daysSimulated: 720, interval: "hour" }),
      bounds: BOUNDS,
    });

    expect(line).toContain("720 hourly closes");
    expect(line).not.toContain("daily");
  });

  it("says closes rather than days when the interval could not be measured", () => {
    // `null` is not "day". One candle has no resolution, and guessing would be
    // the assumption this field exists to remove.
    const line = timeInRangeAssumption({
      summary: summaryOf({ daysSimulated: 3, interval: null }),
      bounds: BOUNDS,
    });

    expect(line).toContain("3 closes");
    expect(line).not.toContain("days");
  });

  it("states the reason instead of describing a measurement that did not happen", () => {
    // A null timeInRange renders as a dash, and the line has to say why rather
    // than print a percentage of nothing.
    const line = timeInRangeAssumption({ summary: summaryOf({ timeInRange: null }), bounds: BOUNDS });

    expect(line).toContain("not measured");
    expect(line).not.toContain("%");
  });

  it("throws when the bounds are not a range", () => {
    // `against $110.00–$90.00` reads as a range and is not one.
    expect(() =>
      timeInRangeAssumption({ summary: summaryOf(), bounds: { lower: 110, upper: 90 } }),
    ).toThrow(RangeError);
    expect(() =>
      timeInRangeAssumption({ summary: summaryOf(), bounds: { lower: 0, upper: 90 } }),
    ).toThrow(RangeError);
  });
});

describe("costThresholdAssumption", () => {
  it("spells out the three terms and their sum", () => {
    expect(costThresholdAssumption({ summary: summaryOf(), bounds: BOUNDS })).toBe(
      "Threshold |IL| $162.75 + entry/exit $2.72 = $165 \u00b7 rebalances excluded",
    );
  });

  it("says that rebalance costs are excluded, because that is a decision", () => {
    // Folding rebalances in would let a position reach break-even earlier by
    // having already lost more money. The exclusion is the interesting part, so
    // the line states it rather than leaving the reader to wonder.
    const line = costThresholdAssumption({ summary: summaryOf({ rebalanceCost: 999 }), bounds: BOUNDS });

    expect(line).toContain("rebalances excluded");
    expect(line).not.toContain("$999");
  });

  it("adds up to the same threshold the engine used, on a real run", () => {
    // The line is hand-built from the summary's terms, so it can drift from
    // `break-even.ts` without either file changing on its own. This compares the
    // printed sum against the cumulative fee on the day the engine reported.
    //
    // It calls the engine rather than `runSimulation`: the claim is about the
    // arithmetic, and issuance now requires an authorization this test has no
    // business inventing.
    const snapshot = readSnapshot(DATA_DIR, POOL, DATE);
    const run = simulate({
      pool: snapshot.pool,
      candles: snapshot.series.day,
      params: PARAMS,
      config: CONFIG,
      now: "2026-12-03T00:00:00.000Z",
      resultId: "summary-lines",
    });

    const { summary, bounds } = run;
    const threshold = Math.abs(summary.ilUsd) + summary.entryCost + summary.exitCost;

    // The engine's break-even day is the first day cumulative mid fee covered
    // exactly this threshold, so the fee on that day must reach it and the fee on
    // the day before must not.
    expect(summary.breakEvenDay).not.toBeNull();
    const day = summary.breakEvenDay!;
    expect(run.series[day]!.cumulativeFeeMid).toBeGreaterThanOrEqual(threshold);
    expect(run.series[day - 1]!.cumulativeFeeMid).toBeLessThan(threshold);

    // And the line quotes that same sum.
    expect(costThresholdAssumption({ summary, bounds })).toContain("$165");
  });
});

describe("rangeAssumption", () => {
  const RANGE = {
    entryPrice: 104.12072280825339,
    spot: 72.54385429203911,
    spotVsEntryPct: -30.327169908689168,
    widthPct: 10,
  };

  it("says the range is centred on the entry price, not on today's price", () => {
    // The single most likely misreading of the card: bounds that sit 30% above
    // the spot price look wrong unless the line says which price they came from.
    expect(rangeAssumption(RANGE)).toBe(
      "Range     centred on the entry price, not today's price \u00b7 \u00b110.00% of entry \u00b7 " +
        "spot is 30.33% below entry",
    );
  });

  it("names the direction the spot moved", () => {
    expect(rangeAssumption({ ...RANGE, spotVsEntryPct: 12.5 })).toContain("spot is 12.50% above entry");
    expect(rangeAssumption({ ...RANGE, spotVsEntryPct: -12.5 })).toContain("spot is 12.50% below entry");
  });

  it("does not print a direction when there is no move", () => {
    // `spot is 0.00% below entry` would be a direction claim about no movement.
    const line = rangeAssumption({ ...RANGE, spotVsEntryPct: 0 });

    expect(line).toContain("spot is unchanged from entry");
    expect(line).not.toContain("below");
    expect(line).not.toContain("above");
  });

  it("never prints a negative percentage for the move", () => {
    // The direction word carries the sign; `-30.33% below` would read as up.
    expect(rangeAssumption(RANGE)).not.toContain("-30.33%");
  });

  it("throws when a price is not a price", () => {
    expect(() => rangeAssumption({ ...RANGE, entryPrice: 0 })).toThrow(/entry price/);
    expect(() => rangeAssumption({ ...RANGE, spot: Number.NaN })).toThrow(/spot price/);
  });
});

describe("netVsHodlAssumption", () => {
  it("names the counterfactual instead of quoting a number it does not have", () => {
    // `heldValue` is not on `Summary`; `netUsd - netVsHodlUsd` is the holding
    // result minus the size. Printing that as "what holding was worth" would be a
    // derived figure presented as a measured one, so the line names the
    // counterfactual and stops there.
    const line = netVsHodlAssumption();

    expect(line).toBe(
      "HODL      the same entry composition, held unchanged: no range, no rebalancing, no fees",
    );
    expect(line).not.toContain("$");
  });
});

describe("exitCountAssumption", () => {
  it("says an exit is a decision, not a day", () => {
    // A position that leaves once and stays out for 30 days is one exit. Reading
    // the count as days would make the cost look 30 times larger than it is.
    expect(exitCountAssumption(summaryOf({ exitCount: 3 }))).toBe(
      "Exits     3 decisions, not days outside the range \u00b7 each one charged two swap costs",
    );
  });

  it("uses the singular for one exit", () => {
    expect(exitCountAssumption(summaryOf({ exitCount: 1 }))).toContain("1 decision,");
  });

  it("reports zero exits without pretending it is a measurement of nothing", () => {
    expect(exitCountAssumption(summaryOf({ exitCount: 0 }))).toContain("0 decisions");
  });
});
