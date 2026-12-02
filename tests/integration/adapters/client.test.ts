import { describe, it, expect } from "vitest";

import {
  buildUrl,
  createClient,
} from "../../../adapters/coingecko/client.js";
import type { ApiClient } from "../../../adapters/coingecko/client.js";
import { createRateLimiter } from "../../../adapters/coingecko/rate-limit.js";

/**
 * The client is exercised against a stub `fetchImpl`. No network, no key, no
 * Node-specific HTTP — which is also why this runs in the `unit` tree: the thing
 * under test has no real I/O once `fetchImpl` is injected.
 */

const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
const API_KEY = "CG-test-key-value";

type Call = { readonly url: string; readonly headers: Record<string, string> };

function stubFetch(responses: readonly { readonly status: number; readonly body: string }[]) {
  const calls: Call[] = [];
  let index = 0;

  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    const next = responses[Math.min(index, responses.length - 1)]!;
    index += 1;
    return {
      status: next.status,
      text: async () => next.body,
    } as unknown as Response;
  }) as unknown as typeof fetch;

  return { impl, calls };
}

function makeClient(
  responses: readonly { readonly status: number; readonly body: string }[],
  overrides: Partial<{ maxCalls: number }> = {},
): { readonly client: ApiClient; readonly calls: Call[]; readonly slept: number[] } {
  const { impl, calls } = stubFetch(responses);
  const slept: number[] = [];
  const limiter = createRateLimiter({
    requestsPerSecond: 1_000,
    maxCalls: overrides.maxCalls ?? 100,
    now: () => 0,
    sleep: async () => undefined,
  });

  const client = createClient({
    apiKey: API_KEY,
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: impl,
    sleep: async (ms: number) => {
      slept.push(ms);
    },
  });

  return { client, calls, slept };
}

describe("successful responses", () => {
  it("returns ok with the parsed body", async () => {
    const { client } = makeClient([{ status: 200, body: '{"data":{"id":"solana"}}' }]);
    const result = await client.get<{ data: { id: string } }>("ping");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe(200);
      expect(result.data.data.id).toBe("solana");
    }
  });

  it("calls the stub exactly once", async () => {
    const { client, calls } = makeClient([{ status: 200, body: "{}" }]);
    await client.get("ping");
    expect(calls).toHaveLength(1);
  });

  it("does not sleep on a success", async () => {
    const { client, slept } = makeClient([{ status: 200, body: "{}" }]);
    await client.get("ping");
    expect(slept).toEqual([]);
  });
});

