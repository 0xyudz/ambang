import { describe, it, expect } from "vitest";

import { computeExitDependency } from "../../../../core/engine/exit/exit-dependency.js";
import type { RawExitRoute } from "../../../../core/engine/exit/exit-route.js";

/**
 * The assembler's job is to turn a set of routes into one share, and its failure mode
 * is stating a share the fetch cannot support.
 *
 * The three assertions that matter: the share is this pool over the **stable** total
 * only, a pool that is not on the stable path reports a reason instead of a number,
 * and the result carries `truncated` so no screen can print the share as exact.
 */

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SKHY = "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3";
const MU = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";
const THIS_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

const CONFIG = { stableMints: { [USDC]: "USDC" }, maxPages: 4 };

function route(overrides: Partial<RawExitRoute> = {}): RawExitRoute {
  return {
    poolAddress: "PoolA",
    dex: "meteora",
    poolName: "SKHY / USDC",
    reserveUsd: 100,
    baseMint: SKHY,
    quoteMint: USDC,
    baseSymbol: "SKHY",
    quoteSymbol: "USDC",
    ...overrides,
  };
}

describe("computeExitDependency", () => {
  it("divides this pool by the stable total, ignoring volatile routes", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [
        route({ poolAddress: THIS_POOL, reserveUsd: 750 }),
        route({ poolAddress: "PoolB", reserveUsd: 250 }),
        route({ poolAddress: "PoolC", reserveUsd: 99_999, quoteMint: MU, quoteSymbol: "MU" }),
      ],
    });

    expect(reading.sharePct).toBeCloseTo(75, 9);
    expect(reading.observedReserveUsd).toBeCloseTo(1000, 9);
    expect(reading.stableRoutes).toHaveLength(2);
    expect(reading.excludedRoutes).toHaveLength(1);
  });

  it("orders the stable routes by reserve descending", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: "PoolB",
      config: CONFIG,
      truncated: false,
      routes: [
        route({ poolAddress: "PoolA", reserveUsd: 10 }),
        route({ poolAddress: "PoolB", reserveUsd: 500 }),
        route({ poolAddress: "PoolC", reserveUsd: 90 }),
      ],
    });

    expect(reading.stableRoutes.map((entry: { readonly poolAddress: string }) => entry.poolAddress)).toEqual(["PoolB", "PoolC", "PoolA"]);
  });

  it("reports this-pool-not-stable when the position sits in a volatile pool", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [
        route({ poolAddress: "PoolA", reserveUsd: 100 }),
        route({ poolAddress: THIS_POOL, reserveUsd: 900, quoteMint: MU, quoteSymbol: "MU" }),
      ],
    });

    expect(reading.unavailable).toBe("this-pool-not-stable");
    expect(reading.sharePct).toBeNull();
    expect(reading.thisPoolReserveUsd).toBeNull();
  });

  it("reports this-pool-not-scanned when the bounded scan never reached this pool", () => {
    // The pool under test is absent, and the fetch was truncated. That is a gap in the
    // evidence, not a measured fact about the venue, and the two must not be merged:
    // the sentence a reader acts on is different.
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: true,
      routes: [route({ poolAddress: "PoolA", reserveUsd: 100 })],
    });

    expect(reading.unavailable).toBe("this-pool-not-scanned");
    expect(reading.sharePct).toBeNull();
    // The rest of the market was still measured.
    expect(reading.stableRoutes).toHaveLength(1);
  });

  it("reports no-stable-route rather than a zero share", () => {    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [route({ poolAddress: THIS_POOL, reserveUsd: 900, quoteMint: MU, quoteSymbol: "MU" })],
    });

    expect(reading.unavailable).toBe("no-stable-route");
    expect(reading.sharePct).toBeNull();
  });

  it("reports no-routes for an empty market", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [],
    });

    expect(reading.unavailable).toBe("no-routes");
    expect(reading.routesObserved).toBe(0);
  });

  it("carries the truncated flag through, so the share is known to be a bound", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: true,
      routes: [route({ poolAddress: THIS_POOL, reserveUsd: 100 })],
    });

    expect(reading.truncated).toBe(true);
  });

  it("reports effective venues as the reciprocal of the index", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [
        route({ poolAddress: "PoolA", reserveUsd: 50 }),
        route({ poolAddress: "PoolB", reserveUsd: 50 }),
        route({ poolAddress: "PoolC", reserveUsd: 50 }),
        route({ poolAddress: "PoolD", reserveUsd: 50 }),
      ],
    });

    expect(reading.concentrationHhi).toBeCloseTo(0.25, 9);
    expect(reading.effectiveVenues).toBeCloseTo(4, 9);
  });

  it("leaves the index null when the stable total is zero", () => {
    const reading = computeExitDependency({
      tokenMint: SKHY,
      tokenSymbol: "SKHY",
      thisPool: THIS_POOL,
      config: CONFIG,
      truncated: false,
      routes: [route({ poolAddress: THIS_POOL, reserveUsd: 0 })],
    });

    expect(reading.concentrationHhi).toBeNull();
    expect(reading.effectiveVenues).toBeNull();
    expect(reading.sharePct).toBeNull();
  });
});
