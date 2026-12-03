import { describe, it, expect } from "vitest";

import { nearestIndex, stepIndex } from "../../../core/format/chart-guide.js";

/**
 * The guide lands on a measured sample, never between two.
 *
 * A guide that tracked a pixel would need a pointer, and a pointer needs a mouse. The
 * brief is explicit that a chart which only works with a mouse is half-finished, so
 * the keyboard moves the guide sample by sample and the nearest-sample search is what
 * both input methods share. These tests pin the selection, the clamping at both ends,
 * and the tie rule.
 */

describe("nearestIndex", () => {
  it("finds the closest sample", () => {
    const xs = [72, 100, 200, 500];

    expect(nearestIndex(xs, 100)).toBe(1);
    expect(nearestIndex(xs, 120)).toBe(1);
    expect(nearestIndex(xs, 180)).toBe(2);
  });

  it("breaks a tie toward the lower index", () => {
    // The normal case when the pointer lands exactly between two bars. The decision
    // has to be made somewhere; making it here means the pointer and the keyboard
    // cannot disagree about which sample is selected.
    expect(nearestIndex([0, 10], 5)).toBe(0);
  });

  it("clamps past both ends to the first and last sample", () => {
    expect(nearestIndex([0, 10, 20], -500)).toBe(0);
    expect(nearestIndex([0, 10, 20], 500)).toBe(2);
  });

  it("returns null for no samples, which is not the same as index zero", () => {
    expect(nearestIndex([], 10)).toBeNull();
  });

  it("handles a single sample", () => {
    expect(nearestIndex([42], 0)).toBe(0);
    expect(nearestIndex([42], 1e9)).toBe(0);
  });

  it("refuses a non-finite position rather than returning null", () => {
    // `null` already means "nothing to point at"; a NaN means a broken scale, which
    // is a bug worth seeing rather than a state worth rendering.
    expect(() => nearestIndex([0, 1], Number.NaN)).toThrow(RangeError);
  });
});

describe("stepIndex", () => {
  it("moves by one sample", () => {
    expect(stepIndex(3, 1, 10)).toBe(4);
    expect(stepIndex(3, -1, 10)).toBe(2);
  });

  it("clamps at both ends instead of wrapping", () => {
    // Wrapping would look like the key had stopped working, and a reader holding it
    // down could never tell they had reached the end.
    expect(stepIndex(9, 1, 10)).toBe(9);
    expect(stepIndex(0, -1, 10)).toBe(0);
  });

  it("starts at the first sample when moving forward from nothing", () => {
    expect(stepIndex(null, 1, 10)).toBe(0);
  });

  it("starts at the last sample when moving backward from nothing", () => {
    // What a reader pressing Right then Left expects.
    expect(stepIndex(null, -1, 10)).toBe(9);
  });

  it("jumps to the ends for a delta larger than the list", () => {
    expect(stepIndex(5, 10, 10)).toBe(9);
    expect(stepIndex(5, -10, 10)).toBe(0);
  });

  it("returns zero for an empty list rather than a negative index", () => {
    expect(stepIndex(null, 1, 0)).toBe(0);
    expect(stepIndex(0, -1, 0)).toBe(0);
  });

  it("refuses a fractional delta", () => {
    expect(() => stepIndex(0, 0.5, 10)).toThrow(RangeError);
  });
});
