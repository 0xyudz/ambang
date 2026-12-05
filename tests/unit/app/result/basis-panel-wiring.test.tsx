import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import { computePositionHealth } from "../../../../core/engine/score/position-health.js";
import { ResultCard } from "../../../../app/src/pages/result/ResultCard.js";
import type { WrapperBasisState } from "../../../../app/src/pages/basis/useWrapperBasis.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput, Summary } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { WrapperQuote } from "../../../../core/types/wrapper-basis.js";

/**
 * A panel that exists but is never mounted passes every test in its own file, so this
 * one renders the card and asserts the panel's heading, its sentence and its rows reach
 * the page.
 *
 * Three claims are pinned here that no unit test can make:
 *
 *   1. The panel renders **between** the exit panel and the health breakdown, because the
 *      order is the argument: both qualify the venue rows above them, and the score audit
 *      below points at bars the reader has already met.
 *   2. The measured state prints the "at least" bound and the reader's own wrapper is
 *      marked in the table.
 *   3. The not-recorded state still prints a sentence. A blank panel would read as "the
 *      wrappers agree", which is a claim nobody measured.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

const THIS_POOL = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const MU_MINT = "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1";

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
    name: "MU / USDC",
    dex: "meteora",
    type: "clmm",
    reserveInUsd: "17073.0716",
    poolCreatedAt: "2026-01-01T00:00:00Z",
    feeTier: { value: 0.003, source: "dex-default" },
  },
  fetchedAt: "2026-12-05T00:00:00Z",
  provenance: [],
  series: { day: [] },
  canonicalHash: "sha256:test",
};

const RECEIPT: Receipt = {
  resultId: "test-receipt",
  engineVersion: "1.0.0",
  snapshotHash: "sha256:test",
  pool: THIS_POOL,
  date: "2026-12-05",
  params: PARAMS,
  resultHash: "sha256:test",
  createdAt: "2026-12-05T00:00:00.000Z",
};

function quote(overrides: Partial<WrapperQuote> = {}): WrapperQuote {
  return {
    coinId: "micron-technology-ondo-tokenized-stock",
    symbol: "muon",
    name: "Micron Technology (Ondo Tokenized Stock)",
    issuerId: "ondo-tokenized-assets",
    issuerName: "Ondo Tokenized Assets",
    // The recorded Ondo quote.
    priceUsd: 715.21,
    volumeUsd: 1_665_993,
    mint: null,
    isThisPool: false,
    counted: true,
    ...overrides,
  };
}

const MEASURED: WrapperBasisState = {
  status: "ready",
  reading: {
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    coinId: "micron-technology-backpack-securities",
    coinSymbol: "mu",
    thisWrapper: quote({
      coinId: "micron-technology-backpack-securities",
      symbol: "mu",
      priceUsd: 716.27,
      volumeUsd: 8_065_956,
      mint: MU_MINT,
      isThisPool: true,
    }),
    // The published spread: $716.27 against $715.21.
    spreadPct: 0.1482,
    cheapest: quote({ coinId: "cheapest", symbol: "muon", priceUsd: 715.21, volumeUsd: 1_665_993 }),
    dearest: quote({
      coinId: "dearest",
      symbol: "mu",
      priceUsd: 718.36,
      volumeUsd: 3_346_292,
    }),
    quotes: [
      quote({ coinId: "cheapest", symbol: "muon", priceUsd: 715.21, volumeUsd: 1_665_993 }),
      quote({
        coinId: "micron-technology-backpack-securities",
        symbol: "mu",
        priceUsd: 716.27,
        volumeUsd: 8_065_956,
        mint: MU_MINT,
        isThisPool: true,
      }),
    ],
    countedCount: 2,
    minLiquidityUsd: 100_000,
    truncated: false,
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
    spot: 716.27,
    entryPrice: 715.5,
    spotVsEntryPct: 0.11,
    bounds: { lower: 643.95, upper: 787.05 },
    model: { model: "clmm", isConservative: false, reason: "ok" },
    series: [],
    summary,
    health: computePositionHealth(summary, CONFIG),
  };
}

function render(wrapperBasis: WrapperBasisState): string {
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
      wrapperBasis={wrapperBasis}
      hours={{ kind: "unavailable", reason: "no-hourly-series" }}
    />,
  );
}

describe("the wrapper-basis panel is wired into the card", () => {
  it("renders the heading and the bound, not a bare percentage", () => {
    const html = render(MEASURED);

    expect(html).toContain("Is this pool quoting the asset, or one wrapper of it?");
    expect(html).toContain("At least 0.15%");
  });

  it("renders one table row per wrapper", () => {
    const html = render(MEASURED);

    expect(html.match(/class="basis-panel__row/g)).toHaveLength(2);
  });

  it("marks the reader's own wrapper in the table", () => {
    // The rows are ordered by price, so the reader's own can sit anywhere. Marking it
    // answers the only row-level question they have.
    const html = render(MEASURED);

    expect(html).toContain("basis-panel__row--this");
    expect(html).toContain("this pool");
  });

  it("prints the prices with their cents, so two wrappers cannot look identical", () => {
    const html = render(MEASURED);

    expect(html).toContain("$715.21");
    expect(html).toContain("$716.27");
  });

  it("carries the disclosure that this is not a premium over the share price", () => {
    expect(render(MEASURED)).toContain("not a premium over");
  });

  it("states that no scan was recorded instead of rendering a blank panel", () => {
    const html = render({ status: "not-recorded" });

    expect(html).toContain("Is this pool quoting the asset, or one wrapper of it?");
    expect(html).toContain("No wrapper scan covers this pool");
    // No table, because there is nothing measured to tabulate.
    expect(html).not.toContain("basis-panel__table");
  });

  it("prints no lede or disclosure when nothing was measured", () => {
    // Both sentences describe measured wrapper prices — the lede claims the pool holds
    // one wrapper, the disclosure describes "both prices". Under a state that measured
    // nothing they would describe numbers that are not on the page.
    const html = render({ status: "not-recorded" });

    expect(html).not.toContain("basis-panel__lede");
    expect(html).not.toContain("basis-panel__disclosure");
  });

  it("says it is loading rather than showing an empty table", () => {
    const html = render({ status: "loading" });

    expect(html).toContain("Reading the recorded wrappers");
    expect(html).not.toContain("basis-panel__table");
  });

  it("says a load failure is a problem with the file, not the position", () => {
    const html = render({ status: "error", message: "HTTP 500" });

    expect(html).toContain("HTTP 500");
    expect(html).toContain("not a property of the position");
  });

  it("keeps the panel lines out of the `.assumption` count", () => {
    // `result-card-render.test.tsx` counts `.assumption` paragraphs to prove seven
    // figures produce seven claims. A panel line sharing that class would make the count
    // uninterpretable, so the panel uses its own class.
    const html = render(MEASURED);
    const assumptionBodies = [...html.matchAll(/<p class="assumption">/g)];

    expect(assumptionBodies).toHaveLength(7);
    expect(html).toContain('class="basis-panel__line"');
  });

  it("sits after the exit panel and before the health breakdown", () => {
    // The order is the argument: exit dependency and wrapper basis both qualify the venue
    // rows above them, and the score audit below points at bars the reader has met.
    const html = render(MEASURED);
    const exit = html.indexOf("How much of the exit runs through this pool?");
    const basis = html.indexOf("Is this pool quoting the asset, or one wrapper of it?");
    const health = html.indexOf("Position health");

    expect(exit).toBeGreaterThan(-1);
    expect(basis).toBeGreaterThan(exit);
    expect(health).toBeGreaterThan(basis);
  });
});
