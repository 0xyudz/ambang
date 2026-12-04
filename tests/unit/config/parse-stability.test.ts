import { describe, it, expect } from "vitest";

import { loadConfig } from "../../../config/load-config.js";
import { parseStability } from "../../../config/parse-stability.js";

/**
 * The stability grid's config parser.
 *
 * The list rules are the point of this file. Both axes are validated as strictly
 * ascending and unique because the heatmap draws its columns in array order and
 * interpolates its colour scale across them: a duplicate width would draw one column
 * twice, and a descending one would make the chart read right-to-left while its
 * labels still read left-to-right. Both are config problems that look like rendering
 * problems, so each corruption below is one a real edit could plausibly produce.
 */

const SHIPPED = () => JSON.parse(JSON.stringify(loadConfig().stability)) as Record<string, unknown>;

describe("the shipped section", () => {
  it("reads the grid's two axes and its target", () => {
    const parsed = parseStability(SHIPPED());

    expect(parsed.widthsPct).toEqual([1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 99]);
    expect(parsed.windowDays).toEqual([7, 14, 30, 60, 120]);
    expect(parsed.survivalTarget).toBe(0.8);
    expect(parsed.minWindowsPerCell).toBe(10);
  });

  it("has no sampling budget, because the grid is exhaustive", () => {
    // An earlier version sampled starting points, and the published width moved with
    // the budget. The absence of the key is the contract now.
    expect(SHIPPED()).not.toHaveProperty("maxWindowsPerCell");
  });
});

describe("the width axis", () => {
  it("rejects a descending list, which would draw the axis backwards", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [10, 5, 1] })).toThrow(
      /strictly ascending/,
    );
  });

  it("rejects a duplicate, which would draw one column twice", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [1, 5, 5, 10] })).toThrow(
      /strictly ascending/,
    );
  });

  it("rejects an empty list", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [] })).toThrow(/non-empty array/);
  });

  it("rejects a zero width, which cannot be simulated", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [0, 5] })).toThrow(/must be positive/);
  });

  it("rejects a negative width", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [-5, 5] })).toThrow(/must be positive/);
  });

  it("rejects a string where a number belongs, naming the index", () => {
    expect(() => parseStability({ ...SHIPPED(), widthsPct: [1, "5"] })).toThrow(/widthsPct\[1\]/);
  });
});

describe("the period axis", () => {
  it("rejects a descending list", () => {
    expect(() => parseStability({ ...SHIPPED(), windowDays: [30, 7] })).toThrow(
      /strictly ascending/,
    );
  });

  it("rejects an empty list", () => {
    expect(() => parseStability({ ...SHIPPED(), windowDays: [] })).toThrow(/non-empty array/);
  });
});

describe("the target and the floor", () => {
  it("rejects a survival target above one", () => {
    expect(() => parseStability({ ...SHIPPED(), survivalTarget: 1.5 })).toThrow(/survivalTarget/);
  });

  it("rejects a survival target of zero", () => {
    expect(() => parseStability({ ...SHIPPED(), survivalTarget: 0 })).toThrow(/survivalTarget/);
  });

  it("accepts a target of exactly one, which demands every window survive", () => {
    expect(parseStability({ ...SHIPPED(), survivalTarget: 1 }).survivalTarget).toBe(1);
  });

  it("rejects a non-integer minimum window count", () => {
    expect(() => parseStability({ ...SHIPPED(), minWindowsPerCell: 2.5 })).toThrow(
      /minWindowsPerCell/,
    );
  });

  it("rejects a zero minimum window count, which would publish a share over no sample", () => {
    expect(() => parseStability({ ...SHIPPED(), minWindowsPerCell: 0 })).toThrow(
      /minWindowsPerCell/,
    );
  });
});

describe("the section's keys", () => {
  it("rejects an unknown key, so a typo cannot silently do nothing", () => {
    expect(() => parseStability({ ...SHIPPED(), maxWindowsPerCell: 120 })).toThrow(/unknown key/i);
  });

  it("rejects a missing key, naming it", () => {
    const raw = SHIPPED();
    delete raw.survivalTarget;

    expect(() => parseStability(raw)).toThrow(/survivalTarget/);
  });
});
