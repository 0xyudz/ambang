import { describe, expect, it } from "vitest";

import {
  exitGapLine,
  netGapLine,
  timeInRangeGapLine,
  unavailableReason,
  windowGapLine,
} from "../../../core/format/resolution-gap-copy.js";
import type { ResolutionArm, ResolutionGap, ResolutionUnavailable } from "../../../core/types/resolution-gap.js";

/**
 * The sentences the Resolution Gap is allowed to say.
 *
 * ## Why these are pinned as strings
 *
 * The finding is a comparison between two resolutions of one position, and the
 * honest form of it is a **floor**: hourly candles still cannot see an exit that
 * happens and reverses inside an hour, so the hourly count is the best available
 * estimate and the daily count is a lower bound. The word "at least" is the whole
 * difference between a measurement and a claim of omniscience, and it is exactly
 * the kind of qualifier a refactor drops without any test failing.
 *
 * The numbers below are the **measured** ones from the committed 2026-12-04
 * snapshots, so a formatter that drifted is caught against real magnitudes.
 */

const BOUNDS = { lower: 94.63666201323994, upper: 96.54851377108318 };

/** The 30-day window both arms cover: the entry plus 697 hourly closes. */
const OPENED_AT = 1_793_833_200;
const ENDS_AT = 1_793_833_200 + 697 * 3_600;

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

/** The measured Orca SOL/USDC ±10% case, with one field overridable per test. */
function gap(overrides: Partial<ResolutionGap> = {}): ResolutionGap {
  return {
    bounds: BOUNDS,
    entryPrice: 95.59258789216156,
    openedAt: OPENED_AT,
    endsAt: ENDS_AT,
    daily: arm(),
    hourly: arm({ candles: 697, timeInRange: 0.177, exitCount: 6, rebalanceCost: 15.58, feeMid: 67.95, netUsd: -96.69 }),
    timeInRangeGapPp: -0.9,
    missedExits: 5,
    netSignFlip: false,
    costsIncluded: true,
    ...overrides,
  };
}

describe("exitGapLine", () => {
  it("says 'at least', because the hourly count is itself a lower bound", () => {
    // The measured Orca ±10% case: 1 daily exit, 6 hourly ones.
    const line = exitGapLine(gap());

    expect(line).toContain("at least 5 exits went unseen");
  });

  it("never claims the hourly series found every exit", () => {
    // "missed 5 exits" would read as a complete correction. The hourly series
    // cannot see an exit that reverses inside one hour, so the claim is a floor.
    const line = exitGapLine(gap());

    expect(line).not.toContain("exactly");
    expect(line).not.toMatch(/found them all|all the exits/);
  });

  it("states both counts, so the reader can check the subtraction", () => {
    const line = exitGapLine(gap());

    expect(line).toContain("the daily series saw 1 exit");
    expect(line).toContain("hourly closes show 6 exits");
  });

  it("pluralises a single exit on both sides", () => {
    // Measured on Orca at ±30%: 0 daily exits, 4 hourly ones.
    const line = exitGapLine(
      gap({
        daily: arm({ exitCount: 0 }),
        hourly: arm({ exitCount: 4 }),
        missedExits: 4,
      }),
    );

    expect(line).toContain("the daily series saw 0 exits");
    expect(line).toContain("at least 4 exits went unseen");
  });

  it("reports agreement as agreement rather than as a gap of zero", () => {
    const line = exitGapLine(
      gap({ daily: arm({ exitCount: 0 }), hourly: arm({ exitCount: 0 }), missedExits: 0 }),
    );

    expect(line).toContain("saw all 0 exits");
    expect(line).not.toContain("at least");
  });

  it("does not invent a gap when the hourly series saw fewer exits", () => {
    // Not observed on the committed data, but a caller could pass it, and a
    // negative "went unseen" would be nonsense on screen.
    const line = exitGapLine(
      gap({ daily: arm({ exitCount: 4 }), hourly: arm({ exitCount: 2 }), missedExits: -2 }),
    );

    expect(line).not.toContain("-2");
  });
});

