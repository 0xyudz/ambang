import { describe, it, expect } from "vitest";

import { createClient } from "../../../adapters/coingecko/client.js";
import type { ApiClient } from "../../../adapters/coingecko/client.js";
import { QuotaExceededError, createRateLimiter } from "../../../adapters/coingecko/rate-limit.js";

/**
 * Rate-limit behaviour through the live path.
 *
 * Two limits protect different failures: the per-second window protects the
 * per-minute limit, and `maxCalls` protects the monthly quota. A market-data
 * foundation that ignored either would be the easiest way to burn a hackathon
 * key in an afternoon.
 */

function makeClient(
  limiter: ReturnType<typeof createRateLimiter>,
  status = 200,
): { readonly client: ApiClient; readonly calls: () => number } {
  let count = 0;

  const client = createClient({
    apiKey: "CG-test",
    baseUrl: "https://pro-api.coingecko.com/api/v3/",
    limiter,
    fetchImpl: (async () => {
      count += 1;
      return { status, text: async () => "{}" } as unknown as Response;
    }) as unknown as typeof fetch,
    sleep: async () => undefined,
  });

  return { client, calls: () => count };
}

describe("the per-run call ceiling stops the run", () => {
  it("throws QuotaExceededError instead of making one more request", async () => {
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 2,
      now: () => 0,
      sleep: async () => undefined,
    });
    const { client, calls } = makeClient(limiter);

    await client.get("a");
    await client.get("b");
    await expect(client.get("c")).rejects.toBeInstanceOf(QuotaExceededError);
    expect(calls()).toBe(2);
  });

  it("does not let a retry exceed the ceiling either", async () => {
    // A 429 triggers one retry, which is a second take() from the limiter.
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 1,
      now: () => 0,
      sleep: async () => undefined,
    });
    const { client } = makeClient(limiter, 429);

    await expect(client.get("a")).rejects.toBeInstanceOf(QuotaExceededError);
  });
});

describe("the per-second window paces requests", () => {
  it("sleeps rather than issuing more than the window allows", async () => {
    let clock = 0;
    const slept: number[] = [];

    const limiter = createRateLimiter({
      requestsPerSecond: 2,
      maxCalls: 100,
      now: () => clock,
      sleep: async (ms: number) => {
        slept.push(ms);
        clock += ms;
      },
    });
    const { client } = makeClient(limiter);

    await client.get("a");
    await client.get("b");
    await client.get("c");

    expect(slept.length).toBeGreaterThan(0);
    expect(slept.every((ms) => ms > 0)).toBe(true);
  });
});

describe("a failed request still consumes rate-limit budget", () => {
  it("counts a 404 against the window, because the API counts it too", async () => {
    // Coingecko charges rate-limit budget for every request, including 4xx and
    // 5xx, so a retry storm is paid for whether or not it succeeds.
    const limiter = createRateLimiter({
      requestsPerSecond: 1_000,
      maxCalls: 100,
      now: () => 0,
      sleep: async () => undefined,
    });
    const { client, calls } = makeClient(limiter, 404);

    await client.get("a");
    expect(calls()).toBe(1);
  });
});
