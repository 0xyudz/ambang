import { describe, it, expect } from "vitest";

import { enumerateEntryDates } from "../../../../core/engine/rolling/entry-dates.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The entry-date list decides which windows the distribution is built from, so an
 * off-by-one here shifts every sample by a day.
 *
 * The rule is `index + horizonDays <= candles.length`: the window **includes** the
 * entry candle. The prose says "candles after it", which would need one more, but
 * `computeOutcomes` slices exactly `horizonDays` candles from the entry and hands
 * that to `simulate`. A 31-candle window with `lookbackDays: 30` would drop the
 * entry and open the position on day 1.
 */

const DAY = 86_400;
const START = 1_700_000_000;

/** A candle whose timestamp is its index, so a window is readable in a failure. */
function candle(index: number, timestamp = START + index * DAY): Candle {
  return [timestamp, 100, 101, 99, 100, 1_000];
}

function series(length: number): readonly Candle[] {
  return Array.from({ length }, (_, index) => candle(index));
}

describe("enumerateEntryDates", () => {
  it("returns every date with a full horizon ahead of it", () => {
    // 40 candles, 30-day horizon: indices 0..10 qualify, so 11 dates.
    expect(enumerateEntryDates(series(40), 30, 1)).toHaveLength(11);
  });

  it("starts at the first candle", () => {
    expect(enumerateEntryDates(series(40), 30, 1)[0]).toBe(candle(0)[0]);
  });

  it("ends at the last date that still has a full window", () => {
    // Index 10 is the last one where 10 + 30 <= 40.
    const dates = enumerateEntryDates(series(40), 30, 1);

    expect(dates.at(-1)).toBe(candle(10)[0]);
  });

  it("returns exactly one date when the horizon equals the series length", () => {
    expect(enumerateEntryDates(series(30), 30, 1)).toEqual([candle(0)[0]]);
  });

  it("returns dates in ascending order", () => {
    const dates = enumerateEntryDates(series(40), 30, 1);

    for (let index = 1; index < dates.length; index += 1) {
      expect(dates[index]!).toBeGreaterThan(dates[index - 1]!);
    }
  });

  it("does not include the same timestamp twice", () => {
    // A paginated fetch can repeat a boundary candle. Two entries with the same
    // timestamp are the same window, and counting it twice would inflate the
    // sample without adding information.
    const candles = [candle(0), candle(1, candle(0)[0]), candle(2), candle(3)];
    const dates = enumerateEntryDates(candles, 2, 1);

    expect(new Set(dates).size).toBe(dates.length);
  });

  it("does not mutate the candle series", () => {
    const candles = series(40);
    const before = candles.length;

    enumerateEntryDates(candles, 30, 1);

    expect(candles).toHaveLength(before);
  });
});

describe("too few samples throws", () => {
  it("names both numbers when the snapshot is too short", () => {
    // 40 candles at a 30-day horizon support 11 entries; 12 is too many.
    expect(() => enumerateEntryDates(series(40), 30, 12)).toThrow(
      "Need at least 12 entry dates with a 30-day horizon; the snapshot supports 11.",
    );
  });

  it("throws RangeError, not a generic Error", () => {
    expect(() => enumerateEntryDates(series(40), 30, 12)).toThrow(RangeError);
  });

  it("throws when the horizon is longer than the snapshot", () => {
    expect(() => enumerateEntryDates(series(10), 30, 1)).toThrow(/snapshot supports 0/);
  });

  it("returns an empty list when the caller allows zero dates", () => {
    // The guard is a minimum, not a requirement to have data. A caller that asks
    // for zero gets zero, rather than an exception it did not ask for.
    expect(enumerateEntryDates(series(10), 30, 0)).toEqual([]);
  });

  it("accepts exactly the minimum", () => {
    expect(() => enumerateEntryDates(series(40), 30, 11)).not.toThrow();
  });

  it("rejects the minimum minus one", () => {
    expect(() => enumerateEntryDates(series(40), 30, 12)).toThrow();
  });
});

describe("guards", () => {
  it("rejects a zero horizon rather than returning every candle", () => {
    expect(() => enumerateEntryDates(series(10), 0, 0)).toThrow(/horizonDays/);
  });

  it("rejects a negative horizon", () => {
    expect(() => enumerateEntryDates(series(10), -5, 0)).toThrow(/horizonDays/);
  });

  it("rejects a fractional horizon", () => {
    expect(() => enumerateEntryDates(series(10), 7.5, 0)).toThrow(/horizonDays/);
  });

  it("rejects a negative minimum", () => {
    expect(() => enumerateEntryDates(series(10), 2, -1)).toThrow(/minEntryDates/);
  });
});
