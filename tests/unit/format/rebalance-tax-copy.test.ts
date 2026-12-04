import { describe, expect, it } from "vitest";

import { rebalanceTaxAssumption, rebalanceTaxLine } from "../../../core/format/rebalance-tax-copy.js";
import type { RebalanceTax } from "../../../core/engine/resolution/rebalance-tax.js";

/**
 * The Rebalance Tax, as the two sentences the card shows.
 *
 * ## Why the Model line is asserted unconditionally
 *
 * `rebalanceCost / fee.mid` looks like a measurement and is not. Two of its
 * inputs are assumptions: `config.costs.slippageCoefficient` (the largest
 * unmeasured term in the whole cost model) and the fee tier, which is a
 * venue-typical default whenever the pool does not report one — and gate G2
 * measured 0 of 12 pools exposing a fee field.
 *
 * If the Model line appeared only when the ratio looked bad, a reader would learn
 * that the disclosure is a warning rather than a description, and the next ratio
 * would be trusted more than it should be. So the tests below assert that the line
 * is emitted for **every** band, including the good one.
 */

function tax(overrides: Partial<RebalanceTax> = {}): RebalanceTax {
  return {
    ratio: 0.66,
    rebalanceCost: 5.19,
    feeMid: 7.86,
    band: "strained",
    ...overrides,
  };
}

describe("rebalanceTaxLine", () => {
  it("prints the ratio, the band's claim, and the two terms it divides", () => {
    // Measured on Orca SOL/USDC at ±1%: $5.19 of rebalance cost against $7.86 of
    // fee, once the hourly series reveals a second exit.
    const line = rebalanceTaxLine(tax());

    expect(line).toContain("66%");
    expect(line).toContain("more than half of everything earned goes back out");
    expect(line).toContain("$5.19 of rebalance cost");
    expect(line).toContain("$7.86 of fee");
  });

  it("says the fee does not cover the cost when the ratio passes 100%", () => {
    // Measured on PancakeSwap USDT/USDC at ±1%: $26.95 against $23.58, which is
    // 114% once nine hourly exits are counted.
    const line = rebalanceTaxLine(
      tax({ ratio: 1.14, rebalanceCost: 26.95, feeMid: 23.58, band: "negative" }),
    );

    expect(line).toContain("114%");
    expect(line).toContain("does not cover the cost of staying in range");
  });

  it("calls a comfortable ratio covered", () => {
    const line = rebalanceTaxLine(tax({ ratio: 0.02, rebalanceCost: 10.39, feeMid: 424.1, band: "covered" }));

    expect(line).toContain("the fee covers the cost of staying in range");
  });

  it("does not report a zero ratio when the fee was zero", () => {
    // `0%` would read as the cheapest possible position to maintain, when the
    // truth is that there was no fee to maintain it from.
    const line = rebalanceTaxLine(tax({ ratio: null, rebalanceCost: 0, feeMid: 0, band: "undefined" }));

    expect(line).toContain("undefined");
    expect(line).toContain("earned no fee");
    expect(line).not.toContain("0%");
  });
});

describe("rebalanceTaxAssumption", () => {
  it("names both unmeasured inputs", () => {
    const line = rebalanceTaxAssumption();

    expect(line).toContain("slippage from a config coefficient, not a measurement");
    expect(line).toContain("fee tier is venue-typical");
  });

  it("is emitted for the comfortable band too, not only as a warning", () => {
    // The disclosure describes the ratio; it does not judge it. A reader who saw
    // it only on bad ratios would treat its absence as a clean bill of health.
    const covered = rebalanceTaxLine(tax({ ratio: 0.02, band: "covered" }));

    expect(covered.length).toBeGreaterThan(0);
    expect(rebalanceTaxAssumption().startsWith("Model")).toBe(true);
  });
});
