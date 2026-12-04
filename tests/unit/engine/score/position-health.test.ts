import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import type { AmbangConfig, ScoreBands, ScoreWeights } from "../../../../core/types/config.js";
import type { FeeBand } from "../../../../core/engine/fees/sensitivity-band.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * The score's subject is the position. Every fixture below is a `Summary`, which
 * is simulation output; no token data exists in this file because none can reach
 * the function.
 *
 * The four scales are pinned individually in `components.test.ts`. This file
 * tests the aggregate: how the parts sum, how the bands are chosen, and — most
 * importantly — that a missing component produces `incomplete` rather than a
 * number that reads as a bad position.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

function feeBand(mid: number, low = mid, high = mid): FeeBand {
  return { low, mid, high, tvlAssumed: { low: 0, mid: 0, high: 0 } };
}

/** A profitable, in-range position unless overridden. */
function summaryOf(overrides: Partial<Summary> = {}): Summary {
  return {
    sizeUsd: 1000,
    fee: feeBand(0),
    ilUsd: 0,
    ilPct: 0,
    entryCost: 0,
    exitCost: 0,
    rebalanceCount: 0,
    rebalanceCost: 0,
    netUsd: 0,
    netPct: 0,
    netVsHodlUsd: 0,
    timeInRange: 1,
    breakEvenDay: null,
    exitCount: 0,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
    ...overrides,
  };
}

function configWith(weights: ScoreWeights, bands: ScoreBands = CONFIG.score.bands): AmbangConfig {
  return { ...CONFIG, score: { weights, bands } };
}

describe("all-good position", () => {
  const result = computePositionHealth(summaryOf({ fee: feeBand(100) }), CONFIG);

  it("scores the full 100 of 100", () => {
    expect(result.total).toBeCloseTo(100, 12);
    expect(result.max).toBe(100);
  });

  it("is banded safe", () => {
    expect(result.band).toBe("safe");
  });

  it("is complete", () => {
    expect(result.isComplete).toBe(true);
  });

  it("exposes exactly four components", () => {
    // A single number with no breakdown is the black box this product replaces.
    expect(result.components).toHaveLength(4);
  });
});

describe("all-bad position", () => {
  const result = computePositionHealth(
    summaryOf({
      timeInRange: 0,
      fee: feeBand(0),
      ilPct: -0.5,
      entryCost: 10,
      exitCost: 10,
      rebalanceCost: 10,
    }),
    CONFIG,
  );

  it("scores 0 of 100", () => {
    expect(result.total).toBe(0);
    expect(result.max).toBe(100);
  });

  it("is banded out", () => {
    expect(result.band).toBe("out");
  });

  it("is still complete, because every value was measured", () => {
    // Bad is not the same as unknown.
    expect(result.isComplete).toBe(true);
  });
});

describe("a mixed position lands in the middle band", () => {
  // 17.5 (half in range) + 30 (fee covers costs) + 10 (half drawdown) + 0
  // (cost ratio exactly 50%) = 57.5.
  const result = computePositionHealth(
    summaryOf({
      timeInRange: 0.5,
      fee: feeBand(100),
      entryCost: 25,
      exitCost: 25,
      ilPct: -0.25,
    }),
    CONFIG,
  );

  it("sums to 57.5", () => {
    expect(result.total).toBeCloseTo(57.5, 12);
  });

  it("is banded borderline", () => {
    expect(result.band).toBe("borderline");
  });
});

describe("a missing component makes the total incomplete", () => {
  const result = computePositionHealth(
    summaryOf({ timeInRange: null, fee: feeBand(100) }),
    CONFIG,
  );

  it("reports isComplete false", () => {
    expect(result.isComplete).toBe(false);
  });

  it("bands it incomplete rather than safe or borderline", () => {
    expect(result.band).toBe("incomplete");
  });

  it("does not inflate the total to a full score", () => {
    expect(result.total).toBeLessThan(result.max);
  });

  it("keeps the measured components in the breakdown", () => {
    // The three measured components still report; only the total is withheld.
    const measured = result.components.filter((component) => !component.isMissing);

    expect(measured).toHaveLength(3);
  });
});

