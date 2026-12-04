import { describe, it, expect } from "vitest";

import { enumerateWindowStarts } from "../../../../core/engine/stability/window-starts.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The enumeration decides which periods the grid claims to have measured, so the
 * boundary cases are the point of this file.
 *
 * A window includes its own entry candle: `simulate` slices `[0, lookbackDays)`
 * and takes the entry price from the first candle it keeps, so a `windowDays`
 * window is exactly `windowDays` candles starting at the entry. That is why the
 * count is `length - windowDays + 1` and not `length - windowDays`.
 */

/** A series of `count` candles, one day apart, with a recognisable close. */
function seriesOf(count: number): readonly Candle[] {
  return Array.from({ length: count }, (_, index) => [1000 + index * 86_400, 1, 1, 1, index + 1, 0]);
}

describe("how many windows a series supports", () => {
  it("counts the entry candle inside the window", () => {
    // 10 candles, 10-day window: exactly one window, starting at index 0.
    expect(enumerateWindowStarts(seriesOf(10), 10)).toHaveLength(1);
  });

  it("supports every start when the window is one candle", () => {
    expect(enumerateWindowStarts(seriesOf(10), 1)).toHaveLength(10);
  });

  it("returns nothing when the window is longer than the series", () => {
    expect(enumerateWindowStarts(seriesOf(5), 6)).toEqual([]);
  });

  it("walks every start with no gaps", () => {
    // A stride would skip indices; this asserts there is none.
    const starts = enumerateWindowStarts(seriesOf(10), 4);
    expect(starts.map((start) => start.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("carries the timestamp of the candle it starts at", () => {
    const candles = seriesOf(10);
    const starts = enumerateWindowStarts(candles, 3);

    for (const start of starts) {
      expect(start.ts).toBe(candles[start.index]![0]);
    }
  });
});

describe("what it refuses", () => {
  it("rejects a zero-length window", () => {
    expect(() => enumerateWindowStarts(seriesOf(10), 0)).toThrow(RangeError);
  });

  it("rejects a fractional window", () => {
    expect(() => enumerateWindowStarts(seriesOf(10), 2.5)).toThrow(RangeError);
  });

  it("rejects a negative window", () => {
    expect(() => enumerateWindowStarts(seriesOf(10), -3)).toThrow(RangeError);
  });
});
