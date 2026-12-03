import { describe, it, expect } from "vitest";

import {
  indexAfterKey,
  indexAtPointer,
  keyDelta,
} from "../../../../app/src/components/charts/chart-interaction.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";

/**
 * The keyboard map, and the pointer lookup that shares it.
 *
 * The brief's rule is that a chart which only works with a mouse is half-finished.
 * These tests pin the vocabulary — which keys move the guide, how far, and what
 * happens at the ends — because the difference between "moves one sample" and "moves
 * one pixel" is the difference between reading a measured value and reading an
 * interpolation.
 */

describe("keyDelta", () => {
  it("moves one sample for the arrow keys", () => {
    expect(keyDelta("ArrowRight", 100)).toBe(1);
    expect(keyDelta("ArrowLeft", 100)).toBe(-1);
  });

  it("jumps to the ends for Home and End", () => {
    // A delta larger than any list, which `stepIndex` then clamps.
    expect(keyDelta("Home", 100)).toBe(-100);
    expect(keyDelta("End", 100)).toBe(100);
  });

  it("returns null for a key that is not ours, so page scrolling still works", () => {
    // Swallowing `PageDown` or `Tab` would trap a keyboard user inside the chart.
    expect(keyDelta("PageDown", 100)).toBeNull();
    expect(keyDelta("Tab", 100)).toBeNull();
    expect(keyDelta("a", 100)).toBeNull();
  });
});

describe("indexAfterKey", () => {
  it("moves forward from a selection", () => {
    expect(indexAfterKey("ArrowRight", 5, 20)).toBe(6);
  });

  it("selects the first sample when nothing was selected yet", () => {
    expect(indexAfterKey("ArrowRight", null, 20)).toBe(0);
  });

  it("selects the last sample when moving backward from nothing", () => {
    expect(indexAfterKey("ArrowLeft", null, 20)).toBe(19);
  });

  it("clamps at the last sample instead of wrapping", () => {
    expect(indexAfterKey("ArrowRight", 19, 20)).toBe(19);
    expect(indexAfterKey("End", 0, 20)).toBe(19);
  });

  it("clamps at the first sample instead of wrapping", () => {
    expect(indexAfterKey("ArrowLeft", 0, 20)).toBe(0);
    expect(indexAfterKey("Home", 19, 20)).toBe(0);
  });

  it("returns null for a key it does not handle", () => {
    expect(indexAfterKey("Escape", 5, 20)).toBeNull();
  });

  it("returns zero for an empty series rather than a negative index", () => {
    expect(indexAfterKey("ArrowRight", null, 0)).toBe(0);
  });
});

describe("indexAtPointer", () => {
  const xs = [PLOT.left, PLOT.left + 100, PLOT.left + 200];

  it("selects the sample nearest the pointer", () => {
    expect(indexAtPointer(PLOT.left + 95, { left: 0, width: 760 }, xs)).toBe(1);
  });

  it("clamps a pointer outside the plot to an end sample", () => {
    expect(indexAtPointer(-500, { left: 0, width: 760 }, xs)).toBe(0);
    expect(indexAtPointer(5000, { left: 0, width: 760 }, xs)).toBe(2);
  });

  it("returns null when the series has no samples", () => {
    expect(indexAtPointer(300, { left: 0, width: 760 }, [])).toBeNull();
  });
});
