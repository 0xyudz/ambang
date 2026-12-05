import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ResultCard } from "../../../../app/src/pages/result/ResultCard.js";
import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { HourProfileOutcome } from "../../../../core/types/trading-hours.js";
import type { SimulateOutput, Summary } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The trading-hours panel is mounted, and mounted in the right place.
 *
 * ## Why a separate file from `result-card-render.test.tsx`
 *
 * That file is at the 400-line test limit and is about the figures. This is about
 * one panel's presence and position, and the two questions have nothing to do
 * with each other. Splitting also means the panel's placement can be re-tested
 * without touching the file that pins seven assumption sentences.
 *
 * ## Why placement is asserted at all
 *
 * The panel qualifies the fee estimate, and the fee audit then tests that
 * estimate. Above the score audit the panel would read as context; below the fee
 * audit it would arrive after the claim it is meant to frame. Position is the
 * argument, so position is the test.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "5586527.3295",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: { value: 0.0025, source: "dex-default" },
  },
  fetchedAt: "2026-12-02T00:00:00Z",
  provenance: [],
  series: { day: [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]] },
  canonicalHash: "sha256:cf75",
};

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

const RECEIPT: Receipt = {
  resultId: "3f0e1c9a-0000-4000-8000-000000000000",
  engineVersion: "1.0.0",
  snapshotHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
  pool: SNAPSHOT.pool.address,
  date: "2026-12-02",
  params: PARAMS,
  resultHash: "sha256:897598219b9ffcf152646bf5bb041697d55ef8ddeab977a554fa14902c1ca98e",
  createdAt: "2026-12-03T00:00:00.000Z",
};

function output(): SimulateOutput {
  const summary: Summary = {
    sizeUsd: 1000,
    fee: {
      low: 260.09099397570867,
      mid: 520.1354394553407,
      high: 1040.0847349021478,
      tvlAssumed: { low: 11_173_054.659, mid: 5_586_527.3295, high: 2_793_263.66475 },
    },
    ilUsd: -162.75120731970839,
    ilPct: -0.16275120731970839,
    entryCost: 1.3624670872952938,
    exitCost: 1.3624670872952938,
    rebalanceCount: 3,
    rebalanceCost: 8.174802523771762,
    netUsd: 346.50822382419386,
    netPct: 0.34650822382419386,
    netVsHodlUsd: 490.74,
    timeInRange: 0.4981378925353193,
    breakEvenDay: 15,
    exitCount: 3,
    daysSimulated: 90,
    interval: "day",
    costsIncluded: true,
  };

  return {
    engineVersion: "1.0.0",
    spot: 72.54385429203911,
    entryPrice: 104.12072280825339,
    spotVsEntryPct: -30.327169908689168,
    bounds: { lower: 93.70865052742805, upper: 114.53279508907873 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary,
    health: computePositionHealth(summary, CONFIG),
  };
}

function hours(): HourProfileOutcome {
  return {
    kind: "profile",
    profile: {
      buckets: [
        { hour: 14, volumeUsd: 8_309_855, candles: 42, meanVolumeUsd: 197_853, share: 0.2 },
        { hour: 10, volumeUsd: 2_246_000, candles: 42, meanVolumeUsd: 53_476, share: 0.05 },
      ],
      totalVolumeUsd: 100_000_000,
      candleCount: 1000,
      topHours: [
        { hour: 14, volumeUsd: 8_309_855, candles: 42, meanVolumeUsd: 197_853, share: 0.2 },
      ],
      topShare: 0.2979,
      hoursToHalf: 9,
      peak: { hour: 14, volumeUsd: 8_309_855, candles: 42, meanVolumeUsd: 197_853, share: 0.2 },
      quiet: { hour: 10, volumeUsd: 2_246_000, candles: 42, meanVolumeUsd: 53_476, share: 0.05 },
      ratio: 3.6996,
    },
  };
}

function render(measured: HourProfileOutcome = hours()): string {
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
      exitDependency={{ status: "not-recorded" }}
      wrapperBasis={{ status: "not-recorded" }}
      hours={measured}
    />,
  );
}

describe("the trading-hours panel is wired into the card", () => {
  it("renders the panel when a profile was measured", () => {
    // A panel that exists but is never mounted would pass every test in its own
    // file.
    expect(render()).toContain("When does this pool trade?");
  });

  it("renders the panel's sentence, not only its heading", () => {
    expect(render()).toContain("29.8% of this pool&#x27;s volume");
  });

  it("renders the panel even when no profile could be built", () => {
    // The absence is a finding. Dropping the section would make "could not
    // measure" indistinguishable from "did not look".
    const html = render({ kind: "unavailable", reason: "no-hourly-series" });

    expect(html).toContain("When does this pool trade?");
    expect(html).toContain("Not measured:");
  });

  it("places the panel after the score audit and before the fee audit", () => {
    // It is the assumption the fee audit then tests, so it has to arrive first.
    const html = render();

    expect(html.indexOf("hours")).toBeGreaterThan(html.indexOf("diagnosis"));
    expect(html.indexOf("hours")).toBeLessThan(html.indexOf("fee-audit"));
  });

  it("places the panel after the health breakdown", () => {
    // Above the breakdown it would read as a retraction of a score the reader has
    // not seen yet.
    const html = render();

    expect(html.indexOf("hours")).toBeGreaterThan(html.indexOf("health"));
  });
});
