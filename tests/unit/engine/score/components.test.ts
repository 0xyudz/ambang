import { describe, it, expect } from "vitest";

import {
  scoreCostRatio,
  scoreDrawdown,
  scoreFeeCoversCost,
  scoreTimeInRange,
} from "../../../../core/engine/score/components.js";

/**
 * Each component is pinned at its midpoint, its ends and its edges, because the
 * four scales are the part a reader is most likely to check by hand. A change to
 * one scale must fail here rather than move the total by a few points that nobody
 * notices.
 *
 * Weights below are the configured ones (35 / 30 / 20 / 15) so the expected point
 * values are the real ones.
 */

const TIME_WEIGHT = 35;
const FEE_WEIGHT = 30;
const DRAWDOWN_WEIGHT = 20;
const RATIO_WEIGHT = 15;

describe("scoreTimeInRange", () => {
  it("gives 0 points at 0% in range", () => {
    expect(scoreTimeInRange(0, TIME_WEIGHT).points).toBe(0);
  });

  it("gives half the weight at 50% in range", () => {
    expect(scoreTimeInRange(0.5, TIME_WEIGHT).points).toBeCloseTo(17.5, 12);
  });

  it("gives full weight at 100% in range", () => {
    expect(scoreTimeInRange(1, TIME_WEIGHT).points).toBe(TIME_WEIGHT);
  });

  it("reports max as the weight, not a hardcoded 35", () => {
    expect(scoreTimeInRange(1, 10).max).toBe(10);
  });

  it("returns zero points and a missing flag for null, not a bad score", () => {
    // The difference between "never in range" and "not measured" is the whole
    // reason this component has a missing flag.
    const component = scoreTimeInRange(null, TIME_WEIGHT);

    expect(component.points).toBe(0);
    expect(component.max).toBe(TIME_WEIGHT);
    expect(component.detail).toBe("no data");
    expect(component.isMissing).toBe(true);
  });

  it("is not missing when the value is present", () => {
    expect(scoreTimeInRange(0, TIME_WEIGHT).isMissing).toBe(false);
  });

  it("clamps a value above 1 to full marks", () => {
    expect(scoreTimeInRange(1.5, TIME_WEIGHT).points).toBe(TIME_WEIGHT);
  });

  it("clamps a negative value to zero", () => {
    expect(scoreTimeInRange(-0.2, TIME_WEIGHT).points).toBe(0);
  });

  it("rejects a NaN value rather than returning NaN points", () => {
    expect(() => scoreTimeInRange(Number.NaN, TIME_WEIGHT)).toThrow(/timeInRange/);
  });

  it("rejects a negative weight", () => {
    expect(() => scoreTimeInRange(1, -1)).toThrow(/weight/);
  });
});

describe("scoreFeeCoversCost", () => {
  it("gives full points when the fee exceeds the costs", () => {
    expect(scoreFeeCoversCost(100, 50, FEE_WEIGHT).points).toBe(FEE_WEIGHT);
  });

  it("gives full points when the fee exactly covers the costs", () => {
    expect(scoreFeeCoversCost(50, 50, FEE_WEIGHT).points).toBe(FEE_WEIGHT);
  });

  it("gives full points when there are no costs to cover", () => {
    // No costs is not a divide-by-zero; the position covered everything it had to.
    const component = scoreFeeCoversCost(0, 0, FEE_WEIGHT);

    expect(component.points).toBe(FEE_WEIGHT);
    expect(component.detail).toBe("no costs to cover");
  });

  it("gives zero when the fee is zero and costs exist", () => {
    expect(scoreFeeCoversCost(0, 50, FEE_WEIGHT).points).toBe(0);
  });

  it("is proportional at half coverage", () => {
    expect(scoreFeeCoversCost(15, 30, FEE_WEIGHT).points).toBeCloseTo(15, 12);
  });

  it("reports the coverage percentage in the detail", () => {
    expect(scoreFeeCoversCost(15, 30, FEE_WEIGHT).detail).toMatch(/50\.00%/);
  });

  it("rejects a negative fee", () => {
    expect(() => scoreFeeCoversCost(-1, 10, FEE_WEIGHT)).toThrow(/fee/);
  });

  it("rejects negative costs", () => {
    expect(() => scoreFeeCoversCost(1, -10, FEE_WEIGHT)).toThrow(/costs/);
  });
});

