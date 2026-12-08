import { describe, it, expect, afterEach, vi } from "vitest";

import { fetchLivePool, fetchLiveSearch } from "../../../app/src/state/market-client.js";

/**
 * The browser client: what it asks for, and how it reports each way of failing.
 *
 * The distinction these tests protect is the one a static-only deployment makes
 * every time: a `404` from the *route* means this build has no market API, while a
 * `404` from the *bridge* means CoinGecko has no pool at that address. Collapsing
 * them would tell a reader their pool does not exist when the truth is that the
 * deployment cannot look.
 */

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

function record(): Record<string, unknown> {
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

type Reply = { readonly status: number; readonly body: unknown; readonly html?: boolean };

/** Replaces `fetch` for one test and records the URLs it was given. */
function stubFetch(reply: Reply): string[] {
  const urls: string[] = [];

  vi.stubGlobal("fetch", (url: string) => {
    urls.push(url);
    const text = reply.html === true ? String(reply.body) : JSON.stringify(reply.body);

    return Promise.resolve(new Response(text, { status: reply.status }));
  });

  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchLivePool", () => {
  it("asks the pool endpoint for solana and the address", async () => {
    const urls = stubFetch({ status: 200, body: { ok: true, origin: "live", data: record() } });

    await fetchLivePool(ADDRESS);

    expect(urls[0]).toContain("/api/market/pool");
    expect(urls[0]).toContain("network=solana");
    expect(urls[0]).toContain(`address=${ADDRESS}`);
  });

  it("returns the record with its origin when the payload is well formed", async () => {
    stubFetch({ status: 200, body: { ok: true, origin: "cached-live", data: record() } });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok).toBe(true);
    expect(result.ok ? result.origin : "").toBe("cached-live");
  });

  it("reports a bridge 404 as an invalid request, not as a missing API", async () => {
    stubFetch({ status: 404, body: { ok: false, error: "CoinGecko has no pool at that address." } });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.kind).toBe("invalid");
    expect(result.ok ? "" : result.error).toContain("no pool at that address");
  });

  it("reports a route 404 with no bridge body as an unavailable deployment", async () => {
    stubFetch({ status: 404, body: "<!doctype html><h1>Not Found</h1>", html: true });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok ? "" : result.kind).toBe("unavailable");
    expect(result.ok ? "" : result.error).toContain("no market API");
  });

  it("reports an unconfigured deployment from the 503 sentence", async () => {
    stubFetch({
      status: 503,
      body: { ok: false, error: "This deployment has no market credentials configured." },
    });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok ? "" : result.kind).toBe("unavailable");
    expect(result.ok ? "" : result.error).toContain("no market credentials");
  });

  it("reports a spent quota as an upstream failure", async () => {
    stubFetch({ status: 429, body: { ok: false, error: "The market-data quota is momentarily spent." } });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok ? "" : result.kind).toBe("upstream");
  });

  it("reports a dropped connection as a network failure", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok ? "" : result.kind).toBe("network");
  });

  it("rejects a payload that is well-formed JSON but not a record", async () => {
    stubFetch({ status: 200, body: { ok: true, origin: "live", data: { poolAddress: 1 } } });
    const result = await fetchLivePool(ADDRESS);

    expect(result.ok).toBe(false);
  });
});

describe("fetchLiveSearch", () => {
  it("asks the search endpoint with the query and page count", async () => {
    const urls = stubFetch({
      status: 200,
      body: {
        ok: true,
        origin: "live",
        data: { records: [], completeness: { status: "complete", reason: null, pages: 1 } },
      },
    });

    await fetchLiveSearch("SOL/USDC", 2);

    expect(urls[0]).toContain("/api/market/search");
    expect(urls[0]).toContain("q=SOL%2FUSDC");
    expect(urls[0]).toContain("pages=2");
  });

  it("carries the incomplete verdict through unchanged", async () => {
    stubFetch({
      status: 200,
      body: {
        ok: true,
        origin: "live",
        data: { records: [], completeness: { status: "incomplete", reason: "ceiling", pages: 2 } },
      },
    });

    const result = await fetchLiveSearch("SOL", 2);

    expect(result.ok ? result.data.completeness.status : "").toBe("incomplete");
  });
});
