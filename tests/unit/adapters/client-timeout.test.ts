import { describe, it, expect } from "vitest";

import { createClient } from "../../../adapters/coingecko/client.js";
import type { ApiClient } from "../../../adapters/coingecko/client.js";
import { createRateLimiter } from "../../../adapters/coingecko/rate-limit.js";

/**
 * Timeout and failure-classification behaviour, exercised through a stub
 * `fetchImpl`. No network, no key beyond a literal that never leaves the test.
 */

const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
const API_KEY = "CG-test-key-value";

type Stub = (url: string, init?: RequestInit) => Promise<Response>;

function makeClient(stub: Stub, timeoutMs?: number): { readonly client: ApiClient; readonly slept: number[] } {
  const slept: number[] = [];
  const limiter = createRateLimiter({
    requestsPerSecond: 1_000,
    maxCalls: 100,
    now: () => 0,
    sleep: async () => undefined,
  });

  const client = createClient({
    apiKey: API_KEY,
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: stub as unknown as typeof fetch,
    sleep: async (ms: number) => {
      slept.push(ms);
    },
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });

  return { client, slept };
}

/** A fetch that never resolves on its own, and only rejects when aborted. */
const hanging: Stub = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("The operation was aborted.", "AbortError"));
    });
  });

describe("a request deadline is reported as a timeout", () => {
  it("classifies an expired deadline as timeout, not as a network fault", async () => {
    const { client } = makeClient(hanging, 10);
    const result = await client.get("ping");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorKind).toBe("timeout");
      expect(result.error).toContain("timed out");
    }
  });

  it("passes a signal to fetch when a deadline is configured", async () => {
    let sawSignal = false;
    const stub: Stub = async () => {
      sawSignal = true;
      return { status: 200, text: async () => "{}" } as unknown as Response;
    };

    await makeClient(stub, 5_000).client.get("ping");
    expect(sawSignal).toBe(true);
  });

  it("omits the signal entirely when no deadline is configured", async () => {
    let signal: AbortSignal | undefined | null = null;
    const stub: Stub = async (_url, init) => {
      signal = init?.signal;
      return { status: 200, text: async () => "{}" } as unknown as Response;
    };

    await makeClient(stub).client.get("ping");
    expect(signal).toBeUndefined();
  });

  it("retries a timeout once, because a deadline says nothing about the next attempt", async () => {
    let calls = 0;
    const stub: Stub = async (_url, init) => {
      calls += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    };

    const { client } = makeClient(stub, 5);
    const result = await client.get("ping");

    expect(calls).toBe(2);
    expect(result.ok).toBe(false);
  });
});

describe("failures carry a kind a caller can act on", () => {
  it("classifies a dropped connection as network", async () => {
    const stub: Stub = async () => {
      throw new Error("ECONNREFUSED");
    };

    const result = await makeClient(stub).client.get("ping");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errorKind).toBe("network");
  });

  it("classifies a 404 as http", async () => {
    const stub: Stub = async () =>
      ({ status: 404, text: async () => '{"status":{"error_message":"Not found"}}' }) as unknown as Response;

    const result = await makeClient(stub).client.get("ping");
    if (!result.ok) expect(result.errorKind).toBe("http");
  });

  it("classifies a non-JSON 200 as not-json", async () => {
    const stub: Stub = async () =>
      ({ status: 200, text: async () => "<html>maintenance</html>" }) as unknown as Response;

    const result = await makeClient(stub).client.get("ping");
    if (!result.ok) expect(result.errorKind).toBe("not-json");
  });

  it("keeps the four kinds distinct", async () => {
    const kinds = new Set<string>();

    const dropped = await makeClient(async () => {
      throw new Error("boom");
    }).client.get("ping");
    const notFound = await makeClient(async () => ({ status: 404, text: async () => "" }) as unknown as Response).client.get("ping");
    const html = await makeClient(async () => ({ status: 200, text: async () => "<html>" }) as unknown as Response).client.get("ping");

    for (const result of [dropped, notFound, html]) {
      if (!result.ok && result.errorKind !== undefined) kinds.add(result.errorKind);
    }

    expect(kinds).toEqual(new Set(["network", "http", "not-json"]));
  });
});

describe("retry-after is honoured when the server sends one", () => {
  it("waits the server's hint instead of the default 2,000ms", async () => {
    let calls = 0;
    const stub: Stub = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 429,
          headers: { get: (name: string) => (name === "retry-after" ? "7" : null) },
          text: async () => "slow down",
        } as unknown as Response;
      }
      return { status: 200, text: async () => "{}" } as unknown as Response;
    };

    const { client, slept } = makeClient(stub);
    await client.get("ping");

    expect(slept).toEqual([7_000]);
  });

  it("falls back to the default delay when the header is absent", async () => {
    // Measured live: the Analyst plan sends no retry-after header at all.
    let calls = 0;
    const stub: Stub = async () => {
      calls += 1;
      return calls === 1
        ? ({ status: 429, text: async () => "slow down" } as unknown as Response)
        : ({ status: 200, text: async () => "{}" } as unknown as Response);
    };

    const { client, slept } = makeClient(stub);
    await client.get("ping");

    expect(slept).toEqual([2_000]);
  });

  it("ignores a nonsensical retry-after rather than retrying immediately", async () => {
    let calls = 0;
    const stub: Stub = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 429,
          headers: { get: () => "not-a-number-or-date" },
          text: async () => "slow",
        } as unknown as Response;
      }
      return { status: 200, text: async () => "{}" } as unknown as Response;
    };

    const { client, slept } = makeClient(stub);
    await client.get("ping");

    expect(slept).toEqual([2_000]);
  });

  it("survives a stub with no headers object", async () => {
    let calls = 0;
    const stub: Stub = async () => {
      calls += 1;
      return calls === 1
        ? ({ status: 429, text: async () => "slow" } as unknown as Response)
        : ({ status: 200, text: async () => "{}" } as unknown as Response);
    };

    const { client } = makeClient(stub);
    await expect(client.get("ping")).resolves.toMatchObject({ ok: true });
  });
});
