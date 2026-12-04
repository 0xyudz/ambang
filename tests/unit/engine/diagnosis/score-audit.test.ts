import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  COST_RATIO_ZERO,
  auditScore,
} from "../../../../core/engine/diagnosis/score-audit.js";
import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import { scoreCostRatio, scoreFeeCoversCost } from "../../../../core/engine/score/components.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * The audit of the published score.
 *
 * ## The finding these tests pin
 *
 * `feeCoversCost` and `costRatio` are both monotone functions of the single ratio
 * `r = fee / costs`:
 *
 * ```
 * feeCoversCost = 30 * min(1, r)
 * costRatio     = 15 * max(0, 1 - 0.5 / r)
 * ```
 *
 * So they cannot disagree, and 45 of the 100 points carry one quantity's worth of
 * evidence. That was measured across 324 runs on the committed snapshots with a
 * maximum deviation of `3.6e-15`.
 *
 * ## Why the audit derives from the real scorers
 *
 * If the test re-implemented the formulas, it would keep passing after a rescale and
 * the audit would keep claiming redundancy that no longer existed. Both halves are
 * therefore computed by calling the shipped functions, and the redundancy claim is
 * only made when the published points match that derivation.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

function summary(overrides: Partial<Summary> = {}): Summary {
  return {
    sizeUsd: 1000,
    fee: { low: 700, mid: 750, high: 800, tvlAssumed: { low: 2000, mid: 1000, high: 500 } },
    ilUsd: -100,
    ilPct: -0.05,
    entryCost: 1,
    exitCost: 1,
    rebalanceCount: 3,
    rebalanceCost: 8.39,
    netUsd: 639.61,
    netPct: 0.63961,
    netVsHodlUsd: 120,
    timeInRange: 0.474,
    breakEvenDay: 12,
    exitCount: 3,
    daysSimulated: 90,
    interval: "day",
    costsIncluded: true,
    ...overrides,
  };
}

function auditOf(overrides: Partial<Summary> = {}) {
  const value = summary(overrides);
  return auditScore({
    health: computePositionHealth(value, CONFIG),
    fee: value.fee.mid,
    costs: value.entryCost + value.exitCost + value.rebalanceCost,
  });
}

describe("the two components are one quantity", () => {
  it("derives both from fee/costs using the shipped scorers", () => {
    // The derivation itself, pinned so a change to either scale fails here rather
    // than silently invalidating the audit's claim. `scoreCostRatio` is called with
    // (cost = 1, fee = ratio), so its internal ratio is `1 / ratio`.
    const ratio = 3;
    expect(scoreFeeCoversCost(ratio, 1, 30).points).toBe(30);
    expect(scoreCostRatio(1, ratio, 15).points).toBeCloseTo(15 * (1 - 1 / ratio / COST_RATIO_ZERO), 12);
  });

  it("finds the pair redundant on the measured Orca run", () => {
    // fee 750 / costs 10.39 = 72.2, so both components are at their ceiling.
    const audit = auditOf();

    expect(audit.redundantPairs).toHaveLength(1);
    expect(audit.redundantPairs[0]?.a).toBe("feeCoversCost");
    expect(audit.redundantPairs[0]?.b).toBe("costRatio");
  });

  it("reports the ratio both components are functions of", () => {
    const audit = auditOf();
    const pair = audit.redundantPairs[0];

    expect(pair?.ratio).toBeCloseTo(750 / 10.39, 10);
  });

  it("counts the redundant pair once, not twice", () => {
    // 30 + 15 = 45 points of scale, but only one quantity's worth of evidence, so
    // 15 of those points are the second view and add nothing.
    const audit = auditOf();

    expect(audit.redundantPairs[0]?.pointsTogether).toBe(45);
    expect(audit.redundantPoints).toBe(15);
    expect(audit.independentPoints).toBe(85);
  });

  it("holds at every fee/costs ratio that puts both components off their ceiling", () => {
    // Below r = 2 both components are strictly proportional, which is the range
    // where a reader would most expect them to be measuring different things.
    for (const ratio of [0.1, 0.5, 1, 1.5, 1.9]) {
      const fee = { low: ratio * 10, mid: ratio * 10, high: ratio * 10, tvlAssumed: { low: 2000, mid: 1000, high: 500 } };
      const audit = auditOf({ fee, entryCost: 5, exitCost: 5, rebalanceCost: 0 });

      expect(audit.redundantPairs).toHaveLength(1);
      expect(audit.redundantPoints).toBe(15);
    }
  });

  it("claims no redundancy when the published points do not match the derivation", () => {
    // The guard that keeps the sentence from outliving the fact. A summary whose
    // components were scaled differently must not be reported as redundant.
    const value = summary();
    const health = computePositionHealth(value, CONFIG);
    const tampered = {
      ...health,
      components: health.components.map((component) =>
        component.id === "costRatio" ? { ...component, points: 3 } : component,
      ),
    };

    const audit = auditScore({ health: tampered, fee: value.fee.mid, costs: 10.39 });

    expect(audit.redundantPairs).toHaveLength(0);
    expect(audit.redundantPoints).toBe(0);
    expect(audit.independentPoints).toBe(audit.max);
  });

  it("makes no ratio claim when there are no costs to divide by", () => {
    // A run with costs excluded has no cost term at all, so `fee / costs` is not a
    // number. The audit must report nothing rather than divide by zero.
    const audit = auditOf({ entryCost: 0, exitCost: 0, rebalanceCost: 0, rebalanceCount: 0 });

    expect(audit.redundantPairs).toHaveLength(0);
    expect(audit.redundantPoints).toBe(0);
  });
});

describe("saturation", () => {
  it("reports a component at full marks as an absence of evidence", () => {
    // fee 750 against costs 10.39 clears both ceilings, so both components are
    // saturated and neither could have separated two ranges.
    const audit = auditOf();

    expect(audit.saturated.map((component) => component.id)).toContain("feeCoversCost");
  });

  it("does not report a component that lost points", () => {
    // The guard that makes the list mean something: a component below its ceiling
    // did discriminate, and listing it would make the finding meaningless.
    const audit = auditOf();
    const ids = audit.saturated.map((component) => component.id);

    expect(ids).not.toContain("drawdown");
  });

  it("never reports a missing component as saturated", () => {
    // A missing component scored zero points, which is not full marks — but it must
    // also not be reported as having discriminated.
    const audit = auditOf({ timeInRange: null });

    expect(audit.saturated.map((component) => component.id)).not.toContain("timeInRange");
  });
});

describe("the audit never reweights the score", () => {
  it("carries the total and maximum through unchanged", () => {
    // The audit is a statement about the score, not a second score. If it could
    // change the total the card would show two numbers that disagree.
    const value = summary();
    const health = computePositionHealth(value, CONFIG);
    const audit = auditScore({ health, fee: value.fee.mid, costs: 10.39 });

    expect(audit.total).toBe(health.total);
    expect(audit.max).toBe(health.max);
  });

  it("keeps independentPoints plus redundantPoints equal to the scale", () => {
    for (const ratio of [0.5, 2, 50]) {
      const fee = { low: ratio * 10, mid: ratio * 10, high: ratio * 10, tvlAssumed: { low: 2000, mid: 1000, high: 500 } };
      const audit = auditOf({ fee, entryCost: 5, exitCost: 5, rebalanceCost: 0 });

      expect(audit.independentPoints + audit.redundantPoints).toBeCloseTo(audit.max, 10);
    }
  });
});
