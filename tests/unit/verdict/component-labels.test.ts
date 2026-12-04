import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import {
  COMPONENT_LABEL,
  COMPONENT_SCALE,
  HEALTH_DISCLOSURE,
} from "../../../core/verdict/component-labels.js";
import {
  scoreCostRatio,
  scoreDrawdown,
  scoreFeeCoversCost,
  scoreTimeInRange,
} from "../../../core/engine/score/components.js";
import type { ComponentId } from "../../../core/engine/score/components.js";
import { computePositionHealth } from "../../../core/engine/score/position-health.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { Summary } from "../../../core/types/simulate-io.js";

/**
 * The breakdown's vocabulary, pinned against the engine that produces the numbers
 * it labels.
 *
 * The failure this file exists to prevent is quiet: a label that says "full marks
 * once fees cover costs" next to a scale that actually awards partial credit at
 * 80%, or a row labelled "drawdown" that is showing the time-in-range score. Both
 * read perfectly and are wrong.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const IDS: readonly ComponentId[] = ["timeInRange", "feeCoversCost", "drawdown", "costRatio"];

describe("every component id has a label and a scale", () => {
  it("covers exactly the four ids the engine emits", () => {
    expect(Object.keys(COMPONENT_LABEL).sort()).toEqual([...IDS].sort());
    expect(Object.keys(COMPONENT_SCALE).sort()).toEqual([...IDS].sort());
  });

  it("gives each component a distinct label", () => {
    // Two rows with the same name would make the breakdown unreadable and would
    // hide the fact that one of the four is missing.
    expect(new Set(IDS.map((id) => COMPONENT_LABEL[id])).size).toBe(IDS.length);
  });

  it("labels the components the engine actually produces", () => {
    // A real run's component ids, not a hand-typed list: if the engine renamed an
    // id, this fails here rather than rendering a row with no label.
    const summary: Summary = {
      sizeUsd: 1000,
      fee: { low: 260, mid: 520, high: 1040, tvlAssumed: { low: 1, mid: 1, high: 1 } },
      ilUsd: -162,
      ilPct: -0.162,
      entryCost: 1.36,
      exitCost: 1.36,
      rebalanceCount: 3,
      rebalanceCost: 8.16,
      netUsd: 346,
      netPct: 0.346,
      netVsHodlUsd: 490,
      timeInRange: 0.4981,
      breakEvenDay: 15,
      exitCount: 3,
      daysSimulated: 90,
      interval: "day",
      costsIncluded: true,
    };

    const ids = computePositionHealth(summary, CONFIG).components.map((part) => part.id);
    expect(ids).toEqual(IDS);
  });
});

describe("the scale descriptions match the engine", () => {
  it("describes the time-in-range component as a share of closes", () => {
    // "closes" rather than "days": the component is a share of the series'
    // candles, and on an hourly window those are hours.
    expect(COMPONENT_SCALE.timeInRange).toContain("share of closes");
  });

  it("describes fee-covers-cost as full marks, which is what the engine awards", () => {
    expect(COMPONENT_SCALE.feeCoversCost).toContain("full marks");
    expect(scoreFeeCoversCost(100, 100, 30).points).toBe(30);
  });

  it("describes the drawdown ends that the engine actually uses", () => {
    // -50% is zero and 0% is full. If either changed, the sentence would be a
    // lie that no numeric test would catch.
    expect(scoreDrawdown(0, 20).points).toBe(20);
    expect(scoreDrawdown(-0.5, 20).points).toBe(0);
    expect(COMPONENT_SCALE.drawdown).toContain("-50%");
  });

  it("describes the cost-ratio ends that the engine actually uses", () => {
    expect(scoreCostRatio(0, 100, 15).points).toBe(15);
    expect(scoreCostRatio(50, 100, 15).points).toBe(0);
    expect(COMPONENT_SCALE.costRatio).toContain("50%");
  });

  it("does not call time in range a percentage of the position", () => {
    // It is a share of days, and `timeInRange` is a fraction of the window. A
    // sentence that said "share of the position" would describe a different
    // measurement with the same name.
    expect(scoreTimeInRange(0.5, 35).detail).toContain("time in range");
  });
});

describe("the mandatory disclosure", () => {
  it("says it is computed by Ambang and not a Coingecko field", () => {
    expect(HEALTH_DISCLOSURE).toBe(
      "Computed by Ambang from simulation output. Not a Coingecko field.",
    );
  });

  it("never claims Coingecko produced the score", () => {
    expect(HEALTH_DISCLOSURE).not.toMatch(/by Coingecko|Coingecko score|Coingecko data/i);
  });
});
