import { describe, it, expect } from "vitest";

import { histogramBins, binsDomain } from "../../../core/format/histogram-bins.js";

/**
 * Bin edges are round numbers, and the maximum is counted.
 *
 * The two failure modes this guards against are the ones a histogram makes silently:
 * edges like `-0.14639` that no reader can place against an axis, and a `<` comparison
 * that drops the largest sample — which understates exactly the tail this product
 * exists to report.
 */

describe("histogramBins", () => {
  it("counts every value exactly once", () => {
    const values = [-0.1, -0.05, 0, 0.02, 0.07, 0.12, 0.35];
    const bins = histogramBins(values, 10);

    expect(bins.reduce((total, bin) => total + bin.count, 0)).toBe(values.length);
  });

  it("counts the maximum rather than dropping it", () => {
    // The last bin includes its upper edge. Without that the tail's worst case
    // vanishes, which is the one number a reader needs.
    const bins = histogramBins([1, 2, 3, 4, 5], 2);
    const last = bins[bins.length - 1]!;

    expect(last.to).toBeGreaterThanOrEqual(5);
    expect(bins.reduce((total, bin) => total + bin.count, 0)).toBe(5);
  });

  it("uses round edges", () => {
    const bins = histogramBins([-0.1463936896043953, 0.3790477841172538], 20);

    for (const bin of bins) {
      expect(String(bin.from)).not.toMatch(/\d{10,}/);
      expect(String(bin.to)).not.toMatch(/\d{10,}/);
    }
  });

  it("covers the whole data range", () => {
    const bins = histogramBins([-0.15, 0.4], 20);

    expect(bins[0]!.from).toBeLessThanOrEqual(-0.15);
    expect(bins[bins.length - 1]!.to).toBeGreaterThanOrEqual(0.4);
  });

  it("makes one bar when every value is identical", () => {
    // Twenty bins would draw one bar surrounded by nineteen empty ones and read as a
    // distribution with a spike, which is a different claim.
    expect(histogramBins([0.05, 0.05, 0.05], 20)).toEqual([{ from: 0.05, to: 0.05, count: 3 }]);
  });

  it("returns no bins for no values", () => {
    expect(histogramBins([], 20)).toEqual([]);
  });

  it("puts a negative-only distribution below zero", () => {
    const bins = histogramBins([-0.2, -0.1, -0.05], 4);

    for (const bin of bins) expect(bin.to).toBeLessThanOrEqual(0);
  });

  it("refuses a non-positive or fractional bin count", () => {
    expect(() => histogramBins([1], 0)).toThrow(RangeError);
    expect(() => histogramBins([1], -5)).toThrow(RangeError);
    expect(() => histogramBins([1], 2.5)).toThrow(RangeError);
  });

  it("refuses a non-finite value", () => {
    expect(() => histogramBins([1, Number.NaN], 4)).toThrow(RangeError);
  });
});

describe("binsDomain", () => {
  it("spans the outer edges, not the samples", () => {
    const bins = histogramBins([-0.1463, 0.379], 20);
    const domain = binsDomain(bins);

    expect(domain.min).toBe(bins[0]!.from);
    expect(domain.max).toBe(bins[bins.length - 1]!.to);
  });

  it("is wider than the samples, which is what makes the edges round", () => {
    const domain = binsDomain(histogramBins([-0.1463, 0.379], 20));

    expect(domain.min).toBeLessThan(-0.1463);
    expect(domain.max).toBeGreaterThan(0.379);
  });

  it("falls back to a unit span for no bins", () => {
    expect(binsDomain([])).toEqual({ min: 0, max: 1 });
  });
});