describe("client errors are not retried", () => {
  it("returns ok:false with status 401", async () => {
    const { client } = makeClient([{ status: 401, body: "unauthorized" }]);
    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("does not retry a 401", async () => {
    // A 401 will not fix itself, and a retry would spend another unit of the
    // per-minute limit for a guaranteed failure.
    const { client, calls } = makeClient([{ status: 401, body: "unauthorized" }]);
    await client.get("ping");
    expect(calls).toHaveLength(1);
  });

  it("does not retry a 404", async () => {
    const { client, calls } = makeClient([{ status: 404, body: "not found" }]);
    await client.get("pools/nope");
    expect(calls).toHaveLength(1);
  });

  it("includes the body in the error so the cause is visible", async () => {
    const { client } = makeClient([{ status: 404, body: "pool not found" }]);
    const result = await client.get("pools/nope");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("pool not found");
  });
});

describe("429 and 5xx are retried once", () => {
  it("returns ok after a 429 then a 200", async () => {
    const { client, calls } = makeClient([
      { status: 429, body: "rate limited" },
      { status: 200, body: '{"ok":true}' },
    ]);

    const result = await client.get<{ ok: boolean }>("ping");

    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("waits 2,000ms before retrying a 429", async () => {
    const { client, slept } = makeClient([
      { status: 429, body: "rate limited" },
      { status: 200, body: "{}" },
    ]);

    await client.get("ping");
    expect(slept).toEqual([2_000]);
  });

  it("returns ok:false with status 429 when the retry also fails", async () => {
    const { client, calls } = makeClient([
      { status: 429, body: "rate limited" },
      { status: 429, body: "rate limited" },
    ]);

    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(429);
    expect(calls).toHaveLength(2);
  });

  it("retries a 500 once and gives up", async () => {
    const { client, calls } = makeClient([
      { status: 500, body: "boom" },
      { status: 500, body: "boom" },
    ]);

    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(500);
    expect(calls).toHaveLength(2);
  });

  it("recovers when a 500 is followed by a 200", async () => {
    const { client, calls } = makeClient([
      { status: 503, body: "unavailable" },
      { status: 200, body: '{"ok":true}' },
    ]);

    const result = await client.get("ping");

    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("retries at most once, never twice", async () => {
    const { client, calls } = makeClient([
      { status: 500, body: "boom" },
      { status: 500, body: "boom" },
      { status: 200, body: "{}" },
    ]);

    await client.get("ping");
    expect(calls).toHaveLength(2);
  });
});

describe("the API key never leaks", () => {
  it("sends the key in the auth header", async () => {
    const { client, calls } = makeClient([{ status: 200, body: "{}" }]);
    await client.get("ping");

    expect(calls[0]!.headers["x-cg-pro-api-key"]).toBe(API_KEY);
  });

  it("does not put the key in the URL", async () => {
    const { client, calls } = makeClient([{ status: 200, body: "{}" }]);
    await client.get("ping");

    expect(calls[0]!.url).not.toContain(API_KEY);
    expect(calls[0]!.url).not.toContain("x_cg_pro_api_key");
  });

  it("strips a query-string key a caller tried to pass", async () => {
    // Coingecko documents the query-string form, which makes it the mistake a
    // caller is most likely to make. It would land in every log along the way.
    const { client, calls } = makeClient([{ status: 200, body: "{}" }]);
    await client.get("ping", { x_cg_pro_api_key: "leaked-in-url" });

    expect(calls[0]!.url).not.toContain("leaked-in-url");
  });

  it("does not leak the key through a retry either", async () => {
    const { client, calls } = makeClient([
      { status: 429, body: "slow down" },
      { status: 200, body: "{}" },
    ]);
    await client.get("ping");

    for (const call of calls) {
      expect(call.url).not.toContain(API_KEY);
      expect(call.headers["x-cg-pro-api-key"]).toBe(API_KEY);
    }
  });
});

describe("query string construction", () => {
  it("serializes params", () => {
    const url = buildUrl(BASE_URL, "/onchain/networks/solana/pools", { page: 1, limit: 50 });
    expect(url).toBe("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/pools?page=1&limit=50");
  });

  it("skips undefined values instead of writing the string 'undefined'", () => {
    const url = buildUrl(BASE_URL, "ping", { a: 1, b: undefined });
    expect(url).toBe("https://pro-api.coingecko.com/api/v3/ping?a=1");
  });

  it("serializes booleans as true/false", () => {
    const url = buildUrl(BASE_URL, "ping", { include: true, exclude: false });
    expect(url).toContain("include=true");
    expect(url).toContain("exclude=false");
  });

  it("encodes values that contain reserved characters", () => {
    const url = buildUrl(BASE_URL, "ping", { q: "a b&c" });
    expect(url).toContain("q=a+b%26c");
  });

  it("accepts a base URL without a trailing slash", () => {
    const url = buildUrl("https://pro-api.coingecko.com/api/v3", "ping", {});
    expect(url).toBe("https://pro-api.coingecko.com/api/v3/ping");
  });

  it("accepts a path with a leading slash", () => {
    const url = buildUrl(BASE_URL, "/ping", {});
    expect(url).toBe("https://pro-api.coingecko.com/api/v3/ping");
  });

  it("produces no question mark when there are no params", () => {
    expect(buildUrl(BASE_URL, "ping", {})).not.toContain("?");
  });
});

describe("a non-JSON body is reported, not guessed at", () => {
  it("returns ok:false and includes a preview of the body", async () => {
    const { client } = makeClient([{ status: 200, body: "<html>maintenance</html>" }]);
    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("not JSON");
      expect(result.error).toContain("<html>maintenance</html>");
    }
  });

  it("truncates a long body to 200 characters", async () => {
    const body = "x".repeat(500);
    const { client } = makeClient([{ status: 200, body }]);
    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const preview = result.error.replace("response was not JSON: ", "");
      expect(preview).toHaveLength(200);
    }
  });
});

describe("quota abort propagates instead of becoming an HTTP failure", () => {
  it("throws QuotaExceededError rather than returning ok:false", async () => {
    const { client } = makeClient([{ status: 200, body: "{}" }], { maxCalls: 0 });
    await expect(client.get("ping")).rejects.toThrow(/Quota exceeded/);
  });
});
