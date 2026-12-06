import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

import { ResultCard } from "../../../../app/src/pages/result/ResultCard.js";
import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { FeeAuditState } from "../../../../app/src/pages/result/useFeeAudit.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput, Summary } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The fee audit panel's place on the card.
 *
 * ## Why this is its own file
 *
 * `result-card-render.test.tsx` is at the 400-line limit and it answers a different
 * question: whether every figure carries its assumption. This file answers only
 * whether the fee audit is mounted, where it sits, and what it does in the two states
 * that are not "an audit ran". Splitting it keeps both files readable and keeps the
 * card's own line-count assertion interpretable.
 *
 * ## The three placements these tests pin
 *
 *   1. **Below the score audit**, because both qualify a number rather than the
 *      position and the fee audit is the later of the two.
 *   2. **Above the links**, so the ways out of the card stay last.
 *   3. **Always rendered**, in every state — a section that vanishes while the tape
 *      loads is indistinguishable from one that measured and found nothing.
 *
 * ## The numbers
 *
 * The measured Orca ±30% case: `$15.39` estimated against at least `$10.99` measured
 * from a tape covering 69.4% of the day. `tests/integration/audit-fee.test.ts` pins
 * those against the committed tape; here they only have to reach the page.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    name: "SOL / USDC",
    dex: "orca",
    type: "clmm",
    reserveInUsd: "17768458",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: { value: 0.003, source: "dex-default" },
  },
  fetchedAt: "2026-12-04T00:00:00Z",
  provenance: [],
  series: { day: [[1_796_256_000, 70.44910976830984, 71.5, 68.1, 68.74258442253976, 220_380_839]] },
  canonicalHash: "sha256:cf75",
};

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 30,
  lookbackDays: 30,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

const RECEIPT: Receipt = {
  resultId: "3f0e1c9a-0000-4000-8000-000000000001",
  engineVersion: "1.0.0",
  snapshotHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
  pool: SNAPSHOT.pool.address,
  date: "2026-12-04",
  params: PARAMS,
  resultHash: "sha256:897598219b9ffcf152646bf5bb041697d55ef8ddeab977a554fa14902c1ca98e",
  createdAt: "2026-12-05T00:00:00.000Z",
};

/** The measured Orca ±30% audit, shaped as the hook would deliver it. */
const FEE_AUDIT: FeeAuditState = {
  status: "ready",
  outcome: {
    kind: "audit",
    gap: {
      estimatedUsd: 15.3942,
      measuredUsd: 10.9869,
      gapUsd: -4.4073,
      ratio: 0.7137,
      complete: false,
    },
    measured: {
      volumeInBandUsd: 78_092_340,
      volumeInBandShare: 0.5109,
      feeUsd: 10.9869,
      coverage: {
        cause: "prefix",
        ratio: 0.6937,
        clamped: 0.6937,
        exceededOne: false,
        excessFraction: 0,
        tapeVolumeUsd: 152_855_368,
        candleVolumeUsd: 220_380_839,
      },
      complete: false,
    },
    lower: 66.9148,
    upper: 124.2704,
    day: "2026-12-03",
  },
};

function output(): SimulateOutput {
  const summary: Summary = {
    sizeUsd: 1000,
    fee: {
      low: 7.7,
      mid: 15.39,
      high: 30.8,
      tvlAssumed: { low: 35_000_000, mid: 17_768_458, high: 8_884_229 },
    },
    ilUsd: -410.2,
    ilPct: -0.4102,
    entryCost: 1.36,
    exitCost: 1.36,
    rebalanceCount: 4,
    rebalanceCost: 10.9,
    netUsd: -407.5,
    netPct: -0.4075,
    netVsHodlUsd: -120.4,
    timeInRange: 0.62,
    breakEvenDay: null,
    exitCount: 4,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
  };

  return {
    engineVersion: "1.0.0",
    spot: 68.74258442253976,
    entryPrice: 95.592588,
    spotVsEntryPct: -28.09,
    bounds: { lower: 66.9148, upper: 124.2704 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary,
    health: computePositionHealth(summary, CONFIG),
  };
}

function render(feeAudit: FeeAuditState = FEE_AUDIT): string {
  return renderToStaticMarkup(
    <ResultCard
      output={output()}
      receipt={RECEIPT}
      snapshot={SNAPSHOT}
      params={PARAMS}
      resolution={{ kind: "unavailable", reason: "no-hourly-series" }}
      venues={{ status: "loading" }}
      diagnosis={null}
      feeAudit={feeAudit}
      exitDependency={{ status: "not-recorded" }}
      wrapperBasis={{ status: "not-recorded" }}
      hours={{ kind: "unavailable", reason: "no-hourly-series" }}
    />,
  );
}

describe("the fee audit panel is wired into the card", () => {
  it("renders the audit when a tape was measured", () => {
    // A panel that exists but is never mounted would pass every test in its own file.
    const html = render();

    expect(html).toContain("Was this fee estimate right?");
    expect(html).toContain("at least $10.99");
  });

  it("keeps the audit below the score audit, so each claim points upward", () => {
    expect(render().indexOf("What this score is made of")).toBeLessThan(
      render().indexOf("Was this fee estimate right?"),
    );
  });

  it("keeps the audit above the links out of the card", () => {
    const html = render();

    expect(html.indexOf("fee-audit")).toBeLessThan(html.indexOf("next-steps"));
  });

  it("keeps the audit above the receipt footer, which is the card's last word", () => {
    const html = render();

    expect(html.indexOf("fee-audit")).toBeLessThan(html.indexOf('class="receipt"'));
  });

  it("renders the pending state rather than an empty section while the tape loads", () => {
    // A section that renders nothing while loading is indistinguishable from one
    // that measured and found nothing.
    expect(render({ status: "loading" })).toContain("Reading the recorded trades");
  });

  it("still renders the links when the tape could not be read", () => {
    // A failed audit must not trap the reader on the card.
    const html = render({ status: "error", message: "HTTP 500" });

    expect(html).toContain("could not be read");
    expect(html).toContain('href="#/stability?');
  });

  it("still renders the links when no tape was recorded", () => {
    const html = render({ status: "ready", outcome: { kind: "unavailable", reason: "no-tape" } });

    expect(html).toContain("no trade tape is recorded");
    expect(html).toContain('href="#/stability?');
  });

  it("does not add any assumption lines, so the card's own count is unchanged", () => {
    // `result-card-render.test.tsx` asserts seven figures produce seven `.assumption`
    // paragraphs. A panel line under that class would make the count uninterpretable.
    const html = render();

    expect(html.match(/class="assumption"/g) ?? []).toHaveLength(7);
  });
});
