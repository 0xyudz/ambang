import { describe, it, expect } from "vitest";

import {
  isMonotoneProfile,
  periodProfile,
} from "../../../core/format/period-profile.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../core/types/stability.js";

/**
 * The period profile is the screen's whole claim, so these tests are about the
 * three ways it can lie:
 *
 *   1. Naming the wrong period as the worst one, which attaches a real share to a
 *      length the reader did not live through.
 *   2. Treating an unmeasured period as a zero, which invents a collapse.
 *   3. Reporting a spread that does not match the two points it was computed from.
 *
 * The figures used here are the real ones from the committed Orca SOL/USDC snapshot
 * at ±15%, which dips at 60 days — the shape the heatmap could not show.
 */

const DAYS = [7, 14, 30, 60, 120];

function cell(windowDays: number, survival: number | null, windows = 100): StabilityCell {
  return { widthPct: 15, windowDays, survival, windows, failures: 0 };
}

function row(widthPct: number, shares: readonly (number | null)[]): StabilityRow {
  const cells = shares.map((share, index) => cell(DAYS[index]!, share));
  const measurable = shares.filter((share): share is number => share !== null);

  return {
    widthPct,
    cells,
    worstSurvival: measurable.length === 0 ? null : Math.min(...measurable),
    bestSurvival: measurable.length === 0 ? null : Math.max(...measurable),
  };
}

function gridOf(rows: readonly StabilityRow[]): StabilityGrid {
  return {
    widthsPct: rows.map((entry) => entry.widthPct),
    windowDays: DAYS,
    rows,
    robustWidthPct: null,
    survivalTarget: 0.8,
  };
}

// The real Orca ±15% profile: 94, 88, 83, 82, 96.
const ORCA = gridOf([row(15, [0.94, 0.88, 0.83, 0.82, 0.96])]);

describe("periodProfile", () => {
  it("returns one point per configured period, in order", () => {
    const profile = periodProfile(ORCA, 15);

    expect(profile).not.toBeNull();
    expect(profile!.points.map((point) => point.windowDays)).toEqual([7, 14, 30, 60, 120]);
  });

  it("names the period that was actually worst", () => {
    // 60 days at 82%. Naming 30 days would attach the right share to the wrong
    // length, which is a real number under a false label.
    const profile = periodProfile(ORCA, 15)!;

    expect(profile.worst?.windowDays).toBe(60);
    expect(profile.worst?.survival).toBeCloseTo(0.82, 10);
  });

  it("names the period that was actually best", () => {
    const profile = periodProfile(ORCA, 15)!;

    expect(profile.best?.windowDays).toBe(120);
    expect(profile.best?.survival).toBeCloseTo(0.96, 10);
  });

  it("reports the spread as the distance between the two ends, in points", () => {
    // 96 − 82 = 14 points. This is the number the screen leads with.
    expect(periodProfile(ORCA, 15)!.spreadPct).toBe(14);
  });

  it("counts how many periods could be measured", () => {
    expect(periodProfile(ORCA, 15)!.measured).toBe(5);
  });

  it("returns null for a width the grid never simulated", () => {
    // A link can name any width. Falling back to a neighbour's numbers would show
    // a real share under a width the reader did not ask about.
    expect(periodProfile(ORCA, 42)).toBeNull();
  });
});

describe("a profile with a gap", () => {
  const gappy = gridOf([row(15, [0.94, null, 0.83, null, 0.96])]);
  const profile = periodProfile(gappy, 15)!;

  it("keeps the unmeasured periods as null rather than as zero", () => {
    expect(profile.points[1]?.survival).toBeNull();
    expect(profile.points[3]?.survival).toBeNull();
  });

  it("counts only the measured periods", () => {
    expect(profile.measured).toBe(3);
  });

  it("does not let a gap become the worst period", () => {
    // A gap is not a fall. If null were coerced to zero, 14 days would be named the
    // worst period at 0%, which is the most alarming sentence the screen can print
    // and the least true.
    expect(profile.worst?.windowDays).toBe(30);
    expect(profile.worst?.survival).toBeCloseTo(0.83, 10);
  });

  it("still reports a spread across the measured ends", () => {
    expect(profile.spreadPct).toBe(13);
  });
});

describe("a profile with nothing measured", () => {
  const empty = periodProfile(gridOf([row(15, [null, null, null, null, null])]), 15)!;

  it("has no worst and no best period", () => {
    expect(empty.worst).toBeNull();
    expect(empty.best).toBeNull();
  });

  it("reports a zero spread, because there is no distance to report", () => {
    expect(empty.spreadPct).toBe(0);
  });

  it("counts nothing as measured", () => {
    expect(empty.measured).toBe(0);
  });
});

describe("isMonotoneProfile", () => {
  it("is false for a profile that dips and recovers", () => {
    // The real Orca shape. Calling this monotone would let the screen say the period
    // did not matter, when it moved the answer by 14 points.
    expect(isMonotoneProfile(periodProfile(ORCA, 15)!)).toBe(false);
  });

  it("is true for a profile that only rises", () => {
    const rising = gridOf([row(10, [0.82, 0.87, 0.89, 0.89, 0.98])]);
    expect(isMonotoneProfile(periodProfile(rising, 10)!)).toBe(true);
  });

  it("is true for a flat profile", () => {
    const flat = gridOf([row(10, [0.9, 0.9, 0.9, 0.9, 0.9])]);
    expect(isMonotoneProfile(periodProfile(flat, 10)!)).toBe(true);
  });

  it("skips unmeasured periods rather than treating them as a fall", () => {
    const gappy = gridOf([row(10, [0.8, null, 0.85, null, 0.9])]);
    expect(isMonotoneProfile(periodProfile(gappy, 10)!)).toBe(true);
  });

  it("is true when only one period was measured, since nothing contradicts it", () => {
    const single = gridOf([row(10, [0.8, null, null, null, null])]);
    expect(isMonotoneProfile(periodProfile(single, 10)!)).toBe(true);
  });
});
