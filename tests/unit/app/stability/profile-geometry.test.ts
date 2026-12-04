import { describe, it, expect } from "vitest";

import {
  pointX,
  segments,
  slotAtPosition,
  slotWidth,
  survivalY,
  targetY,
} from "../../../../app/src/pages/stability/profile-geometry.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";
import type { PeriodPoint } from "../../../../core/format/period-profile.js";

/**
 * The profile's geometry, as arithmetic.
 *
 * Two claims are worth pinning, and both are the kind that a screenshot cannot
 * settle:
 *
 *   1. **The vertical axis is fixed at 0–100%.** A chart fitted to the data makes a
 *      96%→98% profile look as dramatic as a 12%→88% one, and the reader's first
 *      impression then depends on the scale rather than on the measurement.
 *   2. **A gap splits the line.** Drawing through an unmeasured period invents a
 *      collapse to zero and back, which is the most alarming shape the chart can
 *      produce and the least true.
 */

const PLOT_WIDTH = PLOT.right - PLOT.left;
const PLOT_HEIGHT = PLOT.bottom - PLOT.top;

function point(windowDays: number, survival: number | null): PeriodPoint {
  return { windowDays, survival, windows: 100, failures: 0 };
}

describe("survivalY", () => {
  it("puts 0% on the plot's floor and 100% on its ceiling", () => {
    expect(survivalY(0)).toBe(PLOT.bottom);
    expect(survivalY(1)).toBe(PLOT.top);
  });

  it("puts 50% halfway up", () => {
    expect(survivalY(0.5)).toBeCloseTo(PLOT.bottom - PLOT_HEIGHT / 2, 10);
  });

  it("does not fit the axis to the data, so two pools are comparable", () => {
    // 96% and 98% sit near the ceiling rather than filling the chart. A data-fitted
    // axis would stretch that two-point range across the whole plot, so a profile
    // that barely moved would look as dramatic as one that fell 80 points. Both
    // points therefore stay inside the top tenth of a fixed 0–100% scale, and the
    // gap between them stays tiny.
    const topTenth = PLOT.top + PLOT_HEIGHT * 0.1;

    expect(survivalY(0.96)).toBeLessThan(topTenth);
    expect(survivalY(0.98)).toBeLessThan(topTenth);
    expect(survivalY(0.96) - survivalY(0.98)).toBeCloseTo(PLOT_HEIGHT * 0.02, 10);
  });

  it("clamps a value outside the range rather than painting outside the frame", () => {
    // Not a model: a share is a ratio of two counts and cannot leave [0, 1]. The
    // clamp is a guard so a bug cannot produce a mark outside the plot.
    expect(survivalY(-0.5)).toBe(PLOT.bottom);
    expect(survivalY(1.5)).toBe(PLOT.top);
  });
});

describe("targetY", () => {
  it("is the same scale as the points, so the rule lines up with the data", () => {
    expect(targetY(0.8)).toBe(survivalY(0.8));
  });
});

describe("the horizontal slots", () => {
  it("gives every period an equal share of the plot", () => {
    expect(slotWidth(5) * 5).toBeCloseTo(PLOT_WIDTH, 10);
  });

  it("centres the first point in the first slot and the last in the last", () => {
    expect(pointX(0, 5)).toBeCloseTo(PLOT.left + PLOT_WIDTH / 10, 10);
    expect(pointX(4, 5)).toBeCloseTo(PLOT.right - PLOT_WIDTH / 10, 10);
  });

  it("does not space the points by period length", () => {
    // 7→14 is a 7-day gap and 60→120 is a 60-day gap. On a linear time axis the
    // first two points would nearly touch. Equal slots are the point.
    const gapSmall = pointX(1, 5) - pointX(0, 5);
    const gapLarge = pointX(4, 5) - pointX(3, 5);

    expect(gapSmall).toBeCloseTo(gapLarge, 10);
  });

  it("rejects a zero-slot chart rather than dividing by zero", () => {
    expect(() => slotWidth(0)).toThrow(RangeError);
  });
});

describe("slotAtPosition", () => {
  it("maps a pointer inside the plot to the slot under it", () => {
    expect(slotAtPosition(PLOT.left + 1, PLOT.top + 1, 5)).toBe(0);
    expect(slotAtPosition(PLOT.right - 1, PLOT.bottom - 1, 5)).toBe(4);
  });

  it("returns null outside the plot, so a hover beside the chart clears the readout", () => {
    expect(slotAtPosition(PLOT.left - 5, PLOT.top, 5)).toBeNull();
    expect(slotAtPosition(PLOT.left, PLOT.bottom + 5, 5)).toBeNull();
  });

  it("clamps to the last slot at the right edge rather than overflowing", () => {
    expect(slotAtPosition(PLOT.right, PLOT.top, 5)).toBe(4);
  });
});

describe("segments", () => {
  it("returns one run for a fully measured profile", () => {
    const points = [point(7, 0.9), point(14, 0.8), point(30, 0.85)];
    expect(segments(points)).toEqual([[0, 1, 2]]);
  });

  it("splits around an unmeasured period, so the line does not pass through it", () => {
    const points = [point(7, 0.9), point(14, null), point(30, 0.85)];
    expect(segments(points)).toEqual([[0], [2]]);
  });

  it("returns no runs when nothing was measured", () => {
    const points = [point(7, null), point(14, null)];
    expect(segments(points)).toEqual([]);
  });

  it("handles a leading and a trailing gap", () => {
    const points = [point(7, null), point(14, 0.8), point(30, 0.9), point(60, null)];
    expect(segments(points)).toEqual([[1, 2]]);
  });

  it("never emits an empty run for consecutive gaps", () => {
    const points = [point(7, 0.9), point(14, null), point(30, null), point(60, 0.7)];
    expect(segments(points)).toEqual([[0], [3]]);
  });
});
