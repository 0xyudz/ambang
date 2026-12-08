import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { SearchBody } from "../../../app/src/pages/discover/SearchBody.js";
import type { LiveSearchState } from "../../../app/src/pages/discover/useLiveSearch.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

/**
 * The four states a live search can be in, and the one claim it must never make.
 *
 * The failure these guard against is a UI that renders forty rows and implies they
 * are every pool. `search/pools` has no last-page marker, so an exhausted result
 * set is only ever the one that ended on an empty page; every other run is
 * incomplete and says so.
 */

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function record(): MarketPoolRecord {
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
  };
}

type Body = Exclude<LiveSearchState, { status: "idle" } | { status: "loading" }>;

function render(state: Body): string {
  return renderToStaticMarkup(<SearchBody state={state} onRefresh={() => undefined} />);
}

const INCOMPLETE = {
  status: "incomplete" as const,
  reason: "Stopped at the caller's 2-page ceiling. CoinGecko returns no last-page marker, so more rows may exist.",
  pages: 2,
};

describe("the success state", () => {
  it("reports the count and the completeness verdict", () => {
    const html = render({
      status: "ready",
      query: "SOL/USDC",
      records: [record()],
      completeness: INCOMPLETE,
      staleError: null,
      origin: "live",
    });

    expect(html).toContain("1 pool returned");
    expect(html).toContain("Incomplete after 2 page(s)");
  });

  it("never claims the results are every pool", () => {
    const html = render({
      status: "ready",
      query: "SOL",
      records: [record()],
      completeness: INCOMPLETE,
      staleError: null,
      origin: "live",
    });

    expect(html).not.toContain("all pools");
    expect(html).toContain("more rows may exist");
  });

  it("says a complete result came from an empty page", () => {
    const html = render({
      status: "ready",
      query: "SOL",
      records: [record()],
      completeness: { status: "complete", reason: null, pages: 3 },
      staleError: null,
      origin: "live",
    });

    expect(html).toContain("the last page came back empty");
  });

  it("keeps the rows visible when a refresh failed", () => {
    const html = render({
      status: "ready",
      query: "SOL",
      records: [record()],
      completeness: INCOMPLETE,
      staleError: "The quota is spent.",
      origin: "live",
    });

    expect(html).toContain("Refresh failed");
    expect(html).toContain("SOL / USDC");
  });
});

describe("the empty state", () => {
  it("distinguishes a genuine no-match from a truncated search", () => {
    const genuine = render({
      status: "ready",
      query: "nonsense",
      records: [],
      completeness: { status: "complete", reason: null, pages: 1 },
      staleError: null,
      origin: "live",
    });
    const truncated = render({
      status: "ready",
      query: "SOL",
      records: [],
      completeness: INCOMPLETE,
      staleError: null,
      origin: "live",
    });

    expect(genuine).toContain("genuine no-match");
    expect(truncated).toContain("not proof the pool is absent");
    expect(truncated).not.toContain("genuine no-match");
  });
});

describe("the error state", () => {
  it("says live search is unavailable in a static build", () => {
    const html = render({
      status: "error",
      query: "SOL",
      kind: "unavailable",
      error: "This build has no market API.",
    });

    expect(html).toContain("not available in this build");
  });

  it("reports a rejected search as a rejection, not as a failure", () => {
    const html = render({
      status: "error",
      query: "SOL",
      kind: "invalid",
      error: "That is not a Solana pool address.",
    });

    expect(html).toContain("rejected");
    expect(html).toContain("That is not a Solana pool address.");
  });

  it("offers a retry", () => {
    const html = render({ status: "error", query: "SOL", kind: "upstream", error: "Quota spent." });

    expect(html).toContain("Try again");
  });
});
