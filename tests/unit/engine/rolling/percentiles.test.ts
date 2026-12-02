import { describe, it, expect } from "vitest";

import { summarizeOutcomes } from "../../../../core/engine/rolling/percentiles.js";
import type { EntryOutcome } from "../../../../core/engine/rolling/outcomes.js";

/**
 * Percentiles are the numbers a reader compares against APR, so the arithmetic
 * has to be the standard definition and not something close to it.
 *
 * Method: `h = (n - 1) * p`, then linear interpolation between `sorted[floor(h)]`
 * and `sorted[ceil(h)]`. This is NumPy's default `percentile(..., method="linear")`,
 * R's `quantile(type = 7)`, and Excel's `PERCENTILE.INC`. The hand-computed case
 * below is the check; the external definitions are the citation.
 *
 * The outcomes here are synthetic on purpose: this file tests the arithmetic, not
 * the market. The real distribution is asserted against the committed snapshot in
 * `outcomes.test.ts`.
 */

function outcome(netUsd: number, entryTs = 0): EntryOutcome {
  return { entryTs, netUsd, netPct: netUsd / 1000, exitCount: 0, timeInRange: 1 };
}

function outcomesOf(nets: readonly number[]): readonly EntryOutcome[] {
  return nets.map((net, index) => outcome(net, index));
}

describe("the hand-computed reference case", () => {
  // 100 values, 1..100. n = 100, so h = 99 * p.
  //   median: h = 49.5  -> between sorted[49]=50 and sorted[50]=51 -> 50.5
  //   p5:     h = 4.95  -> between sorted[4]=5   and sorted[5]=6   -> 5.95
  //   p95:    h = 94.05 -> between sorted[94]=95 and sorted[95]=96 -> 95.05
  const values = Array.from({ length: 100 }, (_, index) => index + 1);
  const distribution = summarizeOutcomes(outcomesOf(values), 0);

  it("reports median 50.5", () => {
    expect(distribution.median).toBeCloseTo(50.5, 12);
  });

  it("reports p5 5.95", () => {
    expect(distribution.p5).toBeCloseTo(5.95, 12);
  });

  it("reports p95 95.05", () => {
    expect(distribution.p95).toBeCloseTo(95.05, 12);
  });

  it("reports worst 1 and best 100", () => {
    expect(distribution.worst).toBe(1);
    expect(distribution.best).toBe(100);
  });

  it("reports a win rate of 1, because every value is positive", () => {
    expect(distribution.winRate).toBe(1);
  });

  it("counts all 100 samples", () => {
    expect(distribution.count).toBe(100);
  });
});

describe("the interpolation method matches the cited definitions", () => {
  // NumPy: np.percentile([1, 2, 3, 4], 50) == 2.5
  // R:     quantile(c(1, 2, 3, 4), .5, type = 7) == 2.5
  // Excel: PERCENTILE.INC({1,2,3,4}, .5) == 2.5
  // h = 3 * .5 = 1.5 -> between sorted[1]=2 and sorted[2]=3 -> 2.5.
  it("agrees on the median of an even-length array", () => {
    expect(summarizeOutcomes(outcomesOf([1, 2, 3, 4]), 0).median).toBeCloseTo(2.5, 12);
  });

  it("agrees on p95 for the four-value case", () => {
    // h = 3 * 0.95 = 2.85 -> between sorted[2]=3 and sorted[3]=4 -> 3.85
    expect(summarizeOutcomes(outcomesOf([1, 2, 3, 4]), 0).p95).toBeCloseTo(3.85, 12);
  });
});

describe("a single sample", () => {
  it("returns that value for every percentile", () => {
    const distribution = summarizeOutcomes(outcomesOf([7]), 0);

    expect(distribution.median).toBe(7);
    expect(distribution.p5).toBe(7);
    expect(distribution.p95).toBe(7);
    expect(distribution.worst).toBe(7);
    expect(distribution.best).toBe(7);
  });

  it("is a win when positive", () => {
    expect(summarizeOutcomes(outcomesOf([7]), 0).winRate).toBe(1);
  });

  it("is not a win when zero, because zero is not a win", () => {
    expect(summarizeOutcomes(outcomesOf([0]), 0).winRate).toBe(0);
  });
});

describe("win rate", () => {
  it("is 0.75 for three positive and one zero", () => {
    // Zero is excluded deliberately: breaking even is not winning.
    expect(summarizeOutcomes(outcomesOf([10, 20, 30, 0]), 0).winRate).toBe(0.75);
  });

  it("is 0 when every value is zero or negative", () => {
    expect(summarizeOutcomes(outcomesOf([0, -1, -2]), 0).winRate).toBe(0);
  });

  it("is 1 when every value is positive", () => {
    expect(summarizeOutcomes(outcomesOf([1, 2, 3]), 0).winRate).toBe(1);
  });
});

describe("empty input", () => {
  const empty = summarizeOutcomes([], 4);

  it("reports count 0", () => {
    expect(empty.count).toBe(0);
  });

  it("returns null for every statistic, never 0", () => {
    // A zero here would render as a real measurement. Null forces the UI to show
    // an em dash.
    expect(empty.winRate).toBeNull();
    expect(empty.median).toBeNull();
    expect(empty.p5).toBeNull();
    expect(empty.p95).toBeNull();
    expect(empty.worst).toBeNull();
    expect(empty.best).toBeNull();
  });

  it("passes the failure count through", () => {
    expect(empty.failures).toBe(4);
  });
});

describe("failures", () => {
  it("passes through untouched", () => {
    expect(summarizeOutcomes(outcomesOf([1, 2]), 13).failures).toBe(13);
  });

  it("is not added to count", () => {
    // Count is the number of samples the statistics describe. Folding failures in
    // would make the median describe a population that was never measured.
    expect(summarizeOutcomes(outcomesOf([1, 2, 3]), 13).count).toBe(3);
  });
});

describe("ordering and purity", () => {
  it("sorts internally, so unsorted input gives the same answer", () => {
    const sorted = summarizeOutcomes(outcomesOf([1, 2, 3, 4, 5]), 0);
    const shuffled = summarizeOutcomes(outcomesOf([5, 1, 4, 2, 3]), 0);

    expect(shuffled).toEqual(sorted);
  });

  it("does not mutate the caller's outcome order", () => {
    const outcomes = outcomesOf([5, 1, 4, 2, 3]);
    summarizeOutcomes(outcomes, 0);

    expect(outcomes.map((entry) => entry.netUsd)).toEqual([5, 1, 4, 2, 3]);
  });

  it("keeps p5 <= median <= p95", () => {
    const distribution = summarizeOutcomes(outcomesOf([-50, 0, 10, 30, 90, 400]), 0);

    expect(distribution.p5!).toBeLessThanOrEqual(distribution.median!);
    expect(distribution.median!).toBeLessThanOrEqual(distribution.p95!);
  });

  it("orders worst <= p5 and p95 <= best", () => {
    const distribution = summarizeOutcomes(outcomesOf([-50, 0, 10, 30, 90, 400]), 0);

    expect(distribution.worst!).toBeLessThanOrEqual(distribution.p5!);
    expect(distribution.p95!).toBeLessThanOrEqual(distribution.best!);
  });
});

describe("negative outcomes", () => {
  it("keeps the worst case visible instead of clipping at zero", () => {
    // The worst case is the most useful number on the page; clipping it would make
    // a losing range look safe.
    const distribution = summarizeOutcomes(outcomesOf([-137.54, -10, 5, 100]), 0);

    expect(distribution.worst).toBe(-137.54);
    expect(distribution.p5!).toBeLessThan(0);
  });
});
