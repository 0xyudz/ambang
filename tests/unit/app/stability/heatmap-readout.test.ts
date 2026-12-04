import { describe, it, expect } from "vitest";

import { HEATMAP_IDLE, cellReadout } from "../../../../app/src/pages/stability/heatmap-readout.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../../core/types/stability.js";

/**
 * The readout is where an unmeasured cell explains itself.
 *
 * Two rules are pinned here. A measured cell must state the sample it was computed
 * over, because a share over 27 windows and a share over 507 are not equally strong
 * evidence and the grid draws them the same size. An unmeasured cell must say *why*,
 * because "—" without a reason is indistinguishable from a bug.
 */

function cellOf(
  widthPct: number,
  windowDays: number,
  survival: number | null,
  sample: { readonly windows?: number; readonly failures?: number } = {},
): StabilityCell {
  return {
    widthPct,
    windowDays,
    survival,
    windows: sample.windows ?? 100,
    failures: sample.failures ?? 0,
  };
}

function gridOf(cells: readonly StabilityCell[], rows = 1): StabilityGrid {
  const rowsOut: StabilityRow[] = [];
  for (let index = 0; index < rows; index += 1) {
    rowsOut.push({
      widthPct: cells[0]?.widthPct ?? 1,
      cells: [...cells],
      worstSurvival: null,
      bestSurvival: null,
    });
  }

  return {
    widthsPct: [cells[0]?.widthPct ?? 1],
    windowDays: cells.map((cell) => cell.windowDays),
    rows: rowsOut,
    robustWidthPct: null,
    survivalTarget: 0.8,
  };
}

describe("before a cell is chosen", () => {
  it("instructs rather than showing a number", () => {
    expect(cellReadout(gridOf([cellOf(10, 30, 0.9)]), null, 10)).toBe(HEATMAP_IDLE);
  });

  it("says how to drive the grid, including the keyboard", () => {
    expect(HEATMAP_IDLE).toMatch(/arrow keys/i);
  });
});

describe("a measured cell", () => {
  const grid = gridOf([cellOf(10, 30, 0.677249)]);

  it("names the width and the period, which the position alone only implies", () => {
    const line = cellReadout(grid, { column: 0, row: 0 }, 10);

    expect(line).toContain("±10%");
    expect(line).toContain("30 days");
  });

  it("states the share and the sample it was computed over", () => {
    const line = cellReadout(grid, { column: 0, row: 0 }, 10);

    expect(line).toContain("68%");
    expect(line).toContain("100 starting points");
  });

  it("says the share is after costs, so it cannot be read as gross", () => {
    expect(cellReadout(grid, { column: 0, row: 0 }, 10)).toContain("after costs");
  });

  it("singularises a sample of one", () => {
    const single = gridOf([cellOf(10, 7, 1, { windows: 1 })]);

    expect(cellReadout(single, { column: 0, row: 0 }, 1)).toContain("1 starting point");
  });
});

describe("a cell with refused windows", () => {
  it("names how many were dropped, so the share is not silently inflated", () => {
    const grid = gridOf([cellOf(10, 30, 0.9, { windows: 100, failures: 4 })]);
    const line = cellReadout(grid, { column: 0, row: 0 }, 10);

    expect(line).toContain("4");
    expect(line).toContain("not counted");
  });

  it("says nothing about failures when there were none", () => {
    const grid = gridOf([cellOf(10, 30, 0.9)]);

    expect(cellReadout(grid, { column: 0, row: 0 }, 10)).not.toContain("not counted");
  });
});

describe("an unmeasured cell", () => {
  it("says the snapshot is too short, and names both numbers", () => {
    const grid = gridOf([cellOf(10, 120, null, { windows: 27 })]);
    const line = cellReadout(grid, { column: 0, row: 0 }, 10);

    expect(line).toContain("not measured");
    expect(line).toContain("120 days");
    expect(line).toContain("27");
    expect(line).toContain("10");
  });

  it("distinguishes a short snapshot from a broken model", () => {
    // Enough starting points existed, but the engine refused too many of them —
    // "this pool's history broke the model" is a different finding from "this pool
    // is too young", and the reader cannot act on the wrong one.
    const grid = gridOf([cellOf(10, 30, null, { windows: 3, failures: 40 })]);
    const line = cellReadout(grid, { column: 0, row: 0 }, 10);

    expect(line).toContain("could not be simulated");
    expect(line).toContain("43");
  });

  it("never prints a share for a cell that has none", () => {
    const grid = gridOf([cellOf(10, 120, null, { windows: 0 })]);

    expect(cellReadout(grid, { column: 0, row: 0 }, 10)).not.toMatch(/\d+% of/);
  });
});

describe("a selection outside the grid", () => {
  it("falls back to the instruction rather than printing nothing", () => {
    const grid = gridOf([cellOf(10, 30, 0.9)]);

    expect(cellReadout(grid, { column: 5, row: 0 }, 10)).toBe(HEATMAP_IDLE);
    expect(cellReadout(grid, { column: 0, row: 5 }, 10)).toBe(HEATMAP_IDLE);
  });
});

describe("the axes are not transposed", () => {
  /**
   * Columns are widths, rows are periods. Reading `rows[selection.row]` instead of
   * `rows[selection.column]` would still return a real cell with a real number in
   * it — just the wrong one — so the labels are what this test pins. The grid below
   * is deliberately not square, so a transposed read lands on a different cell.
   */
  const widths = [1, 5, 20];
  const days = [7, 60];
  const shares = [
    [0.2, 0.4],
    [0.6, 0.7],
    [0.85, 0.9],
  ];
  const grid: StabilityGrid = {
    widthsPct: widths,
    windowDays: days,
    rows: widths.map((widthPct, index) => ({
      widthPct,
      cells: days.map((windowDays, dayIndex) =>
        cellOf(widthPct, windowDays, shares[index]![dayIndex]!),
      ),
      worstSurvival: null,
      bestSurvival: null,
    })),
    robustWidthPct: null,
    survivalTarget: 0.8,
  };

  it("reads the width from the column and the period from the row", () => {
    const line = cellReadout(grid, { column: 2, row: 0 }, 10);

    expect(line).toContain("±20%");
    expect(line).toContain("7 days");
    expect(line).toContain("85%");
  });

  it("reads the other period of the same width from the second row", () => {
    const line = cellReadout(grid, { column: 2, row: 1 }, 10);

    expect(line).toContain("±20%");
    expect(line).toContain("60 days");
    expect(line).toContain("90%");
  });
});