describe("netGapLine", () => {
  it("names a sign flip as the finding it is", () => {
    // Measured on PancakeSwap USDT/USDC at ±1%: +$16.00 daily, -$7.11 hourly.
    const line = netGapLine(
      gap({ daily: arm({ netUsd: 16 }), hourly: arm({ netUsd: -7.11 }), netSignFlip: true }),
    );

    expect(line).toContain("+$16.00");
    expect(line).toContain("-$7.11");
    expect(line).toContain("turns a profit into a loss");
  });

  it("reports a non-flip difference without calling it a flip", () => {
    const line = netGapLine(gap());

    expect(line).toContain("-$62.90");
    expect(line).toContain("-$96.69");
    expect(line).not.toContain("turns a profit into a loss");
  });

  it("explains a zero difference instead of reporting it as a finding", () => {
    // With costs excluded the two nets are identical by construction, and a
    // reader who saw "$0.00 difference" would think resolution had no effect.
    const line = netGapLine(gap({ costsIncluded: false }));

    expect(line).toContain("costs were excluded");
    expect(line).not.toContain("$");
  });
});

describe("timeInRangeGapLine", () => {
  it("gives both percentages and the direction of the difference", () => {
    const line = timeInRangeGapLine(gap());

    expect(line).toContain("18.6%");
    expect(line).toContain("17.7%");
    expect(line).toContain("0.9% less time in range");
  });

  it("says 'more' when the hourly series saw more time in range", () => {
    const line = timeInRangeGapLine(gap({ timeInRangeGapPp: 1.6 }));

    expect(line).toContain("1.6% more time in range");
  });

  it("refuses to compare when one arm had no closes", () => {
    const line = timeInRangeGapLine(
      gap({ daily: arm({ timeInRange: null }), timeInRangeGapPp: null }),
    );

    expect(line).toContain("not comparable");
  });
});

describe("windowGapLine", () => {
  it("states the window both arms covered, so the comparison is like for like", () => {
    const line = windowGapLine(gap(), false);

    expect(line).toContain("opened at $95.59");
    expect(line).toContain("29.04 days");
    expect(line).toContain("only the resolution differs");
  });

  it("says the span is shorter than the card above when the window was cut", () => {
    // The panel compares the longest window hourly closes cover — 31 days — while
    // the card above may show 90. A reader who was not told would assume the
    // panel had checked the whole 90.
    const line = windowGapLine(gap(), true);

    expect(line).toContain("29.04 days");
    expect(line).toContain("shorter than the card above");
    expect(line).not.toContain("only the resolution differs");
  });

  it("states the span in both modes, so the reader always knows what was compared", () => {
    // The two modes differ in scope, not in measurement. Both must name the span.
    expect(windowGapLine(gap(), false)).toContain("29.04 days");
    expect(windowGapLine(gap(), true)).toContain("29.04 days");
  });
});

describe("unavailableReason", () => {
  it("gives every reason its own sentence", () => {
    const reasons: readonly ResolutionUnavailable[] = [
      "no-hourly-series",
      "hourly-starts-after-entry",
      "hourly-ends-before-window",
      "entry-price-disagrees",
      "bounds-disagree",
      "window-too-short",
      "computation-failed",
    ];

    const sentences = reasons.map(unavailableReason);

    expect(new Set(sentences).size).toBe(reasons.length);
    for (const sentence of sentences) expect(sentence.trim().length).toBeGreaterThan(0);
  });

  it("does not describe missing data as a zero gap", () => {
    // The failure this guards against is a dash that reads like a measurement.
    expect(unavailableReason("no-hourly-series")).toContain("no hourly series");
    expect(unavailableReason("no-hourly-series")).not.toContain("0");
  });
});
