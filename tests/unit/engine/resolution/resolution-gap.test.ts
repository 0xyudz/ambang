import { describe, expect, it } from "vitest";

import { resolutionGap } from "../../../../core/engine/resolution/resolution-gap.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";

/**
 * The comparison itself: two engine runs, one position.
 *
 * ## Why the inputs are hand-built `SimulateOutput`s
 *
 * The real path runs `simulate` twice over a 700-candle hourly series, which makes
 * this module's arithmetic hard to see through the engine's. These cases pin the
 * decisions — which disagreements are refusals, how a sign flip is decided, what
 * `null` means — against values chosen so the answer is obvious. The integration
 * test then proves the real path produces the measured numbers.
 *
 * ## The claim being protected
 *
 * A gap is only legitimate if the two runs share an entry price and bounds. The
 * first attempt at this feature compared a 30-candle daily window with a
 * 720-candle hourly one and reported a large difference that was entirely a 4.96%
 * entry-price difference between two different positions. So the refusal is a
 * first-class outcome here, not an assertion.
 */

/** A minimal output carrying only the fields this module reads. */
function output(overrides: {
  entryPrice?: number;
  lower?: number;
  upper?: number;
  timeInRange?: number | null;
  exitCount?: number;
  rebalanceCost?: number;
  feeMid?: number;
  netUsd?: number;
  candles?: number;
}): SimulateOutput {
  const entry = overrides.entryPrice ?? 100;
  const lower = overrides.lower ?? 90;
  const upper = overrides.upper ?? 110;

  return {
    engineVersion: "1.0.0",
    spot: entry,
    entryPrice: entry,
    spotVsEntryPct: 0,
    bounds: { lower, upper },
    model: { model: "clmm", isConservative: false, reason: "test" },
    series: [],
    summary: {
      sizeUsd: 1_000,
      fee: { low: 1, mid: overrides.feeMid ?? 100, high: 200, tvlAssumed: { low: 1, mid: 1, high: 1 } },
      ilUsd: -10,
      ilPct: -0.01,
      entryCost: 1,
      exitCost: 1,
      rebalanceCount: overrides.exitCount ?? 0,
      rebalanceCost: overrides.rebalanceCost ?? 0,
      netUsd: overrides.netUsd ?? 50,
      netPct: 0.05,
      netVsHodlUsd: 0,
      timeInRange: overrides.timeInRange === undefined ? 0.5 : overrides.timeInRange,
      breakEvenDay: null,
      exitCount: overrides.exitCount ?? 0,
      daysSimulated: overrides.candles ?? 30,
      interval: "day",
      costsIncluded: true,
    },
    health: { score: 50, band: "borderline", components: [] } as unknown as SimulateOutput["health"],
  };
}

const WINDOW = { openedAt: 1_000, endsAt: 2_000, costsIncluded: true };

function gapOf(daily: SimulateOutput, hourly: SimulateOutput) {
  return resolutionGap({ daily, hourly, ...WINDOW });
}

describe("resolutionGap", () => {
  it("reports a gap when both runs are the same position", () => {
    const result = gapOf(output({}), output({}));

    expect(result.kind).toBe("gap");
  });

  it("refuses when the entry prices differ, because the runs are two positions", () => {
    // The measured confound: a 4.96% entry difference made a naive daily-vs-hourly
    // comparison report a resolution effect that was really a range difference.
    const result = gapOf(output({ entryPrice: 100 }), output({ entryPrice: 95.04, lower: 85, upper: 105 }));

    expect(result).toEqual({ kind: "unavailable", reason: "entry-price-disagrees" });
  });

  it("refuses when the bounds differ even at the same entry price", () => {
    // `computeBounds` is deterministic, so this can only happen if a caller passed
    // two different widths. It is a bug, and reporting a gap from it would be worse
    // than refusing.
    const result = gapOf(output({}), output({ lower: 80, upper: 120 }));

    expect(result).toEqual({ kind: "unavailable", reason: "bounds-disagree" });
  });

  it("counts the exits the daily series could not see", () => {
    const result = gapOf(output({ exitCount: 1 }), output({ exitCount: 6, candles: 697 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.missedExits).toBe(5);
  });

  it("reports zero missed exits as zero rather than as a missing value", () => {
    // A wide range genuinely has no exits at either resolution, which is a
    // measurement and not an absence.
    const result = gapOf(output({ exitCount: 0 }), output({ exitCount: 0 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.missedExits).toBe(0);
  });

  it("gives the time-in-range gap in percentage points, hourly minus daily", () => {
    const result = gapOf(output({ timeInRange: 0.186 }), output({ timeInRange: 0.177 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.timeInRangeGapPp).toBeCloseTo(-0.9, 6);
  });

  it("returns null for the time gap when an arm had no closes", () => {
    // `null` is unknown, not zero: an empty arm was never measured.
    const result = gapOf(output({ timeInRange: null }), output({ timeInRange: 0.5 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.timeInRangeGapPp).toBeNull();
  });

  it("flags a net sign flip, which is the finding that matters", () => {
    // Measured on PancakeSwap USDT/USDC at ±1%: +$16.00 daily, -$7.11 hourly.
    const result = gapOf(output({ netUsd: 16 }), output({ netUsd: -7.11 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.netSignFlip).toBe(true);
  });

  it("does not call two losses a flip", () => {
    const result = gapOf(output({ netUsd: -62.9 }), output({ netUsd: -96.69 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.netSignFlip).toBe(false);
  });

  it("does not call an exact zero and a small profit a flip", () => {
    // Zero counts as a profit, so rounding a position to flat does not raise a
    // finding that would be an artefact of the cent.
    const result = gapOf(output({ netUsd: 0 }), output({ netUsd: 0.01 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.netSignFlip).toBe(false);
  });

  it("carries the shared bounds and entry price through, so a reader can check", () => {
    const result = gapOf(output({ entryPrice: 95.59 }), output({ entryPrice: 95.59 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.entryPrice).toBe(95.59);
    expect(result.gap.bounds).toEqual({ lower: 90, upper: 110 });
  });

  it("carries the window it compared", () => {
    const result = gapOf(output({}), output({}));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.openedAt).toBe(WINDOW.openedAt);
    expect(result.gap.endsAt).toBe(WINDOW.endsAt);
  });

  it("records whether costs were included, so a zero cost gap is explainable", () => {
    const excluded = resolutionGap({
      daily: output({ rebalanceCost: 5 }),
      hourly: output({ rebalanceCost: 50 }),
      openedAt: 1_000,
      endsAt: 2_000,
      costsIncluded: false,
    });

    expect(excluded.kind).toBe("gap");
    if (excluded.kind !== "gap") return;
    expect(excluded.gap.costsIncluded).toBe(false);
  });

  it("reports the fee on both arms, because resolution changes it too", () => {
    // Measured at ±10% on Orca: daily fee $88.76, hourly fee $67.95. Patching only
    // the rebalance term would report the exits and hide the larger fee effect.
    const result = gapOf(output({ feeMid: 88.76 }), output({ feeMid: 67.95 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.daily.feeMid).toBe(88.76);
    expect(result.gap.hourly.feeMid).toBe(67.95);
  });

  it("reports the candle counts so the sample sizes are visible", () => {
    const result = gapOf(output({ candles: 30 }), output({ candles: 697 }));

    expect(result.kind).toBe("gap");
    if (result.kind !== "gap") return;
    expect(result.gap.daily.candles).toBe(30);
    expect(result.gap.hourly.candles).toBe(697);
  });
});
