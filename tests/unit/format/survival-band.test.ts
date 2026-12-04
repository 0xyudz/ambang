import { describe, it, expect } from "vitest";

import {
  BAND_COUNT,
  bandCounts,
  bandEdges,
  bandLabel,
  survivalBand,
} from "../../../core/format/survival-band.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../core/types/stability.js";

/**
 * The band decides a colour, and the colour is the picture's whole argument. The
 * boundary cases are the ones that matter: a cell exactly at the target must be in
 * the top band, because the headline verdict says that width cleared the target and
 * the picture must not disagree with it.
 */

describe("the band edges", () => {
  it("puts the top edge at the target", () => {
    const edges = bandEdges(0.8);

    expect(edges).toHaveLength(BAND_COUNT);
    expect(edges.at(-1)).toBeCloseTo(0.8, 12);
  });

  it("starts at zero", () => {
    expect(bandEdges(0.8)[0]).toBe(0);
  });

  it("spaces the bands evenly below the target", () => {
    expect(bandEdges(0.8)).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
  });

  it("follows a configured target rather than a hardcoded one", () => {
    expect(bandEdges(1)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it("rejects a target of zero", () => {
    expect(() => bandEdges(0)).toThrow(RangeError);
  });

  it("rejects a target above one", () => {
    expect(() => bandEdges(1.2)).toThrow(RangeError);
  });
});

describe("which band a share falls in", () => {
  it("is null when nothing was measured", () => {
    expect(survivalBand(null, 0.8)).toBeNull();
  });

  it("puts a share of zero in the bottom band", () => {
    expect(survivalBand(0, 0.8)).toBe(0);
  });

  it("puts a share exactly at the target in the top band", () => {
    // The verdict calls a width at the target robust, so the colour must agree.
    expect(survivalBand(0.8, 0.8)).toBe(4);
  });

  it("puts a share just below the target in the band below", () => {
    expect(survivalBand(0.7999, 0.8)).toBe(3);
  });

  it("puts a share of one in the top band", () => {
    expect(survivalBand(1, 0.8)).toBe(4);
  });

  it("is inclusive at each lower edge", () => {
    expect(survivalBand(0.6, 0.8)).toBe(3);
    expect(survivalBand(0.4, 0.8)).toBe(2);
    expect(survivalBand(0.2, 0.8)).toBe(1);
  });
});

describe("the band label", () => {
  it("prints the range each band covers", () => {
    expect(bandLabel(0, 0.8)).toBe("0–20%");
    expect(bandLabel(4, 0.8)).toBe("80–100%");
  });
});

function cellOf(survival: number | null): StabilityCell {
  return { widthPct: 1, windowDays: 7, survival, windows: 10, failures: 0 };
}

function rowOf(shares: readonly (number | null)[]): StabilityRow {
  return {
    widthPct: 1,
    cells: shares.map((share) => cellOf(share)),
    worstSurvival: null,
    bestSurvival: null,
  };
}

function gridOf(rows: readonly StabilityRow[]): StabilityGrid {
  return { widthsPct: [1], windowDays: [7], rows, robustWidthPct: null, survivalTarget: 0.8 };
}

describe("counting the bands", () => {
  it("counts each measured cell once", () => {
    const counts = bandCounts(gridOf([rowOf([0.1, 0.5, 0.9])]));

    expect(counts[0]).toBe(1);
    expect(counts[2]).toBe(1);
    expect(counts[4]).toBe(1);
  });

  it("does not count an unmeasured cell in any band", () => {
    const counts = bandCounts(gridOf([rowOf([null, null])]));

    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(0);
  });
});
