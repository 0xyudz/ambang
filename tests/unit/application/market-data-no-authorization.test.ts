import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fetchMarketPool } from "../../../application/fetch-market-pool.js";
import { searchMarketPools } from "../../../application/search-market-pools.js";
import type { ApiClient } from "../../../adapters/coingecko/client.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";
import { createMarketCache, readCached } from "../../../adapters/coingecko/market-cache.js";

/**
 * The Phase 4 invariant: market data cannot authorize anything.
 *
 * ## Why this is a test and not a code comment
 *
 * The risk Phase 4 introduces is subtle. Before it, nothing in the repository
 * could describe a pool except a committed snapshot, and a committed snapshot is
 * what `classify` reads. A live market record is a new, richly detailed object
 * about a pool — price, liquidity, volume, trades, DEX — and the tempting next
 * step is to let it stand in for evidence. If any of that reached the registry,
 * a pool could become simulatable on the strength of a price feed.
 *
 * So this file asserts the separation from both ends: structurally (a market
 * record has no field that could be read as an authorization) and behaviourally
 * (producing one changes no classification).
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const NOW = "2026-12-07T12:00:00Z";

function liveRecord(): Promise<MarketPoolRecord> {
  const client: ApiClient = {
    get: <T,>() =>
      Promise.resolve({
        ok: true,
        status: 200,
        data: {
          data: {
            id: "solana_pool",
            attributes: {
              address: "pool",
              name: "SOL / USDC",
              base_token_price_usd: "60",
              reserve_in_usd: "1000",
              volume_usd: { h24: "10" },
              transactions: { h24: { buys: 1, sells: 1, unique_traders: 1 } },
              pool_fee_percentage: "0.04",
            },
            relationships: { dex: { data: { id: "raydium-clmm" } } },
          },
          included: [],
        } as T,
      }),
  };

  return fetchMarketPool({ client, now: () => NOW }, { poolAddress: "pool" });
}

describe("a market record carries no authorization", () => {
  it("has no field naming a mechanism, family or authorization", async () => {
    const record = await liveRecord();
    const keys = Object.keys(record).join(",");

    for (const forbidden of ["mechanism", "family", "authorization", "classification", "tickSpacing", "binStep"]) {
      expect(keys).not.toContain(forbidden);
    }
  });

  it("has no field a Standard S rule could read as evidence", async () => {
    const record = await liveRecord();
    const serialized = JSON.stringify(record);

    for (const forbidden of ["programId", "discriminator", "tickSpacing", "binStep", "accountLayout"]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("carries the fee as an observation, not as a resolved tier", async () => {
    // `poolFeePercentage` is a raw upstream figure. `FeeTier` — the thing the
    // engine reads — has a `source` and a `value`, and is not derivable here.
    const record = await liveRecord();

    expect(record.poolFeePercentage.present).toBe(true);
    expect(record).not.toHaveProperty("feeTier");
  });
});

describe("producing market data changes no classification", () => {
  /** The specifiers a source actually imports, not every substring it contains. */
  function importSpecifiers(source: string): readonly string[] {
    return [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1] ?? "");
  }

  it("imports neither the pool classifier nor the simulation path", () => {
    for (const file of [
      "application/fetch-market-pool.ts",
      "application/search-market-pools.ts",
      "application/market-provenance.ts",
    ]) {
      const specifiers = importSpecifiers(readFileSync(path.join(ROOT, file), "utf8"));

      for (const specifier of specifiers) {
        // `classifyFreshness` lives in core/market, which is not the registry.
        expect(specifier).not.toContain("core/registry/");
        expect(specifier).not.toContain("run-simulation");
        expect(specifier).not.toContain("build-receipt");
      }
    }
  });

  it("does not write a snapshot, so it cannot manufacture committed evidence", () => {
    const source = readFileSync(path.join(ROOT, "application/fetch-market-pool.ts"), "utf8");

    expect(source).not.toContain("buildSnapshot");
    expect(source).not.toContain("writeSnapshot");
  });

  it("cannot mint a receipt: the issuance sites are still exactly two", () => {
    const rules = readFileSync(path.join(ROOT, "scripts/lib/no-bypass-rules.mjs"), "utf8");
    const match = /ISSUANCE_SITES = \[([\s\S]*?)\];/.exec(rules);

    expect(match).not.toBeNull();
    const sites = (match?.[1] ?? "").match(/"[^"]+"/g) ?? [];
    expect(sites).toHaveLength(2);
    expect(sites.join(",")).not.toContain("market");
  });
});

describe("a cached record is not live and says so", () => {
  it("cannot be presented as live after a cache round-trip", async () => {
    const record = await liveRecord();
    const cache = createMarketCache({ capacity: 4 });
    cache.put("solana:pool", { record, retrievedAt: NOW });

    const cached = cache.get("solana:pool");
    expect(cached).not.toBeNull();
    if (cached === null) throw new Error("expected a cache hit");

    const relabelled = readCached(cached, "2026-12-07T13:00:00Z");
    expect(relabelled.origin).toBe("cached-live");
    expect(relabelled.freshness.status).toBe("stale");
  });
});

describe("the six unresolved pools stay unresolved", () => {
  const REGISTRY = path.join(ROOT, "data/registry/registry.json");

  it("leaves the committed registry absent, as P-1 records it", () => {
    // There is no registry in this repository (Phase 3.12 §10.5, P-1). Every
    // committed pool therefore refuses at R01. This phase does not create one:
    // market metadata cannot establish a mechanism, so a registry written from
    // it would be fabricated evidence.
    expect(existsSync(REGISTRY)).toBe(false);
  });

  it("does not create a registry from the market-data path", async () => {
    await liveRecord();
    expect(existsSync(REGISTRY)).toBe(false);
  });

  it("does not create any evidence artifact directory", async () => {
    await liveRecord();
    expect(existsSync(path.join(ROOT, "data/registry"))).toBe(false);
  });
});

describe("the browser bundle still cannot reach the adapter", () => {
  it("keeps the app-no-coingecko guard in place", () => {
    const guards = readFileSync(path.join(ROOT, "scripts/lib/guard-cases.mjs"), "utf8");
    expect(guards).toContain("app-no-coingecko");
  });

  it("keeps the architecture rule that forbids the import", () => {
    const rules = readFileSync(path.join(ROOT, "scripts/lib/arch-rules.mjs"), "utf8");
    expect(rules).toContain("adapters\\/coingecko");
  });

  it("never reads the key outside scripts/", () => {
    // `process.env.COINGECKO_API_KEY` must not appear in application/ or core/.
    for (const file of ["application/fetch-market-pool.ts", "application/search-market-pools.ts"]) {
      const source = readFileSync(path.join(ROOT, file), "utf8");
      expect(source).not.toContain("COINGECKO_API_KEY");
      expect(source).not.toContain("process.env");
    }
  });
});

describe("search keeps the same separation", () => {
  it("returns no classification alongside its records", async () => {
    const client: ApiClient = {
      get: <T,>() => Promise.resolve({ ok: true, status: 200, data: { data: [] } as T }),
    };

    const result = await searchMarketPools({ client, now: () => NOW }, { query: "x", maxPages: 1 });
    expect(Object.keys(result).sort()).toEqual(["completeness", "records"]);
  });
});
