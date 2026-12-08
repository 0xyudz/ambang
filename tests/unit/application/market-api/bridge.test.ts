import { describe, it, expect } from "vitest";

import { poolResponse, searchResponse, upstreamFailure } from "../../../../application/market-api/bridge.js";
import { createInFlight } from "../../../../application/market-api/in-flight.js";
import { createMarketCache } from "../../../../adapters/coingecko/market-cache.js";
import type { BridgeDeps, BridgeRequest } from "../../../../application/market-api/bridge.js";
import type { ApiClient, ApiResult } from "../../../../adapters/coingecko/client.js";

/**
 * The bridge's decisions: what it asks upstream, what it answers, and what it refuses.
 *
 * The tests are grouped by the question they answer rather than by function,
 * because the properties that matter are end-to-end: "a cached read never says
 * live" is a claim about a response body, not about a helper.
 */

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const NOW = "2026-12-07T12:00:00Z";

/** A detail body shaped like the live one, so the real mapper runs. */
function detailBody(): unknown {
  return {
    data: {
      id: `solana_${ADDRESS}`,
      attributes: {
        address: ADDRESS,
        name: "SOL / USDC",
        base_token_price_usd: "60.84",
        reserve_in_usd: "4746332.0851",
        volume_usd: { h24: "17921763.85" },
        transactions: { h24: { buys: 1, sells: 2, unique_traders: 3 } },
        pool_created_at: "2026-05-01T00:00:00Z",
        pool_fee_percentage: null,
        market_cap_usd: null,
      },
      relationships: {
        dex: { data: { id: "raydium-clmm" } },
        base_token: { data: { id: "solana_SOL" } },
        quote_token: { data: { id: "solana_USDC" } },
      },
    },
    included: [
      { id: "raydium-clmm", type: "dex", attributes: { name: "Raydium CLMM" } },
      { id: "solana_SOL", type: "token", attributes: { address: "SOL", symbol: "SOL", name: "Solana" } },
      { id: "solana_USDC", type: "token", attributes: { address: "USDC", symbol: "USDC", name: "USD Coin" } },
    ],
  };
}

/** A search body with one row and one included dex. */
function searchBody(): unknown {
  return {
    data: [
      {
        id: `solana_${ADDRESS}`,
        type: "pool",
        attributes: {
          address: ADDRESS,
          name: "SOL / USDC",
          base_token_price_usd: "60.84",
          reserve_in_usd: "4746332.0851",
          volume_usd: { h24: "17921763.85" },
          pool_created_at: "2026-05-01T00:00:00Z",
        },
        relationships: { dex: { data: { id: "raydium-clmm" } } },
      },
    ],
    included: [{ id: "raydium-clmm", type: "dex", attributes: { name: "Raydium CLMM" } }],
  };
}

type Stub = {
  readonly deps: BridgeDeps;
  readonly paths: string[];
  readonly calls: () => number;
};

/** A client that always succeeds, counting the requests it received. */
function okStub(body: unknown = detailBody(), extra: Partial<BridgeDeps> = {}): Stub {
  const paths: string[] = [];
  const client: ApiClient = {
    get<T>(path: string): Promise<ApiResult<T>> {
      paths.push(path);
      return Promise.resolve({ ok: true, status: 200, data: body as T });
    },
  };

  return {
    deps: { createClient: () => client, now: () => NOW, ...extra },
    paths,
    calls: () => paths.length,
  };
}

/** A client whose every request fails with a status and a body. */
function failStub(status: number): BridgeDeps {
  const client: ApiClient = {
    get<T>(): Promise<ApiResult<T>> {
      return Promise.resolve({ ok: false, status, error: `HTTP ${String(status)}: upstream detail` });
    },
  };

  return { createClient: () => client, now: () => NOW };
}

function request(query: Record<string, string | null>, method = "GET"): BridgeRequest {
  return { method, query };
}

const POOL_QUERY = { network: "solana", address: ADDRESS };
const SEARCH_QUERY = { network: "solana", q: "SOL/USDC", pages: "1" };

describe("a detail read", () => {
  it("answers with a live record and one upstream call", async () => {
    const stub = okStub();
    const response = await poolResponse(stub.deps, request(POOL_QUERY));
    const body = JSON.parse(response.body);

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.origin).toBe("live");
    expect(body.data.poolAddress).toBe(ADDRESS);
    expect(stub.calls()).toBe(1);
  });

  it("refuses an unsupported network without calling upstream", async () => {
    const stub = okStub();
    const response = await poolResponse(stub.deps, request({ ...POOL_QUERY, network: "ethereum" }));

    expect(response.status).toBe(400);
    expect(stub.calls()).toBe(0);
  });

  it("refuses an invalid address without calling upstream", async () => {
    const stub = okStub();
    const response = await poolResponse(stub.deps, request({ ...POOL_QUERY, address: "../coins" }));

    expect(response.status).toBe(400);
    expect(stub.calls()).toBe(0);
  });

  it("refuses a non-GET method with 405 and an allow header", async () => {
    const response = await poolResponse(okStub().deps, request(POOL_QUERY, "POST"));

    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe("GET");
  });

  it("maps a 404 to a sentence about the address, not a stack trace", async () => {
    const response = await poolResponse(failStub(404), request(POOL_QUERY));

    expect(response.status).toBe(404);
    expect(JSON.parse(response.body).error).toContain("no pool at that address");
  });

  it("never forwards the upstream body text", async () => {
    const response = await poolResponse(failStub(500), request(POOL_QUERY));

    expect(response.body).not.toContain("upstream detail");
    expect(response.status).toBe(502);
  });
});

