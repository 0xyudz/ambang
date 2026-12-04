import { describe, it, expect } from "vitest";

import { isProfileKey, stepSlot } from "../../../../app/src/pages/stability/profile-keys.js";

/**
 * The keyboard map, as a pure function.
 *
 * The chart has **one** axis, so the interesting claim is not how the arrow keys
 * move — it is that the vertical pair does nothing. A chart that swallowed ArrowDown
 * would leave a reader believing it had responded when the page had not scrolled.
 */

describe("isProfileKey", () => {
  it("accepts the two horizontal keys", () => {
    expect(isProfileKey("ArrowLeft")).toBe(true);
    expect(isProfileKey("ArrowRight")).toBe(true);
  });

  it("rejects the vertical pair, because this chart has one axis", () => {
    expect(isProfileKey("ArrowUp")).toBe(false);
    expect(isProfileKey("ArrowDown")).toBe(false);
  });

  it("rejects every other key", () => {
    expect(isProfileKey("Enter")).toBe(false);
    expect(isProfileKey("a")).toBe(false);
  });
});

describe("stepSlot", () => {
  it("selects the first slot when nothing is selected", () => {
    expect(stepSlot(null, "ArrowRight", 5)).toBe(0);
    expect(stepSlot(null, "ArrowLeft", 5)).toBe(0);
  });

  it("steps one slot in each direction", () => {
    expect(stepSlot(1, "ArrowRight", 5)).toBe(2);
    expect(stepSlot(1, "ArrowLeft", 5)).toBe(0);
  });

  it("wraps forward from the last slot to the first", () => {
    // Clamping would leave a reader holding ArrowRight at a dead end with no signal.
    expect(stepSlot(4, "ArrowRight", 5)).toBe(0);
  });

  it("wraps backward from the first slot to the last", () => {
    expect(stepSlot(0, "ArrowLeft", 5)).toBe(4);
  });

  it("brings a stale selection back into range rather than producing NaN", () => {
    // A grid that shrank under a selection must not emit `NaN` into a coordinate.
    expect(stepSlot(9, "ArrowRight", 5)).toBe(0);
    expect(stepSlot(-1, "ArrowLeft", 5)).toBe(0);
  });

  it("rejects an empty profile rather than dividing by zero", () => {
    expect(() => stepSlot(null, "ArrowRight", 0)).toThrow(RangeError);
  });
});