describe("incomplete outranks a numeric band", () => {
  // Custom weights make the three measured components total 30 out of 40, which
  // is above this config's safe threshold of 20. The band must still be
  // incomplete: a partial total is not a verdict.
  const config = configWith(
    { timeInRange: 10, feeCoversCost: 10, drawdown: 10, costRatio: 10 },
    { safe: 20, borderline: 10 },
  );
  const result = computePositionHealth(
    summaryOf({ timeInRange: null, fee: feeBand(100) }),
    config,
  );

  it("scores 30 of 40", () => {
    expect(result.total).toBeCloseTo(30, 12);
    expect(result.max).toBe(40);
  });

  it("is still banded incomplete, not safe", () => {
    expect(result.total).toBeGreaterThanOrEqual(20);
    expect(result.band).toBe("incomplete");
  });
});

describe("the score uses the mid fee, not an edge of the band", () => {
  // costs 200; low 0 -> 0 points, mid 100 -> half of 30, high 1000 -> full 30.
  const result = computePositionHealth(
    summaryOf({
      timeInRange: 0,
      fee: feeBand(100, 0, 1000),
      ilPct: -0.5,
      entryCost: 100,
      exitCost: 100,
    }),
    CONFIG,
  );

  it("gives feeCoversCost half the weight", () => {
    expect(result.components[1]!.points).toBeCloseTo(15, 12);
  });

  it("would have given 0 with the low edge and 30 with the high edge", () => {
    // Stated as a guard against a future change silently picking an edge.
    expect(result.components[1]!.points).not.toBe(0);
    expect(result.components[1]!.points).not.toBe(30);
  });
});

describe("max follows the configured weights", () => {
  it("is 100 under the real config", () => {
    expect(computePositionHealth(summaryOf(), CONFIG).max).toBe(100);
  });

  it("is the sum of custom weights, not a hardcoded 100", () => {
    const config = configWith({ timeInRange: 10, feeCoversCost: 10, drawdown: 10, costRatio: 10 });

    expect(computePositionHealth(summaryOf(), config).max).toBe(40);
  });

  it("keeps total within [0, max] for a range of summaries", () => {
    const summaries = [
      summaryOf(),
      summaryOf({ timeInRange: 0, fee: feeBand(0), ilPct: -0.5 }),
      summaryOf({ timeInRange: 0.5, fee: feeBand(10), ilPct: -0.25, entryCost: 5 }),
    ];

    for (const summary of summaries) {
      const result = computePositionHealth(summary, CONFIG);

      expect(result.total).toBeGreaterThanOrEqual(0);
      expect(result.total).toBeLessThanOrEqual(result.max);
    }
  });
});

describe("band thresholds belong to the better band", () => {
  const config = configWith(
    { timeInRange: 10, feeCoversCost: 10, drawdown: 10, costRatio: 10 },
    { safe: 40, borderline: 30 },
  );

  it("bands a total of exactly 40 safe", () => {
    const result = computePositionHealth(summaryOf({ fee: feeBand(100) }), config);

    expect(result.total).toBe(40);
    expect(result.band).toBe("safe");
  });

  it("bands a total of exactly 30 borderline", () => {
    // 10 + 10 + 10 + 0: in range, fee covers, no IL, cost ratio exactly 50%.
    const result = computePositionHealth(
      summaryOf({ fee: feeBand(100), entryCost: 50 }),
      config,
    );

    expect(result.total).toBe(30);
    expect(result.band).toBe("borderline");
  });
});

describe("guards", () => {
  it("rejects a negative weight rather than breaking the scale", () => {
    const config = configWith({ timeInRange: -1, feeCoversCost: 30, drawdown: 20, costRatio: 15 });

    expect(() => computePositionHealth(summaryOf(), config)).toThrow(/weights\.timeInRange/);
  });

  it("rejects a non-finite weight", () => {
    const config = configWith({
      timeInRange: 35,
      feeCoversCost: Number.NaN,
      drawdown: 20,
      costRatio: 15,
    });

    expect(() => computePositionHealth(summaryOf(), config)).toThrow(/weights\.feeCoversCost/);
  });
});