describe("a search read", () => {
  it("returns records beside a completeness verdict", async () => {
    const stub = okStub(searchBody());
    const response = await searchResponse(stub.deps, request(SEARCH_QUERY));
    const body = JSON.parse(response.body);

    expect(response.status).toBe(200);
    expect(body.data.records).toHaveLength(1);
    expect(body.data.completeness.status).toBe("incomplete");
  });

  it("reports incomplete rather than claiming every pool was seen", async () => {
    const stub = okStub(searchBody());
    const response = await searchResponse(stub.deps, request(SEARCH_QUERY));
    const { completeness } = JSON.parse(response.body).data;

    expect(completeness.status).toBe("incomplete");
    expect(completeness.reason).toContain("last-page marker");
  });

  it("never caches a search, because its completeness is about one moment", async () => {
    const stub = okStub(searchBody(), { cache: createMarketCache({ capacity: 10 }) });
    await searchResponse(stub.deps, request(SEARCH_QUERY));
    await searchResponse(stub.deps, request(SEARCH_QUERY));

    expect(stub.calls()).toBe(2);
  });

  it("refuses a blank query", async () => {
    const response = await searchResponse(okStub().deps, request({ ...SEARCH_QUERY, q: "  " }));

    expect(response.status).toBe(400);
  });

  it("refuses a page count past the ceiling", async () => {
    const stub = okStub(searchBody());
    const response = await searchResponse(stub.deps, request({ ...SEARCH_QUERY, pages: "50" }));

    expect(response.status).toBe(400);
    expect(stub.calls()).toBe(0);
  });
});

describe("cache behaviour", () => {
  it("serves a repeat read as cached-live, not live", async () => {
    const stub = okStub(detailBody(), { cache: createMarketCache({ capacity: 10 }) });
    await poolResponse(stub.deps, request(POOL_QUERY));
    const second = await poolResponse(stub.deps, request(POOL_QUERY));

    expect(JSON.parse(second.body).origin).toBe("cached-live");
    expect(stub.calls()).toBe(1);
  });

  it("re-measures freshness against the caller's clock on a cache hit", async () => {
    const cache = createMarketCache({ capacity: 10 });
    const first = okStub(detailBody(), { cache });
    await poolResponse(first.deps, request(POOL_QUERY));

    const later = okStub(detailBody(), { cache, now: () => "2026-12-07T13:00:00Z" });
    const second = await poolResponse(later.deps, request(POOL_QUERY));
    const { freshness } = JSON.parse(second.body).data;

    expect(freshness.status).toBe("stale");
    expect(freshness.ageMs).toBe(3_600_000);
  });

  it("labels a fresh cache hit fresh, and still not live", async () => {
    const cache = createMarketCache({ capacity: 10 });
    const stub = okStub(detailBody(), { cache });
    await poolResponse(stub.deps, request(POOL_QUERY));
    const second = await poolResponse(stub.deps, request(POOL_QUERY));
    const body = JSON.parse(second.body);

    expect(body.data.freshness.status).toBe("fresh");
    expect(body.origin).toBe("cached-live");
  });
});

describe("coalescing identical reads", () => {
  it("shares one upstream call between two identical concurrent requests", async () => {
    const stub = okStub(detailBody(), { inFlight: createInFlight() });
    const [first, second] = await Promise.all([
      poolResponse(stub.deps, request(POOL_QUERY)),
      poolResponse(stub.deps, request(POOL_QUERY)),
    ]);

    expect(stub.calls()).toBe(1);
    expect(JSON.parse(first.body).data.poolAddress).toBe(ADDRESS);
    expect(JSON.parse(second.body).data.poolAddress).toBe(ADDRESS);
  });

  it("does not remember a failure, so the pool can be retried", async () => {
    const inFlight = createInFlight();
    let attempts = 0;
    const client: ApiClient = {
      get<T>(): Promise<ApiResult<T>> {
        attempts += 1;
        return Promise.resolve({ ok: false, status: 500, error: "boom" });
      },
    };
    const deps: BridgeDeps = { createClient: () => client, now: () => NOW, inFlight };

    await poolResponse(deps, request(POOL_QUERY));
    await poolResponse(deps, request(POOL_QUERY));

    expect(attempts).toBe(2);
    expect(inFlight.size()).toBe(0);
  });
});

describe("upstreamFailure", () => {
  it("maps a spent quota to 429", () => {
    expect(upstreamFailure(new Error("searchPools: page 1 failed with status 429: slow down")).status).toBe(429);
  });

  it("maps rejected credentials to 503 without blaming the caller", () => {
    const response = upstreamFailure(new Error("x failed with status 401: unauthorized"));

    expect(response.status).toBe(503);
    expect(JSON.parse(response.body).error).not.toContain("your");
  });

  it("maps an unrecognised error to 502", () => {
    expect(upstreamFailure(new Error("socket hang up")).status).toBe(502);
  });

  it("maps the rate limiter's abort to 503, not to an upstream failure", () => {
    const quota = new Error("Quota exceeded");
    quota.name = "QuotaExceededError";

    expect(upstreamFailure(quota).status).toBe(503);
  });
});
