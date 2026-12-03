import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { FLATTEN_SHARE, curveFinding } from "../../../core/format/curve-claim.js";
import { parseConfig } from "../../../config/parse-config.js";
import { computeRangeCurve } from "../../../core/engine/curve/range-curve.js";
import { findOptimum } from "../../../core/engine/curve/find-optimum.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { CurvePoint } from "../../../core/engine/curve/range-curve.js";

/**
 * The headline is the largest type on the screen, so it is the most damaging place
 * to print a sentence the data does not support.
 *
 * The brief expects a demo moment where costs push the best width outward. On every
 * committed snapshot they do not: the curve rises at every step and both optima are
 * the widest width measured. A hardcoded "costs shift the best width outward by 8
 * points" would survive every test, because it is a string literal. So the real
 * snapshot is measured here and the sentence is asserted against what it actually
 * says, and the manufactured shift is asserted to be absent.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function point(widthPct: number, netUsd: number): CurvePoint {
  return { widthPct, netUsd, feeUsd: 0, ilUsd: 0, costUsd: 0 };
}

function summaryOf(points: readonly CurvePoint[]) {
  return { points, optimum: findOptimum(points, CONFIG.curve.plateauTolerance) };
}

describe("the measured curve on the committed Raydium snapshot", () => {
  const snapshot = JSON.parse(
    readFileSync(`data/snapshots/${RAYDIUM}/2026-12-02.json`, "utf8"),
  );
  const params = {
    size: 1000,
    widthPct: 10,
    lookbackDays: 90,
    model: "clmm" as const,
    includeCosts: true,
    gasUsd: CONFIG.costs.gasUsd,
    swappedFraction: 0.5,
    feeTier: 0.0025,
  };
  const shared = {
    pool: snapshot.pool,
    candles: snapshot.series.day,
    config: CONFIG,
    now: "2026-12-03T00:00:00.000Z",
    resultId: "claim-test",
  };
  const withoutCosts = computeRangeCurve({
    ...shared,
    params: { ...params, includeCosts: false },
  });
  const withCosts = computeRangeCurve({ ...shared, params: { ...params, includeCosts: true } });

  const finding = curveFinding({
    withoutCosts: summaryOf(withoutCosts.points),
    withCosts: summaryOf(withCosts.points),
    plateauTolerance: CONFIG.curve.plateauTolerance,
  });

  it("says the curve rises at every step rather than naming an interior peak", () => {
    expect(finding.withoutCosts).toContain("rises at every step");
    expect(finding.withoutCosts).toContain("±99%");
    expect(finding.withCosts).toContain("rises at every step");
  });

  it("says costs do not move the best width, because on this data they do not", () => {
    expect(finding.shift).toBe("Costs do not move the best width on this data.");
  });

  it("never claims a shift the data does not contain", () => {
    // The brief's example sentence. It must not appear on any committed snapshot.
    expect(finding.shift).not.toMatch(/move[sd]? the best width (outward|by \d)/i);
    expect(finding.shift).not.toMatch(/\d+ points? (wider|narrower)/);
  });

  it("reports where the rise is 90% complete", () => {
    expect(finding.flatten).toContain("90%");
    expect(finding.flatten).toContain("±34%");
  });

  it("states the plateau rather than pretending the peak is exact", () => {
    expect(finding.withCosts).toContain("Every width from ±85% to ±99%");
  });
});

describe("shiftSentence", () => {
  it("names the direction and distance when the optima differ", () => {
    const finding = curveFinding({
      withoutCosts: summaryOf([point(1, 0), point(5, 100), point(10, 90), point(20, 10)]),
      withCosts: summaryOf([point(1, 0), point(5, 60), point(10, 100), point(20, 50)]),
      plateauTolerance: 0.01,
    });

    // `formatPctPoints(value, 0)` drops the decimals, so the distance reads `5%`,
    // not `5.00%`. Asserting the exact sentence keeps the wording honest.
    expect(finding.shift).toBe("Costs move the best width from ±5% to ±10%, 5% wider.");
  });

  it("says narrower when costs pull the peak inward", () => {
    const finding = curveFinding({
      withoutCosts: summaryOf([point(1, 0), point(10, 60), point(20, 100)]),
      withCosts: summaryOf([point(1, 0), point(10, 100), point(20, 90)]),
      plateauTolerance: 0.01,
    });

    expect(finding.shift).toBe("Costs move the best width from ±20% to ±10%, 10% narrower.");
  });

  it("refuses to compare when one sweep produced no points", () => {
    const finding = curveFinding({
      withoutCosts: summaryOf([]),
      withCosts: summaryOf([point(1, 1)]),
      plateauTolerance: 0.01,
    });

    expect(finding.withoutCosts).toContain("no measurable width");
    expect(finding.shift).toContain("could not be compared");
  });
});

describe("flattenSentence", () => {
  it("names the width at which the rise is FLATTEN_SHARE complete", () => {
    // Linear 0..100 over ten points: 90% of the rise is reached at width 9.
    const points = Array.from({ length: 11 }, (_, index) => point(index + 1, index * 10));
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(FLATTEN_SHARE).toBe(0.9);
    expect(finding.flatten).toContain("±10%");
  });

  it("says the rise is spread to the widest width when it never flattens early", () => {
    // A curve that is flat and then jumps at the end: 90% arrives only at the last
    // point, and the sentence has to say that rather than invent an earlier width.
    const points = [point(1, 0), point(2, 0), point(3, 0), point(4, 100)];
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(finding.flatten).toContain("arrives only at the widest width");
    expect(finding.flatten).toContain("±4%");
  });

  it("says there is no flat point when the curve does not rise", () => {
    const points = [point(1, 100), point(2, 50), point(3, 0)];
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(finding.flatten).toContain("does not rise");
  });

  it("says the sweep produced nothing when there are no points", () => {
    const finding = curveFinding({
      withoutCosts: summaryOf([]),
      withCosts: summaryOf([]),
      plateauTolerance: 0.01,
    });

    expect(finding.flatten).toContain("no points");
  });
});

describe("peakPhrase", () => {
  it("says the narrowest width wins when the curve falls at every step", () => {
    const points = [point(1, 100), point(2, 80), point(3, 60)];
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(finding.withoutCosts).toContain("falls at every step");
    expect(finding.withoutCosts).toContain("±1%");
  });

  it("names an interior peak with its net when the peak is sharp", () => {
    const points = [point(1, 0), point(2, 50), point(3, 200), point(4, 40)];
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(finding.withoutCosts).toContain("the best width is ±3%");
    expect(finding.withoutCosts).toContain("$200.00");
  });

  it("states a single-step peak when no neighbour is within tolerance", () => {
    const points = [point(1, 0), point(2, 50), point(3, 200), point(4, 40)];
    const finding = curveFinding({
      withoutCosts: summaryOf(points),
      withCosts: summaryOf(points),
      plateauTolerance: 0.01,
    });

    expect(finding.withoutCosts).toContain("the peak is a single step");
  });
});
