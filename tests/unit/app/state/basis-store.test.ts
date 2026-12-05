import { describe, it, expect, vi, afterEach } from "vitest";

/**
 * The two stores' promises, each tested against a stubbed `fetch`:
 *
 *   1. A missing file is a value, not a failure. A fresh clone has no basis scans, and
 *      "no measurement was taken" is a different statement from "the basis is zero".
 *   2. A file that exists but does not parse **is** a failure. A silent `null` would hide
 *      a committed file that is wrong.
 *   3. A pool address resolves to its catalogue row by exact match only. A near-match
 *      would attach another pool's asset to this position.
 *
 * `vi.resetModules()` before each import is deliberate: both stores cache at module
 * scope, so a second test reusing the module would assert against the first test's data.
 */

const INDEX_URL = "/data/basis/index.json";
const POOL = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const OTHER_POOL = "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza";

async function load(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  });

  vi.resetModules();
  const indexStore = await import("../../../../app/src/state/basis-index-store.js");
  const scanStore = await import("../../../../app/src/state/basis-store.js");
  return { indexStore, scanStore, calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pool: POOL,
    tokenMint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
    coinId: "micron-technology-backpack-securities",
    rwaId: "micron-technology",
    fetchedAt: "2026-12-05T02:38:07.063Z",
    ...overrides,
  };
}

function scan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    rwaId: "micron-technology",
    rwaName: "Micron Technology",
    rwaAssetType: "stock",
    fetchedAt: "2026-12-05T02:38:07.063Z",
    minLiquidityUsd: 100_000,
    truncated: false,
    quotes: [
      {
        coinId: "micron-technology-backpack-securities",
        symbol: "mu",
        name: "Micron Technology (Backpack Securities)",
        issuerId: "backpack-securities-ecosystem",
        issuerName: "Backpack Securities",
        priceUsd: 716.27,
        volumeUsd: 8_065_956,
        mint: "MUxEsUKSMACyw5fZf68wxf5FLnZVhtU9CwH8uNNGay1",
      },
    ],
    skipped: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("basisEntryForPool", () => {
  it("finds the catalogue row for a recorded pool", async () => {
    const { indexStore } = await load(() => json([entry()]));

    const found = await indexStore.basisEntryForPool(POOL);

    expect(found?.rwaId).toBe("micron-technology");
  });

  it("returns null for a pool that was never scanned", async () => {
    const { indexStore } = await load(() => json([entry()]));

    expect(await indexStore.basisEntryForPool(OTHER_POOL)).toBeNull();
  });

  it("matches the address exactly, with no fuzzy fallback", async () => {
    // A prefix match would attach this pool's asset to another pool's position.
    const { indexStore } = await load(() => json([entry()]));

    expect(await indexStore.basisEntryForPool(POOL.slice(0, 20))).toBeNull();
  });

  it("treats a missing catalogue as an empty catalogue, not an error", async () => {
    const { indexStore } = await load(() => new Response("", { status: 404 }));

    expect(await indexStore.basisEntryForPool(POOL)).toBeNull();
  });

  it("rejects a catalogue that exists but is not an array", async () => {
    const { indexStore } = await load(() => json({ rows: [] }));

    await expect(indexStore.basisEntryForPool(POOL)).rejects.toThrow(/not an array/);
  });

  it("names the bad row when a catalogue entry is malformed", async () => {
    const { indexStore } = await load(() => json([entry({ rwaId: "" })]));

    await expect(indexStore.basisEntryForPool(POOL)).rejects.toThrow(/entry 0/);
  });

  it("reads the catalogue once per page load", async () => {
    const { indexStore, calls } = await load(() => json([entry()]));

    await indexStore.basisEntryForPool(POOL);
    await indexStore.basisEntryForPool(POOL);

    expect(calls.filter((url) => url === INDEX_URL)).toHaveLength(1);
  });
});

describe("loadBasisScan", () => {
  it("reads a recorded scan for an asset", async () => {
    const { scanStore } = await load(() => json(scan()));

    const found = await scanStore.loadBasisScan("micron-technology");

    expect(found?.quotes).toHaveLength(1);
    expect(found?.minLiquidityUsd).toBe(100_000);
  });

  it("requests the file the asset id names", async () => {
    const { scanStore, calls } = await load(() => json(scan()));

    await scanStore.loadBasisScan("sk-hynix");

    expect(calls).toContain("/data/basis/sk-hynix.json");
  });

  it("returns null when no scan was recorded, rather than throwing", async () => {
    const { scanStore } = await load(() => new Response("", { status: 404 }));

    expect(await scanStore.loadBasisScan("solana")).toBeNull();
  });

  it("throws on a server error, because that is not an absent measurement", async () => {
    const { scanStore } = await load(() => new Response("", { status: 500 }));

    await expect(scanStore.loadBasisScan("micron-technology")).rejects.toThrow(/HTTP 500/);
  });

  it("rejects a file that is not a complete scan", async () => {
    const { scanStore } = await load(() => json(scan({ minLiquidityUsd: undefined })));

    await expect(scanStore.loadBasisScan("micron-technology")).rejects.toThrow(/complete Ambang/);
  });

  it("caches per asset, so a re-render does not re-fetch", async () => {
    const { scanStore, calls } = await load(() => json(scan()));

    await scanStore.loadBasisScan("micron-technology");
    await scanStore.loadBasisScan("micron-technology");

    expect(calls).toHaveLength(1);
  });

  it("evicts a rejected fetch, so a transient failure can be retried", async () => {
    let attempt = 0;
    const { scanStore } = await load(() => {
      attempt += 1;
      return attempt === 1 ? new Response("", { status: 500 }) : json(scan());
    });

    await expect(scanStore.loadBasisScan("micron-technology")).rejects.toThrow();
    const retried = await scanStore.loadBasisScan("micron-technology");

    expect(retried).not.toBeNull();
  });
});
