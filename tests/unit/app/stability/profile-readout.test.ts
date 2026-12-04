import { describe, it, expect } from "vitest";

import { periodProfile } from "../../../../core/format/period-profile.js";
import { PROFILE_IDLE, periodReadout } from "../../../../app/src/pages/stability/profile-readout.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../../core/types/stability.js";

/**
 * The readout's job is the sample, not the number.
 *
 * The point already prints its share. What the chart cannot show is how many
 * starting points sit behind it: a 120-day share on the committed snapshots rests on
 * 27 windows against 212 for the 7-day share, and the chart draws them as the same
 * size dot. These tests pin that the readout says so, and that an unmeasured period
 * says *why* rather than printing a dash with no explanation.
 */

const DAYS = [7, 14, 30, 60, 120];

function cell(windowDays: number, survival: number | null, windows: number, failures = 0): StabilityCell {
  return { widthPct: 15, windowDays, survival, windows, failures };
}

function row(cells: readonly StabilityCell[]): StabilityRow {
  const shares = cells
    .map((entry) => entry.survival)
    .filter((share): share is number => share !== null);

  return {
    widthPct: 15,
    cells,
    worstSurvival: shares.length === 0 ? null : Math.min(...shares),
    bestSurvival: shares.length === 0 ? null : Math.max(...shares),
  };
}

function gridOf(cells: readonly StabilityCell[]): StabilityGrid {
  return {
    widthsPct: [15],
    windowDays: DAYS,
    rows: [row(cells)],
    robustWidthPct: null,
    survivalTarget: 0.8,
  };
}

const MEASURED = gridOf([
  cell(7, 0.94, 212),
  cell(14, 0.88, 205),
  cell(30, 0.83, 189),
  cell(60, 0.82, 159),
  cell(120, 0.96, 99),
]);

describe("before a period is chosen", () => {
  it("gives the instruction rather than a number", () => {
    expect(periodReadout(periodProfile(MEASURED, 15)!, null, 10)).toBe(PROFILE_IDLE);
  });

  it("names both ways to drive the chart", () => {
    expect(PROFILE_IDLE).toContain("Hover");
    expect(PROFILE_IDLE).toContain("arrow keys");
  });
});

describe("a measured period", () => {
  it("names the width and the period length", () => {
    const readout = periodReadout(periodProfile(MEASURED, 15)!, 3, 10);

    expect(readout).toContain("±15%");
    expect(readout).toContain("60 days");
  });

  it("prints the share and the sample it was computed over", () => {
    const readout = periodReadout(periodProfile(MEASURED, 15)!, 3, 10);

    expect(readout).toContain("82%");
    expect(readout).toContain("159 starting points");
  });

  it("says 'point' rather than 'points' for a sample of one", () => {
    const one = gridOf([cell(7, 0.5, 1), cell(14, null, 0), cell(30, null, 0), cell(60, null, 0), cell(120, null, 0)]);
    expect(periodReadout(periodProfile(one, 15)!, 0, 10)).toContain("1 starting point");
  });

  it("mentions refused windows so the sample is not overstated", () => {
    const refused = gridOf([
      cell(7, 0.9, 100, 12),
      cell(14, null, 0),
      cell(30, null, 0),
      cell(60, null, 0),
      cell(120, null, 0),
    ]);
    const readout = periodReadout(periodProfile(refused, 15)!, 0, 10);

    expect(readout).toContain("12 more could not be simulated");
  });

  it("stays silent about refusals when there were none", () => {
    expect(periodReadout(periodProfile(MEASURED, 15)!, 0, 10)).not.toContain("could not be simulated");
  });
});

describe("an unmeasured period", () => {
  it("says it was not measured and why", () => {
    const thin = gridOf([
      cell(7, 0.9, 200),
      cell(14, 0.9, 190),
      cell(30, 0.9, 180),
      cell(60, 0.9, 170),
      cell(120, null, 5),
    ]);
    const readout = periodReadout(periodProfile(thin, 15)!, 4, 10);

    expect(readout).toContain("not measured");
    expect(readout).toContain("120-day periods need 10 starting points");
    expect(readout).toContain("this snapshot supports 5");
  });

  it("distinguishes a thin snapshot from a series the engine refused", () => {
    const refused = gridOf([
      cell(7, 0.9, 200),
      cell(14, 0.9, 190),
      cell(30, 0.9, 180),
      cell(60, 0.9, 170),
      cell(120, null, 5, 40),
    ]);
    const readout = periodReadout(periodProfile(refused, 15)!, 4, 10);

    expect(readout).toContain("40 of 45");
  });

  it("never prints a zero for a period that was not measured", () => {
    // The number the screen cannot afford to invent: a measured zero means "every
    // start lost money", which is a finding, not a gap.
    const thin = gridOf([
      cell(7, 0.9, 200),
      cell(14, 0.9, 190),
      cell(30, 0.9, 180),
      cell(60, 0.9, 170),
      cell(120, null, 5),
    ]);
    const readout = periodReadout(periodProfile(thin, 15)!, 4, 10);

    expect(readout).not.toContain("0% of");
  });
});

describe("a stale selection", () => {
  it("falls back to the instruction rather than throwing", () => {
    // A grid that shrank under a selection must not take the screen down.
    expect(periodReadout(periodProfile(MEASURED, 15)!, 99, 10)).toBe(PROFILE_IDLE);
  });
});
