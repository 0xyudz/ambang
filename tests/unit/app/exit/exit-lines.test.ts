import { describe, it, expect } from "vitest";

import { exitPanel } from "../../../../app/src/pages/exit/exit-lines.js";
import type { ExitDependency } from "../../../../core/types/exit-dependency.js";

/**
 * The panel's job is to keep the table and the headline on the same arithmetic.
 *
 * The assertions that matter: every row's share is computed against the same stable
 * total the verdict used, the reader's own pool is marked rather than moved, and every
 * state that is not a measurement still prints a sentence — a blank panel would be
 * indistinguishable from a measured one that found no dependency.
 */

const THIS_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

function reading(overrides: Partial<ExitDependency> = {}): ExitDependency {
  return {
    tokenMint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
    tokenSymbol: "SKHY",
    observedReserveUsd: 2000,
    thisPoolReserveUsd: 1500,
    sharePct: 75,
    concentrationHhi: 0.625,
    effectiveVenues: 1.6,
    stableRoutes: [
      route(THIS_POOL, "SKHY / USDC", 1500),
      route("OtherPool", "SKHY / USDC", 500),
    ],
    excludedRoutes: [],
    routesObserved: 80,
    truncated: true,
    unavailable: null,
    ...overrides,
  };
}

describe("exitPanel", () => {
  it("gives each row the same denominator the verdict used", () => {
    const panel = exitPanel({ status: "ready", reading: reading() }, THIS_POOL);
    const shares = panel.rows.map((row) => row.share);

    expect(shares).toEqual(["75.0%", "25.0%"]);
  });

  it("marks the pool under test without reordering the rows", () => {
    const panel = exitPanel({ status: "ready", reading: reading() }, THIS_POOL);

    expect(panel.rows[0]?.isThisPool).toBe(true);
    expect(panel.rows[1]?.isThisPool).toBe(false);
    expect(panel.rows.map((row) => row.name)).toEqual(["SKHY / USDC", "SKHY / USDC"]);
  });

  it("renders a reserve in compact USD rather than a raw number", () => {
    const panel = exitPanel({ status: "ready", reading: reading() }, THIS_POOL);
    expect(panel.rows[0]?.reserve).toBe("$1.5 K");
  });

  it("prints a dash rather than a zero share when the total is not positive", () => {
    const panel = exitPanel(
      { status: "ready", reading: reading({ observedReserveUsd: 0, sharePct: null }) },
      THIS_POOL,
    );
    expect(panel.rows[0]?.share).toBe("\u2014");
  });

  it("labels a venue the API did not name rather than leaving the cell blank", () => {
    const panel = exitPanel(
      {
        status: "ready",
        reading: reading({
          stableRoutes: [{ ...route(THIS_POOL, "SKHY / USDC", 100), dex: null }],
        }),
      },
      THIS_POOL,
    );
    expect(panel.rows[0]?.dex).toBe("unlisted venue");
  });

  it("states that no scan was recorded instead of rendering an empty panel", () => {
    const panel = exitPanel({ status: "not-recorded" }, THIS_POOL);
    expect(panel.lines[0]?.text).toContain("No exit scan was recorded");
    expect(panel.rows).toHaveLength(0);
  });

  it("states that the file failed to load, and says it is not about the position", () => {
    const panel = exitPanel({ status: "error", message: "HTTP 500" }, THIS_POOL);
    expect(panel.lines[0]?.text).toContain("HTTP 500");
    expect(panel.lines[0]?.text).toContain("not a property of the position");
  });

  it("prints a loading sentence rather than nothing", () => {
    const panel = exitPanel({ status: "loading" }, THIS_POOL);
    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.kind).toBe("unavailable");
  });

  it("carries the disclosure in every state, including the ones with no figures", () => {
    const states = [
      { status: "loading" as const },
      { status: "not-recorded" as const },
      { status: "error" as const, message: "x" },
      { status: "ready" as const, reading: reading() },
    ];

    for (const state of states) {
      expect(exitPanel(state, THIS_POOL).disclosure).toContain("Reserve is not depth");
    }
  });
});

function route(poolAddress: string, poolName: string, reserveUsd: number) {
  return {
    poolAddress,
    dex: "meteora",
    poolName,
    reserveUsd,
    counterpartyMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    counterpartySymbol: "USDC",
    routeClass: "stable" as const,
  };
}
