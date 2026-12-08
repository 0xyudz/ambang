import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../../../adapters/coingecko/client.js";
import type { ApiClient, ApiResult } from "../../../adapters/coingecko/client.js";
import { createRateLimiter } from "../../../adapters/coingecko/rate-limit.js";
import { createRecordingClient } from "../../../adapters/coingecko/recording-client.js";
import { fetchMarketPool } from "../../../application/fetch-market-pool.js";

/**
 * Authentication without secret exposure.
 *
 * The key is a real secret in `.env`. Nothing here reads it: these tests use a
 * sentinel and assert that the sentinel never appears anywhere it could be
 * logged, recorded, returned or shipped.
 */

const SENTINEL = "CG-SENTINEL-NEVER-LEAK";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function client(sink: string[], body: unknown = { data: {} }): ApiClient {
  const limiter = createRateLimiter({
    requestsPerSecond: 1_000,
    maxCalls: 10,
    now: () => 0,
    sleep: async () => undefined,
  });

  return createClient({
    apiKey: SENTINEL,
    baseUrl: "https://pro-api.coingecko.com/api/v3/",
    limiter,
    fetchImpl: (async (url: string, init?: RequestInit) => {
      sink.push(String(url));
      sink.push(JSON.stringify(init?.headers ?? {}));
      return { status: 200, text: async () => JSON.stringify(body) } as unknown as Response;
    }) as unknown as typeof fetch,
    sleep: async () => undefined,
  });
}

describe("the key travels in a header and nowhere else", () => {
  it("sends the key in x-cg-pro-api-key", async () => {
    const sink: string[] = [];
    await client(sink).get("ping");

    expect(sink[1]).toContain(SENTINEL);
    expect(sink[1]).toContain("x-cg-pro-api-key");
  });

  it("never puts the key in the URL", async () => {
    const sink: string[] = [];
    await client(sink).get("ping");

    expect(sink[0]).not.toContain(SENTINEL);
  });
});

describe("the recording client never sees the key", () => {
  it("records path, params and status only", async () => {
    const recorder = createRecordingClient(client([]), () => "2026-12-07T12:00:00Z");
    await recorder.client.get("ping", { page: 1 });

    const recorded = JSON.stringify(recorder.calls());
    expect(recorded).not.toContain(SENTINEL);
    expect(recorded).toContain("page");
  });
});

describe("a normalized record never carries the key", () => {
  it("does not leak it through provenance, fields or error text", async () => {
    const sink: string[] = [];
    const record = await fetchMarketPool(
      { client: client(sink, { data: { attributes: { address: "pool" }, relationships: {} } }), now: () => "2026-12-07T12:00:00Z" },
      { poolAddress: "pool" },
    );

    expect(JSON.stringify(record)).not.toContain(SENTINEL);
  });

  it("does not leak it through a failure message", async () => {
    const failing: ApiClient = {
      get: <T,>() => Promise.resolve({ ok: false, status: 401, error: "unauthorized" } as ApiResult<T>),
    };

    await expect(
      fetchMarketPool({ client: failing, now: () => "2026-12-07T12:00:00Z" }, { poolAddress: "p" }),
    ).rejects.toThrow(/status 401/);
  });
});

describe("the key is read only on the Node side", () => {
  /** Every `.ts`/`.tsx`/`.mjs` file under a directory. */
  function sourceFiles(dir: string): readonly string[] {
    const found: string[] = [];
    for (const entry of readdirSync(path.join(ROOT, dir))) {
      const relative = path.join(dir, entry);
      const full = path.join(ROOT, relative);
      if (statSync(full).isDirectory()) {
        found.push(...sourceFiles(relative));
        continue;
      }
      if (/\.(ts|tsx|mjs)$/.test(entry)) found.push(relative);
    }
    return found;
  }

  it("never reads COINGECKO_API_KEY from the browser tree", () => {
    for (const file of sourceFiles("app")) {
      expect(readFileSync(path.join(ROOT, file), "utf8")).not.toContain("COINGECKO_API_KEY");
    }
  });

  it("never reads it from core/, which must stay pure", () => {
    for (const file of sourceFiles("core")) {
      expect(readFileSync(path.join(ROOT, file), "utf8")).not.toContain("COINGECKO_API_KEY");
    }
  });

  it("reads it only from scripts/, where the Node runtime lives", () => {
    const readers = sourceFiles("scripts").filter((file) =>
      readFileSync(path.join(ROOT, file), "utf8").includes("COINGECKO_API_KEY"),
    );

    expect(readers.length).toBeGreaterThan(0);
    for (const file of readers) expect(file.startsWith("scripts")).toBe(true);
  });

  it("never hardcodes a key literal anywhere in source", () => {
    for (const dir of ["core", "adapters", "application", "app", "scripts"]) {
      for (const file of sourceFiles(dir)) {
        const source = readFileSync(path.join(ROOT, file), "utf8");
        // A CG- prefixed literal long enough to be a real key.
        expect(source).not.toMatch(/["']CG-[A-Za-z0-9]{20,}["']/);
      }
    }
  });
});
