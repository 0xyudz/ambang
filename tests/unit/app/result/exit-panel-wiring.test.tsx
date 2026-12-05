import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import { ResultCard } from "../../../../app/src/pages/result/ResultCard.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { ExitDependencyState } from "../../../../app/src/pages/exit/useExitDependency.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput, Summary } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * A panel that exists but is never mounted passes every test in its own file, so this
 * one renders the card and asserts the panel's heading and its rows are in the output.
 *
 * The two states worth pinning are the measured one — the table is present and the
 * reader's pool is marked — and the not-recorded one, where the panel must still say
 * something. A blank panel would read as "the exit is fine", which is a claim nobody
 * measured.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const THIS_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: THIS_POOL,
    name: "SKHY / USDC",
    dex: "meteora",
    type: "clmm",
    reserveInUsd: "2591274.5",
    poolCreatedAt: "2026-01-01T00:00:00Z",
    feeTier: { value: 0.003, source: "dex-default" },
  },
  fetchedAt: "2026-12-04T00:00:00Z",
  provenance: [],
  series: { day: [] },
  canonicalHash: "sha256:test",
};

const RECEIPT: Receipt = {
  resultId: "test-receipt",
  engineVersion: "1.0.0",
  snapshotHash: "sha256:test",
  pool: THIS_POOL,
  date: "2026-12-04",
  params: PARAMS,
  resultHash: "sha256:test",
  createdAt: "2026-12-04T00:00:00.000Z",
};

const MEASURED: ExitDependencyState = {
  status: "ready",
  reading: {
    tokenMint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
    tokenSymbol: "SKHY",
    observedReserveUsd: 2000,
    thisPoolReserveUsd: 1500,
    sharePct: 75,
    concentrationHhi: 0.625,
    effectiveVenues: 1.6,
    stableRoutes: [
      {
        poolAddress: THIS_POOL,
        dex: "meteora",
        poolName: "SKHY / USDC",
        reserveUsd: 1500,
        counterpartyMint: USDC,
        counterpartySymbol: "USDC",
        routeClass: "stable",
      },
      {
        poolAddress: "OtherPool",
        dex: "raydium-clmm",
        poolName: "SKHY / USDC",
        reserveUsd: 500,
        counterpartyMint: USDC,
        counterpartySymbol: "USDC",
        routeClass: "stable",
      },
    ],
    excludedRoutes: [],
    routesObserved: 80,
    truncated: true,
    unavailable: null,
  },
};

function output(): SimulateOutput {
  const summary: Summary = {
    sizeUsd: 1000,
    fee: {
      low: 5,
      mid: 6,
      high: 7,
      tvlAssumed: { low: 5_000_000, mid: 2_591_274, high: 1_295_637 },
    },
    ilUsd: -10,
    ilPct: -1,
    entryCost: 1,
    exitCost: 1,
    rebalanceCount: 0,
    rebalanceCost: 0,
    netUsd: 4,
    netPct: 0.4,
    netVsHodlUsd: 2,
    timeInRange: 0.9,
    breakEvenDay: 3,
    exitCount: 0,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
  };

  return {
    engineVersion: "1.0.0",
    spot: 68.74,
    entryPrice: 95.59,
    spotVsEntryPct: -28.09,
    bounds: { lower: 66.91, upper: 124.27 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary,
    health: computePositionHealth(summary, CONFIG),
  };
}

function render(exitDependency: ExitDependencyState): string {
  return renderToStaticMarkup(
    <ResultCard
      output={output()}
      receipt={RECEIPT}
      snapshot={SNAPSHOT}
      params={PARAMS}
      resolution={{ kind: "unavailable", reason: "no-hourly-series" }}
      venues={{ status: "loading" }}
      diagnosis={null}
      feeAudit={{ status: "loading" }}
      exitDependency={exitDependency}
      wrapperBasis={{ status: "not-recorded" }}
      hours={{ kind: "unavailable", reason: "no-hourly-series" }}
    />,
  );
}

describe("the exit-dependency panel is wired into the card", () => {
  it("renders the heading and the bound, not a bare percentage", () => {
    const html = render(MEASURED);

    expect(html).toContain("How much of the exit runs through this pool?");
    expect(html).toContain("At most");
    expect(html).toContain("75.0%");
  });

  it("renders one table row per stable-exit venue", () => {
    const html = render(MEASURED);
    // The `--this` modifier also contains the base class name, so the count is taken
    // from the opening quote of each class attribute.
    expect(html.match(/class="exit-panel__row/g)).toHaveLength(2);
  });

  it("marks the reader's own pool in the table", () => {
    const html = render(MEASURED);
    expect(html).toContain("this pool");
  });

  it("says no scan was recorded rather than rendering an empty panel", () => {
    const html = render({ status: "not-recorded" });
    expect(html).toContain("How much of the exit runs through this pool?");
    expect(html).toContain("No exit scan was recorded");
    expect(html).not.toContain("exit-panel__row");
  });

  it("keeps the disclosure on the panel in every state", () => {
    expect(render(MEASURED)).toContain("Reserve is not depth");
    expect(render({ status: "loading" })).toContain("Reserve is not depth");
  });
});
