import { describe, it, expect } from "vitest";

import {
  EXIT_DISCLOSURE,
  EXIT_HEADING,
  exitCoverageLine,
  exitSpreadLine,
  exitVerdict,
} from "../../../core/format/exit-copy.js";
import type { ExitDependency } from "../../../core/types/exit-dependency.js";

/**
 * The copy is where the product's honesty rules either hold or leak.
 *
 * Two assertions matter more than the rest: every sentence that prints a share says
 * "at most", because the scan is bounded; and no sentence makes the token the subject
 * of a judgement. A component could otherwise print a number that reads as a verdict
 * on an asset, which the one-question contract forbids.
 */

function reading(overrides: Partial<ExitDependency> = {}): ExitDependency {
  return {
    tokenMint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
    tokenSymbol: "SKHY",
    observedReserveUsd: 1000,
    thisPoolReserveUsd: 870,
    sharePct: 87,
    concentrationHhi: 0.767,
    effectiveVenues: 1.3037,
    stableRoutes: [],
    excludedRoutes: [],
    routesObserved: 80,
    truncated: true,
    unavailable: null,
    ...overrides,
  };
}

describe("exitVerdict", () => {
  it("states the share as an upper bound", () => {
    expect(exitVerdict(reading())).toContain("At most");
    expect(exitVerdict(reading())).toContain("87.0%");
  });

  it("keeps the position's venue as the subject", () => {
    const sentence = exitVerdict(reading());
    expect(sentence).toContain("this pool");
    expect(sentence).not.toContain("this token is");
  });

  it("prints a reason instead of a number when no share could be stated", () => {
    const sentence = exitVerdict(reading({ unavailable: "no-stable-route", sharePct: null }));
    expect(sentence).toContain("No pool pairs this token against a stablecoin");
    expect(sentence).not.toContain("%");
  });

  it("explains the not-on-the-stable-path case without blaming the token", () => {
    const sentence = exitVerdict(reading({ unavailable: "this-pool-not-stable", sharePct: null }));
    expect(sentence).toContain("not on the token's stable exit path");
  });

  it("says a missed pool is a gap in the fetch, not a finding about the venue", () => {
    const sentence = exitVerdict(reading({ unavailable: "this-pool-not-scanned", sharePct: null }));
    expect(sentence).toContain("not among the pools the scan reached");
    expect(sentence).toContain("not a finding about the venue");
    expect(sentence).not.toContain("%");
  });

  it("renders the no-routes case as a fact about the fetch", () => {
    const sentence = exitVerdict(reading({ unavailable: "no-routes", sharePct: null }));
    expect(sentence).toContain("returned no pools");
  });

  it("never prints a null share as zero", () => {
    // The most misleading output the panel could produce is "At most 0.0%", which
    // reads as "this pool holds none of the exit" when nothing was measured.
    const sentence = exitVerdict(reading({ unavailable: null, sharePct: null }));
    expect(sentence).not.toContain("%");
    expect(sentence).not.toContain("0.0");
  });
});

describe("exitSpreadLine", () => {
  it("reports effective venues to two decimals", () => {
    expect(exitSpreadLine(reading())).toContain("1.30");
  });

  it("says the spread is unreported when the index is null", () => {
    const sentence = exitSpreadLine(reading({ effectiveVenues: null, concentrationHhi: null }));
    expect(sentence).toContain("not reported");
  });
});

describe("exitCoverageLine", () => {
  it("counts what was included and excluded", () => {
    const sentence = exitCoverageLine(
      reading({ stableRoutes: [stable(), stable()], excludedRoutes: [stable()] }),
    );
    expect(sentence).toContain("2 stable-exit pools counted");
    expect(sentence).toContain("1 other pool excluded");
  });

  it("says why a truncated scan makes the share a maximum", () => {
    const sentence = exitCoverageLine(reading({ truncated: true, stableRoutes: [stable()] }));
    expect(sentence).toContain("smaller than the smallest one counted");
  });

  it("does not claim truncation when the scan finished", () => {
    const sentence = exitCoverageLine(reading({ truncated: false, stableRoutes: [stable()] }));
    expect(sentence).not.toContain("page limit");
  });
});

describe("the standing text", () => {
  it("says reserve is not depth, so no stress figure is implied", () => {
    expect(EXIT_DISCLOSURE).toContain("Reserve is not depth");
    expect(EXIT_DISCLOSURE).toContain("not a price-impact estimate");
  });

  it("asks about the pool rather than the token", () => {
    expect(EXIT_HEADING).toContain("this pool");
    expect(EXIT_HEADING).not.toContain("this token");
  });
});

function stable() {
  return {
    poolAddress: "PoolA",
    dex: "meteora",
    poolName: "SKHY / USDC",
    reserveUsd: 100,
    counterpartyMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    counterpartySymbol: "USDC",
    routeClass: "stable" as const,
  };
}
