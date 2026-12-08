import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LivePoolCard, liveCapability } from "../../../app/src/pages/discover/LivePoolCard.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

/**
 * The live card, where three rules meet in markup.
 *
 * A live record has no snapshot, so it must not claim a capability, must not
 * print a fee the API did not send, and must not present itself as simulatable.
 * These are assertions about the rendered HTML rather than about a helper,
 * because the failure mode is a card that looks actionable.
 */

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function record(overrides: Partial<MarketPoolRecord> = {}): MarketPoolRecord {
  return {
    origin: "live",
    network: "solana",
    poolAddress: ADDRESS,
    poolId: null,
    name: { present: true, value: "SOL / USDC" },
    dex: { present: true, value: "raydium-clmm" },
    baseToken: { present: false, reason: "not requested" },
    quoteToken: { present: false, reason: "not requested" },
    priceUsd: { present: true, value: "60.84" },
    liquidityUsd: { present: true, value: "4746332.0851" },
    volumeUsd24h: { present: true, value: "17921763.85" },
    fdvUsd: { present: false, reason: "not reported" },
    marketCapUsd: { present: false, reason: "not reported" },
    poolCreatedAt: { present: true, value: "2026-05-01T00:00:00Z" },
    poolFeePercentage: { present: false, reason: "pool_fee_percentage was null" },
    tradeActivity: { present: false, reason: "not reported" },
    ohlcv: { present: false, reason: "not requested" },
    trades: { present: false, reason: "not requested" },
    freshness: { status: "fresh", ageMs: 1_000, reason: null },
    completeness: { status: "complete", reason: null, pages: 1 },
    provenance: [],
    ...overrides,
  };
}

function render(value: MarketPoolRecord): string {
  return renderToStaticMarkup(<LivePoolCard record={value} />);
}

describe("liveCapability", () => {
  it("is data-unavailable, because market data cannot authorise a simulation", () => {
    expect(liveCapability().state).toBe("data-unavailable");
  });

  it("gives the reason that nothing has been recorded", () => {
    expect(liveCapability().reason).toContain("live CoinGecko reading");
  });
});

describe("LivePoolCard", () => {
  it("offers no simulation link", () => {
    const html = render(record());

    expect(html).not.toContain("#/size");
    expect(html).toContain("No simulation link");
  });

  it("states that live market data cannot authorise a run", () => {
    expect(render(record())).toContain("live market data cannot authorise a run");
  });

  it("prints the pool name and address", () => {
    const html = render(record());

    expect(html).toContain("SOL / USDC");
    expect(html).toContain(ADDRESS);
  });

  it("prints an em dash with a reason for a fee the API did not send", () => {
    const html = render(record());

    expect(html).toContain("\u2014");
    expect(html).toContain("pool_fee_percentage was null");
    expect(html).not.toContain("0.00%");
  });

  it("never infers a fee tier from the venue", () => {
    expect(render(record())).not.toContain("Raydium CLMM typical");
  });

  it("labels a cached reading as cached, not as live", () => {
    const html = render(record({ origin: "cached-live" }));

    expect(html).toContain("Cached live data");
    expect(html).not.toContain(">Live<");
  });

  it("labels a live reading as live", () => {
    expect(render(record())).toContain("Live");
  });

  it("prints the freshness status", () => {
    expect(render(record())).toContain("Fresh");
  });

  it("reports an unknown age as unknown rather than as zero", () => {
    const html = render(
      record({ freshness: { status: "unknown", ageMs: null, reason: "retrieved-at is malformed" } }),
    );

    expect(html).toContain("Age unknown");
    expect(html).toContain("retrieved-at is malformed");
  });

  it("falls back to the address when the API sent no name", () => {
    const html = render(record({ name: { present: false, reason: "name was not reported" } }));

    expect(html).toContain(ADDRESS);
  });

  it("prints the trade counts when the API reported them", () => {
    const html = render(
      record({
        tradeActivity: {
          present: true,
          value: {
            buys: { present: true, value: 32_166 },
            sells: { present: true, value: 30_873 },
            uniqueTraders: { present: true, value: 4_526 },
          },
        },
      }),
    );

    expect(html).toContain("32166 buys");
    expect(html).toContain("30873 sells");
  });

  it("prints an em dash when only one side of the trade count is present", () => {
    const html = render(
      record({
        tradeActivity: {
          present: true,
          value: {
            buys: { present: true, value: 1 },
            sells: { present: false, reason: "sells missing" },
            uniqueTraders: { present: false, reason: "traders missing" },
          },
        },
      }),
    );

    expect(html).toContain("did not report both sides");
  });

  it("does not claim an empty page was observed for a single record", () => {
    // A pool record arrives in one response that was never paginated, so the
    // search wording ("the last page came back empty") would assert evidence
    // that does not exist.
    const html = render(record());

    expect(html).not.toContain("last page came back empty");
    expect(html).toContain("not paginated");
  });
});