describe("scoreDrawdown", () => {
  it("gives full points with no loss", () => {
    expect(scoreDrawdown(0, DRAWDOWN_WEIGHT).points).toBe(DRAWDOWN_WEIGHT);
  });

  it("gives full points when the position gained", () => {
    expect(scoreDrawdown(0.1, DRAWDOWN_WEIGHT).points).toBe(DRAWDOWN_WEIGHT);
  });

  it("gives half the weight at -25%", () => {
    expect(scoreDrawdown(-0.25, DRAWDOWN_WEIGHT).points).toBeCloseTo(10, 12);
  });

  it("gives zero at exactly -50%", () => {
    expect(scoreDrawdown(-0.5, DRAWDOWN_WEIGHT).points).toBe(0);
  });

  it("stays at zero past -50%", () => {
    expect(scoreDrawdown(-0.8, DRAWDOWN_WEIGHT).points).toBe(0);
  });

  it("names impermanent loss, which is what it measures", () => {
    expect(scoreDrawdown(-0.25, DRAWDOWN_WEIGHT).detail).toMatch(/impermanent loss/);
  });

  it("rejects a non-finite IL", () => {
    expect(() => scoreDrawdown(Number.NaN, DRAWDOWN_WEIGHT)).toThrow(/ilPct/);
  });
});

describe("scoreCostRatio", () => {
  it("gives full points when costs are zero", () => {
    expect(scoreCostRatio(0, 100, RATIO_WEIGHT).points).toBe(RATIO_WEIGHT);
  });

  it("gives half the weight at a 25% cost ratio", () => {
    expect(scoreCostRatio(25, 100, RATIO_WEIGHT).points).toBeCloseTo(7.5, 12);
  });

  it("gives zero at a 50% cost ratio", () => {
    expect(scoreCostRatio(50, 100, RATIO_WEIGHT).points).toBe(0);
  });

  it("stays at zero above 50%", () => {
    expect(scoreCostRatio(75, 100, RATIO_WEIGHT).points).toBe(0);
  });

  it("gives zero for an empty comparison, not full marks", () => {
    // Full marks for comparing nothing to nothing would be a lie.
    const component = scoreCostRatio(0, 0, RATIO_WEIGHT);

    expect(component.points).toBe(0);
    expect(component.detail).toBe("nothing to compare");
  });

  it("gives zero when there is no fee to compare against", () => {
    const component = scoreCostRatio(10, 0, RATIO_WEIGHT);

    expect(component.points).toBe(0);
    expect(component.detail).toBe("no fee to compare against");
  });

  it("reports the ratio in the detail", () => {
    expect(scoreCostRatio(25, 100, RATIO_WEIGHT).detail).toMatch(/25\.00%/);
  });

  it("rejects a negative cost", () => {
    expect(() => scoreCostRatio(-1, 100, RATIO_WEIGHT)).toThrow(/cost/);
  });
});

describe("the component contract", () => {
  const cases = [
    scoreTimeInRange(0.5, TIME_WEIGHT),
    scoreFeeCoversCost(15, 30, FEE_WEIGHT),
    scoreDrawdown(-0.25, DRAWDOWN_WEIGHT),
    scoreCostRatio(25, 100, RATIO_WEIGHT),
  ];

  it("never returns points above max", () => {
    for (const component of cases) {
      expect(component.points).toBeLessThanOrEqual(component.max);
    }
  });

  it("never returns negative points", () => {
    for (const component of cases) {
      expect(component.points).toBeGreaterThanOrEqual(0);
    }
  });

  it("always carries a non-empty detail", () => {
    for (const component of cases) {
      expect(component.detail.length).toBeGreaterThan(0);
    }
  });

  it("carries the id of the thing it measured, so a bar cannot be labelled from its position", () => {
    // The breakdown pairs four bars with four components. Pairing by array index
    // would make the labels depend on the order of a list in another file, so a
    // reordering would print "drawdown" next to the time-in-range score and no
    // test would notice.
    expect(scoreTimeInRange(1, TIME_WEIGHT).id).toBe("timeInRange");
    expect(scoreFeeCoversCost(10, 5, FEE_WEIGHT).id).toBe("feeCoversCost");
    expect(scoreDrawdown(0, DRAWDOWN_WEIGHT).id).toBe("drawdown");
    expect(scoreCostRatio(1, 10, RATIO_WEIGHT).id).toBe("costRatio");
  });

  it("marks only the null time-in-range case as missing", () => {
    const missing = [scoreTimeInRange(null, TIME_WEIGHT), ...cases];

    expect(missing.filter((component) => component.isMissing)).toHaveLength(1);
  });
});
