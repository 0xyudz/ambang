import { describe, expect, it } from "vitest";

import { rebalanceTax } from "../../../../core/engine/resolution/rebalance-tax.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * The ratio that decides whether a position pays for its own maintenance.
 *
 * ## The measured cases
 *
 * On the 2026-12-04 snapshots at ±1%: Orca SOL/USDC reaches **66%** once the
 * hourly series reveals a second exit, Raydium **103%**, and PancakeSwap
 * USDT/USDC **114%** once nine hourly exits are counted. The last two are above
 * 100%, which means the range earns less than it costs to keep in range.
 *
 * ## Why `null` is a separate band and not zero
 *
 * A pool that earned no fee has no ratio. Reporting `0%` would call it the
 * cheapest position to maintain, when the truth is that there was no fee to
 * maintain it from — the worst case wearing the best case's number.
 */

function summaryOf(feeMid: number, rebalanceCost: number): Summary {
  return {
    sizeUsd: 1_000,
    fee: { low: 1, mid: feeMid, high: 2, tvlAssumed: { low: 1, mid: 1, high: 1 } },
    ilUsd: 0,
    ilPct: 0,
    entryCost: 0,
    exitCost: 0,
    rebalanceCount: 1,
    rebalanceCost,
    netUsd: 0,
    netPct: 0,
    netVsHodlUsd: 0,
    timeInRange: 1,
    breakEvenDay: null,
    exitCount: 1,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
  };
}

describe("rebalanceTax", () => {
  it("divides the rebalance cost by the mid of the fee band", () => {
    const tax = rebalanceTax(summaryOf(100, 25));

    expect(tax.ratio).toBeCloseTo(0.25, 10);
    expect(tax.feeMid).toBe(100);
    expect(tax.rebalanceCost).toBe(25);
  });

  it("calls a ratio below half 'covered'", () => {
    expect(rebalanceTax(summaryOf(100, 10)).band).toBe("covered");
  });

  it("calls a ratio at exactly half 'strained', not 'covered'", () => {
    // The threshold is inclusive: at 50% half of everything earned is going back
    // out, which is not a position the copy should describe as comfortable.
    expect(rebalanceTax(summaryOf(100, 50)).band).toBe("strained");
  });

  it("calls a ratio at exactly 100% 'negative'", () => {
    expect(rebalanceTax(summaryOf(100, 100)).band).toBe("negative");
  });

  it("reports the measured Orca case as strained", () => {
    // Measured: ±1%, 2 exits, $5.19 rebalance cost against $7.86 fee.
    expect(rebalanceTax(summaryOf(7.86, 5.19)).band).toBe("strained");
  });

  it("reports the measured PancakeSwap case as negative", () => {
    // Measured: ±1%, 9 exits, $26.95 rebalance cost against $23.58 fee.
    const tax = rebalanceTax(summaryOf(23.58, 26.95));

    expect(tax.band).toBe("negative");
    expect(tax.ratio).toBeGreaterThan(1);
  });

  it("returns a null ratio when the fee is zero", () => {
    const tax = rebalanceTax(summaryOf(0, 5));

    expect(tax.ratio).toBeNull();
    expect(tax.band).toBe("undefined");
  });

  it("returns a null ratio for a negative fee rather than a negative one", () => {
    // A negative fee is not a measurement, and a ratio from it would invert the
    // band and report the position as profitable to maintain.
    const tax = rebalanceTax(summaryOf(-10, 5));

    expect(tax.ratio).toBeNull();
    expect(tax.band).toBe("undefined");
  });

  it("reports zero cost as covered, because zero really is zero", () => {
    const tax = rebalanceTax(summaryOf(100, 0));

    expect(tax.ratio).toBe(0);
    expect(tax.band).toBe("covered");
  });
});
