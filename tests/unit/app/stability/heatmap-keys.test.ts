import { describe, it, expect } from "vitest";

import { isArrowKey, moveSelection } from "../../../../app/src/pages/stability/heatmap-keys.js";

/**
 * Moving around the grid with the keyboard.
 *
 * The chart is focusable, so "what does ArrowDown do at the bottom row" is a claim
 * about behaviour that can be tested without rendering React. The wrapping rule is
 * the one worth pinning: a reader scanning the widest columns should return to the
 * first rather than stop dead with no signal.
 */

const COLUMNS = 11;
const ROWS = 5;

describe("which keys are ours", () => {
  it("claims the four arrows", () => {
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      expect(isArrowKey(key)).toBe(true);
    }
  });

  it("leaves every other key to the browser", () => {
    // Swallowing Tab or PageDown would trap a keyboard user inside the chart.
    for (const key of ["Tab", "PageDown", "Escape", "Enter", "a"]) {
      expect(isArrowKey(key)).toBe(false);
    }
  });
});

describe("moving the selection", () => {
  it("selects the first cell when nothing was selected yet", () => {
    expect(moveSelection(null, "ArrowRight", COLUMNS, ROWS)).toEqual({ column: 0, row: 0 });
    expect(moveSelection(null, "ArrowUp", COLUMNS, ROWS)).toEqual({ column: 0, row: 0 });
  });

  it("moves one cell at a time", () => {
    const start = { column: 4, row: 2 };

    expect(moveSelection(start, "ArrowRight", COLUMNS, ROWS)).toEqual({ column: 5, row: 2 });
    expect(moveSelection(start, "ArrowLeft", COLUMNS, ROWS)).toEqual({ column: 3, row: 2 });
    expect(moveSelection(start, "ArrowDown", COLUMNS, ROWS)).toEqual({ column: 4, row: 3 });
    expect(moveSelection(start, "ArrowUp", COLUMNS, ROWS)).toEqual({ column: 4, row: 1 });
  });

  it("wraps at the right edge back to the first column", () => {
    expect(moveSelection({ column: 10, row: 2 }, "ArrowRight", COLUMNS, ROWS)).toEqual({
      column: 0,
      row: 2,
    });
  });

  it("wraps at the left edge back to the last column", () => {
    expect(moveSelection({ column: 0, row: 2 }, "ArrowLeft", COLUMNS, ROWS)).toEqual({
      column: 10,
      row: 2,
    });
  });

  it("wraps at the bottom row back to the top", () => {
    expect(moveSelection({ column: 3, row: 4 }, "ArrowDown", COLUMNS, ROWS)).toEqual({
      column: 3,
      row: 0,
    });
  });

  it("wraps at the top row back to the bottom", () => {
    expect(moveSelection({ column: 3, row: 0 }, "ArrowUp", COLUMNS, ROWS)).toEqual({
      column: 3,
      row: 4,
    });
  });

  it("brings a stale selection back into a grid that shrank", () => {
    // A selection from a wider grid would index a cell that no longer exists, and
    // the readout would then read `undefined` and print nothing.
    expect(moveSelection({ column: 30, row: 0 }, "ArrowRight", COLUMNS, ROWS)).toEqual({
      column: 0,
      row: 0,
    });
  });

  it("rejects an empty grid rather than returning an index into nothing", () => {
    expect(() => moveSelection(null, "ArrowRight", 0, ROWS)).toThrow(RangeError);
    expect(() => moveSelection(null, "ArrowDown", COLUMNS, 0)).toThrow(RangeError);
  });
});
