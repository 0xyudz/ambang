import { describe, it, expect } from "vitest";

import { createMarketCache, entryFreshness, readCached } from "../../../adapters/coingecko/market-cache.js";
import type { CacheEntry } from "../../../adapters/coingecko/market-cache.js";
import { mayClaimLive } from "../../../core/market/origin.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

const AT = "2026-12-07T12:00:00Z";

function plus(minutes: number): string {
  return new Date(Date.parse(AT) + minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** A minimal record; the cache cares only about `origin` and `freshness`. */
function record(origin: MarketPoolRecord["origin"] = "live"): MarketPoolRecord {
  return {
    origin,
    network: "solana",
    poolAddress: "pool-address",
    poolId: null,
    name: { present: true, value: "SOL / USDC" },
    dex: { present: true, value: "orca" },
    baseToken: { present: false, reason: "not requested" },
    quoteToken: { present: false, reason: "not requested" },
    priceUsd: { present: true, value: "60.84" },
    liquidityUsd: { present: false, reason: "not reported" },
    volumeUsd24h: { present: false, reason: "not reported" },
    fdvUsd: { present: false, reason: "not reported" },
    marketCapUsd: { present: false, reason: "not reported" },
    poolCreatedAt: { present: false, reason: "not reported" },
    poolFeePercentage: { present: false, reason: "null upstream" },
    tradeActivity: { present: false, reason: "not reported" },
    ohlcv: { present: false, reason: "not requested" },
    trades: { present: false, reason: "not requested" },
    freshness: { status: "fresh", ageMs: 0, reason: null },
    completeness: { status: "complete", reason: null, pages: 1 },
    provenance: [],
  };
}

function entry(origin: MarketPoolRecord["origin"] = "live"): CacheEntry {
  return { record: record(origin), retrievedAt: AT };
}

describe("a cache hit is never presented as live", () => {
  it("relabels a live record as cached-live on the way out", () => {
    const cached = readCached(entry("live"), AT);

    expect(cached.origin).toBe("cached-live");
    expect(cached.origin).not.toBe("live");
  });

  it("refuses to let the relabelled record claim the word live", () => {
    const cached = readCached(entry("live"), AT);
    expect(mayClaimLive(cached.origin)).toBe(false);
  });

  it("relabels regardless of what the stored record claimed", () => {
    const cached = readCached(entry("committed-snapshot"), AT);
    expect(cached.origin).toBe("cached-live");
  });

  it("keeps the stored figures untouched", () => {
    const cached = readCached(entry("live"), AT);
    expect(cached.priceUsd).toEqual({ present: true, value: "60.84" });
  });
});

describe("freshness is re-measured against the caller's clock", () => {
  it("reports fresh immediately after storing", () => {
    expect(readCached(entry("live"), AT).freshness.status).toBe("fresh");
  });

  it("reports stale an hour later, even though it was fresh when stored", () => {
    const cached = readCached(entry("live"), plus(60));

    expect(cached.freshness.status).toBe("stale");
    expect(cached.freshness.ageMs).toBe(3_600_000);
  });

  it("honours a caller-supplied window", () => {
    const cached = readCached(entry("live"), plus(2), 60_000);
    expect(cached.freshness.status).toBe("stale");
  });

  it("reports unknown rather than stale for an unparseable retrieval time", () => {
    const freshness = entryFreshness({ record: record(), retrievedAt: "not-a-date" }, AT);

    expect(freshness.status).toBe("unknown");
    expect(freshness.ageMs).toBeNull();
  });
});

describe("the cache is bounded and evicts the oldest", () => {
  it("holds at most `capacity` entries", () => {
    const cache = createMarketCache({ capacity: 2 });
    cache.put("a", entry());
    cache.put("b", entry());
    cache.put("c", entry());

    expect(cache.size()).toBe(2);
    expect(cache.keys()).toEqual(["b", "c"]);
  });

  it("returns null for a key it does not hold", () => {
    expect(createMarketCache({ capacity: 1 }).get("missing")).toBeNull();
  });

  it("returns the stored entry for a key it holds", () => {
    const cache = createMarketCache({ capacity: 1 });
    cache.put("a", entry());
    expect(cache.get("a")?.retrievedAt).toBe(AT);
  });

  it("refreshes recency on read, so a hot key is not evicted first", () => {
    const cache = createMarketCache({ capacity: 2 });
    cache.put("a", entry());
    cache.put("b", entry());
    cache.get("a");
    cache.put("c", entry());

    expect(cache.keys()).toEqual(["a", "c"]);
  });
});
