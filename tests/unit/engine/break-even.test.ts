import { describe, it, expect } from "vitest";

import { cumulativeFeeByDay, findBreakEvenDay } from "../../../core/engine/break-even.js";

/**
 * Break-even is the answer to "when does this position pay for itself", and it is
 * an **index**, not a day count from one. The UI turns it into "ambang biaya 34
 * hari"; if this returned 34 and the UI added one, the number on screen would be
 * wrong by a day and nobody would notice.
 *
 * `null` is the third possibility and it is not zero: a position that never covers
 * its threshold has no break-even day, and rendering `0` would claim it broke even
 * before it started.
 */

describe("cumulativeFeeByDay", () => {
  it("returns a running total, one entry per day", () => {
    expect(cumulativeFeeByDay([1, 2, 3])).toEqual([1, 3, 6]);
  });

  it("starts at the first day's value, not at zero", () => {
    // An off-by-one here would shift every break-even day by one.
    expect(cumulativeFeeByDay([5, 1])).toEqual([5, 6]);
  });

  it("returns an empty array for an empty series", () => {
    expect(cumulativeFeeByDay([])).toEqual([]);
  });

  it("handles zero-fee days without changing the total", () => {
    expect(cumulativeFeeByDay([2, 0, 0, 3])).toEqual([2, 2, 2, 5]);
  });

  it("is non-decreasing when every day is non-negative", () => {
    const daily = [0.5, 0, 1.25, 3, 0];
    const cumulative = cumulativeFeeByDay(daily);

    for (let index = 1; index < cumulative.length; index += 1) {
      expect(cumulative[index]!).toBeGreaterThanOrEqual(cumulative[index - 1]!);
    }
  });

  it("does not mutate its input", () => {
    const daily = [1, 2, 3];
    cumulativeFeeByDay(daily);

    expect(daily).toEqual([1, 2, 3]);
  });
});

describe("findBreakEvenDay", () => {
  it("returns the index of the first day that reaches the target", () => {
    // Cumulative [1, 3, 6], target 3 -> index 1, the second day.
    expect(findBreakEvenDay([1, 3, 6], 3)).toBe(1);
  });

  it("returns 0 when the very first day covers the target", () => {
    expect(findBreakEvenDay([10, 20], 5)).toBe(0);
  });

  it("returns null when the target is never reached", () => {
    expect(findBreakEvenDay([1, 2, 3], 100)).toBeNull();
  });

  it("returns null for an empty series, not 0", () => {
    // There is no day to point at. `0` would be a claim about a window that
    // does not exist.
    expect(findBreakEvenDay([], 0)).toBeNull();
    expect(findBreakEvenDay([], 10)).toBeNull();
  });

  it("treats reaching the target exactly as break-even", () => {
    // `>=`, not `>`. A position that earns exactly its costs has paid for itself.
    expect(findBreakEvenDay([2, 4], 4)).toBe(1);
  });

  it("is unaffected by values after the crossing", () => {
    expect(findBreakEvenDay([1, 5, 5, 5], 5)).toBe(1);
  });

  it("returns a target of zero as day 0 for a non-empty series", () => {
    // No IL and no costs is break-even immediately. The first day is the first
    // day it is true.
    expect(findBreakEvenDay([0, 0], 0)).toBe(0);
  });

  it("never returns an index outside the series", () => {
    const cumulative = [1, 2, 3];

    for (const target of [0, 1, 2, 3, 4, 100]) {
      const day = findBreakEvenDay(cumulative, target);
      if (day !== null) {
        expect(day).toBeGreaterThanOrEqual(0);
        expect(day).toBeLessThan(cumulative.length);
      }
    }
  });

  it("returns an index, not a day count, on a front-loaded series", () => {
    // 13 busy days then quiet ones, a shape the real Raydium window has because
    // the price was inside the range early. This pins the off-by-one: the answer
    // is 13 (the 14th day), not 12 and not 14.
    //
    // Synthetic on purpose — it tests the function's arithmetic, not the market.
    // The real measured break-even day is asserted in
    // `simulate-behaviour.test.ts` against the committed snapshot.
    const daily = [...Array<number>(13).fill(12.5), ...Array<number>(77).fill(5)];
    const cumulative = cumulativeFeeByDay(daily);

    expect(cumulative[12]).toBeCloseTo(162.5, 10);
    expect(cumulative[13]).toBeCloseTo(167.5, 10);
    expect(findBreakEvenDay(cumulative, 165.4702)).toBe(13);
  });
});
