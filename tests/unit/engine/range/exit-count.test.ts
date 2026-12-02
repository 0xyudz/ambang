import { describe, it, expect } from "vitest";

import { countExits } from "../../../../core/engine/range/exit-count.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The count is of **rebalance decisions**, not of days outside.
 *
 * That distinction is the whole point: a position that leaves once and stays out
 * for a month needs one decision. Counting days would multiply one exit's cost by
 * the length of the stay and make every wide range look ruinous.
 *
 * In/out is decided by the **close**, so a candle can have a high well outside
 * the range and still not count as an exit if it closed inside.
 */

const BOUNDS = { lower: 90, upper: 110 };

/** A candle that closes at `close`, with a high/low that stay inside unless asked. */
function closingAt(close: number, high = close, low = close, ts = 1_700_000_000): Candle {
  return [ts, close, high, low, close, 1_000];
}

describe("inside for 5 candles then outside for 5 counts one exit", () => {
  it("counts 1, not 5", () => {
    const series = [
      ...Array.from({ length: 5 }, (_, index) => closingAt(100, 105, 95, 1_700_000_000 + index)),
      ...Array.from({ length: 5 }, (_, index) => closingAt(120, 125, 115, 1_700_000_100 + index)),
    ];

    expect(countExits(series, BOUNDS)).toBe(1);
  });

  it("counts 1 however long the stay outside lasts", () => {
    const series = [
      closingAt(100),
      ...Array.from({ length: 200 }, (_, index) => closingAt(500, 500, 500, 1_700_000_000 + index)),
    ];

    expect(countExits(series, BOUNDS)).toBe(1);
  });
});

describe("inside, outside, inside, outside counts two", () => {
  it("counts 2", () => {
    const series = [closingAt(100), closingAt(120), closingAt(100), closingAt(80)];
    expect(countExits(series, BOUNDS)).toBe(2);
  });

  it("counts every re-entry as a new exit", () => {
    const series = [100, 120, 100, 120, 100, 120, 100].map((close) => closingAt(close));
    expect(countExits(series, BOUNDS)).toBe(3);
  });
});

describe("always inside counts zero", () => {
  it("returns 0", () => {
    const series = [95, 100, 105, 90, 110].map((close) => closingAt(close));
    expect(countExits(series, BOUNDS)).toBe(0);
  });

  it("returns 0 for a single candle inside", () => {
    expect(countExits([closingAt(100)], BOUNDS)).toBe(0);
  });
});

describe("the close decides, not the wick", () => {
  it("does not count an exit when the high went outside but the close did not", () => {
    // The price left during the day and came back. The position is in range at
    // the close, which is when someone would act.
    const series = [closingAt(100), closingAt(100, 200, 95), closingAt(100)];
    expect(countExits(series, BOUNDS)).toBe(0);
  });

  it("counts an exit when the close is outside even if the low stayed inside", () => {
    const series = [closingAt(100), closingAt(115, 115, 100)];
    expect(countExits(series, BOUNDS)).toBe(1);
  });
});

describe("the boundary counts as inside", () => {
  it("treats a close exactly on the lower bound as inside", () => {
    const series = [closingAt(100), closingAt(90), closingAt(100)];
    expect(countExits(series, BOUNDS)).toBe(0);
  });

  it("treats a close exactly on the upper bound as inside", () => {
    const series = [closingAt(100), closingAt(110), closingAt(100)];
    expect(countExits(series, BOUNDS)).toBe(0);
  });

  it("does not count crossing from one bound to the other", () => {
    const series = [closingAt(90), closingAt(110), closingAt(90)];
    expect(countExits(series, BOUNDS)).toBe(0);
  });
});

describe("a series that starts outside throws", () => {
  it("names the first close and the bounds", () => {
    const series = [closingAt(120), closingAt(100)];
    expect(() => countExits(series, BOUNDS)).toThrow(/120/);
    expect(() => countExits(series, BOUNDS)).toThrow(/\[90, 110\]/);
  });

  it("throws rather than reporting 0 for an empty-but-invalid start", () => {
    // A caller that built the bounds from the wrong price should hear about it,
    // not receive a reassuring zero.
    expect(() => countExits([closingAt(1)], BOUNDS)).toThrow(/opened inside its range/);
  });
});

describe("empty and single-candle series", () => {
  it("returns 0 for an empty series", () => {
    expect(countExits([], BOUNDS)).toBe(0);
  });
});

describe("invalid bounds throw", () => {
  it("rejects a lower bound above the upper", () => {
    expect(() => countExits([closingAt(100)], { lower: 110, upper: 90 })).toThrow(RangeError);
  });
});
