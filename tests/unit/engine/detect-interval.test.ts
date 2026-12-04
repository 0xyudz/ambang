import { describe, expect, it } from "vitest";

import { detectInterval } from "../../../core/engine/detect-interval.js";
import type { Candle } from "../../../core/types/candle.js";

/**
 * The interval is measured, not declared, so the tests are about what the
 * measurement must survive rather than about a string being passed through.
 *
 * The three cases that matter are the ones real data contains: a clean series, a
 * series with holes (the committed PancakeSwap snapshot has 1x, 2x and 3x day
 * gaps), and a series too short to have a gap at all.
 */

const HOUR = 3_600;
const DAY = 86_400;
const START = 1_700_000_000;

/** A series with the given gap, so a hole is expressed rather than described. */
function series(gapSeconds: number, length = 10): readonly Candle[] {
  return Array.from({ length }, (_, index) => [
    START + index * gapSeconds,
    100,
    101,
    99,
    100,
    1_000,
  ] as const);
}

describe("detectInterval", () => {
  it("reports a daily series as day", () => {
    expect(detectInterval(series(DAY))).toBe("day");
  });

  it("reports an hourly series as hour", () => {
    expect(detectInterval(series(HOUR))).toBe("hour");
  });

  it("returns null for a single candle, which has no gap to measure", () => {
    // Guessing "day" here would make this module the thing it exists to replace.
    expect(detectInterval(series(DAY, 1))).toBeNull();
  });

  it("returns null for an empty series", () => {
    expect(detectInterval([])).toBeNull();
  });

  it("survives holes in a daily series", () => {
    // The committed PancakeSwap snapshot really has 1x, 2x and 3x day gaps. A
    // first-gap rule would call this hourly on a bad day; the median will not.
    const candles: readonly Candle[] = [
      [START, 100, 101, 99, 100, 1_000],
      [START + DAY, 100, 101, 99, 100, 1_000],
      [START + 3 * DAY, 100, 101, 99, 100, 1_000],
      [START + 6 * DAY, 100, 101, 99, 100, 1_000],
      [START + 7 * DAY, 100, 101, 99, 100, 1_000],
    ];
    expect(detectInterval(candles)).toBe("day");
  });

  it("survives holes in an hourly series", () => {
    const candles: readonly Candle[] = [
      [START, 100, 101, 99, 100, 1_000],
      [START + HOUR, 100, 101, 99, 100, 1_000],
      [START + 4 * HOUR, 100, 101, 99, 100, 1_000],
      [START + 5 * HOUR, 100, 101, 99, 100, 1_000],
      [START + 8 * HOUR, 100, 101, 99, 100, 1_000],
    ];
    expect(detectInterval(candles)).toBe("hour");
  });

  it("ignores a non-positive gap rather than letting it drag the median down", () => {
    // A repeated timestamp would otherwise average the median toward zero and
    // report `hour` for a daily series.
    const candles: readonly Candle[] = [
      [START, 100, 101, 99, 100, 1_000],
      [START, 100, 101, 99, 100, 1_000],
      [START + DAY, 100, 101, 99, 100, 1_000],
      [START + 2 * DAY, 100, 101, 99, 100, 1_000],
    ];
    expect(detectInterval(candles)).toBe("day");
  });

  it("does not mutate the array it was given", () => {
    const candles = series(DAY);
    const before = candles.map((candle) => candle[0]);
    detectInterval(candles);
    expect(candles.map((candle) => candle[0])).toEqual(before);
  });
});
