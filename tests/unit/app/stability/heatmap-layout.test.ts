import { describe, it, expect } from "vitest";

import {
  CELL_GAP,
  cellAtPosition,
  cellBox,
  columnCentre,
  columnWidth,
  rowCentre,
  rowHeight,
} from "../../../../app/src/pages/stability/heatmap-layout.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";

/**
 * The heatmap's geometry, which is the picture's whole argument.
 *
 * A cell drawn in the wrong place is not a cosmetic bug here: the grid's claim is
 * "this width against this period", and a cell one column to the left is a claim
 * about a different width with the same number in it. So the tests pin the two
 * things that could silently shift a cell — the categorical mapping and the tiling.
 */

describe("the cell grid tiles the plot", () => {
  it("gives every column the same width, whatever the widths on the axis", () => {
    // The axis is categorical: ±1% and ±2% get the same box as ±50% and ±99%.
    // A linear scale would give ±50% half the chart, which is a different claim.
    expect(columnWidth(11)).toBeCloseTo((PLOT.right - PLOT.left) / 11, 10);
    expect(rowHeight(5)).toBeCloseTo((PLOT.bottom - PLOT.top) / 5, 10);
  });

  it("places column zero at the left edge of the plot", () => {
    const first = cellBox(0, 0, 11, 5);

    expect(first.x).toBe(PLOT.left + CELL_GAP);
  });

  it("places row zero at the top, because widths ascend down the page", () => {
    // `windowDays` ascends down the page, so the shortest period is the top row.
    const top = cellBox(0, 0, 11, 5);
    const below = cellBox(0, 1, 11, 5);

    expect(top.y).toBe(PLOT.top + CELL_GAP);
    expect(below.y).toBeGreaterThan(top.y);
  });

  it("insets each cell by the gap on every side", () => {
    const box = cellBox(0, 0, 11, 5);

    expect(box.width).toBeCloseTo(columnWidth(11) - CELL_GAP * 2, 10);
    expect(box.height).toBeCloseTo(rowHeight(5) - CELL_GAP * 2, 10);
  });

  it("keeps the last cell inside the plot", () => {
    const last = cellBox(10, 4, 11, 5);

    expect(last.x + last.width).toBeLessThanOrEqual(PLOT.right);
    expect(last.y + last.height).toBeLessThanOrEqual(PLOT.bottom);
  });

  it("centres a header over its column and a label on its row", () => {
    expect(columnCentre(0, 11)).toBeCloseTo(PLOT.left + columnWidth(11) / 2, 10);
    expect(rowCentre(0, 5)).toBeCloseTo(PLOT.top + rowHeight(5) / 2, 10);
  });
});

describe("reading a pointer position", () => {
  it("names the cell under the pointer", () => {
    const box = cellBox(3, 2, 11, 5);
    const hit = cellAtPosition(box.x + box.width / 2, box.y + box.height / 2, 11, 5);

    expect(hit).toEqual({ column: 3, row: 2 });
  });

  it("returns null outside the plot, so hovering the margin selects nothing", () => {
    expect(cellAtPosition(PLOT.left - 1, PLOT.top + 10, 11, 5)).toBeNull();
    expect(cellAtPosition(PLOT.left + 10, PLOT.bottom + 1, 11, 5)).toBeNull();
  });

  it("never returns an index past the last cell, even on the boundary", () => {
    // The right edge divides to exactly `columns`, which would be one past the end.
    const hit = cellAtPosition(PLOT.right, PLOT.bottom, 11, 5);

    expect(hit).toEqual({ column: 10, row: 4 });
  });

  it("round-trips every cell in the grid", () => {
    // The check that catches an off-by-one anywhere in the layout.
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 11; column += 1) {
        const box = cellBox(column, row, 11, 5);
        const hit = cellAtPosition(box.x + box.width / 2, box.y + box.height / 2, 11, 5);

        expect(hit).toEqual({ column, row });
      }
    }
  });
});

describe("what it refuses", () => {
  it("rejects a zero column count rather than dividing by zero", () => {
    expect(() => columnWidth(0)).toThrow(RangeError);
    expect(() => rowHeight(0)).toThrow(RangeError);
  });

  it("rejects a fractional count", () => {
    expect(() => columnWidth(2.5)).toThrow(RangeError);
  });
});
