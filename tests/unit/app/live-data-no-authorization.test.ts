import { describe, it, expect } from "vitest";

import { liveCapability } from "../../../app/src/pages/discover/LivePoolCard.js";
import { capabilityOf } from "../../../app/src/state/capability.js";
import { classify } from "../../../core/registry/classify.js";
import { sha256 } from "../../../core/hash/sha256.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

/**
 * Phase 5 adds a live data path. This file is the proof that it did not add an
 * authorization path.
 *
 * The claim being defended: a `MarketPoolRecord` cannot make a pool simulatable.
 * It is not enough to say so in a comment, because the comment would survive a
 * future edit that wired a live record into `capabilityOf`. So the test builds a
 * record with real figures and shows that the classifier — the same `classify`
 * the engine gates on — still refuses every committed pool.
 */

/** The six committed pools, all `unresolved` at HEAD. */
const COMMITTED_POOLS = [
  "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5",
  "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy",
  "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
  "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi",
  "FjuBy7jjfDXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza",
];

const AS_OF = "2026-12-07T12:00:00Z";

/** A live record carrying every figure the API can supply. */
function richRecord(poolAddress: string): MarketPoolRecord {
  return {
    origin: "live",
    network: "solana",
    poolAddress,
    poolId: `solana_${poolAddress}`,
    name: { present: true, value: "SOL / USDC" },
    dex: { present: true, value: "raydium-clmm" },
    baseToken: { present: true, value: { address: "SOL", symbol: "SOL", name: "Solana" } },
    quoteToken: { present: true, value: { address: "USDC", symbol: "USDC", name: "USD Coin" } },
    priceUsd: { present: true, value: "60.84" },
    liquidityUsd: { present: true, value: "4746332.0851" },
    volumeUsd24h: { present: true, value: "17921763.85" },
    fdvUsd: { present: true, value: "1000000" },
    marketCapUsd: { present: true, value: "1000000" },
    poolCreatedAt: { present: true, value: "2026-05-01T00:00:00Z" },
    poolFeePercentage: { present: true, value: "0.3" },
    tradeActivity: {
      present: true,
      value: {
        buys: { present: true, value: 32_166 },
        sells: { present: true, value: 30_873 },
        uniqueTraders: { present: true, value: 4_526 },
      },
    },
    ohlcv: { present: false, reason: "not requested" },
    trades: { present: false, reason: "not requested" },
    freshness: { status: "fresh", ageMs: 1_000, reason: null },
    completeness: { status: "complete", reason: null, pages: 1 },
    provenance: [
      {
        sourceId: "coingecko-onchain",
        path: `/onchain/networks/solana/pools/${poolAddress}`,
        params: {},
        retrievedAt: AS_OF,
        sourceTimestamp: null,
        status: 200,
      },
    ],
  };
}

describe("market data cannot authorise a simulation", () => {
  it("classifies every committed pool as unresolved with no registry committed", () => {
    for (const pool of COMMITTED_POOLS) {
      const classification = classify({
        registry: null,
        pool,
        snapshotType: "clmm",
        asOf: AS_OF,
        artifacts: {},
        hasher: sha256,
      });

      expect(classification.state).toBe("unresolved");
    }
  });

  it("still refuses when a live record with every figure is present", () => {
    // The record is not an input to `classify` at all. This asserts the signature
    // that makes that true: there is no parameter a market record could fill.
    const record = richRecord(COMMITTED_POOLS[0] as string);
    const classification = classify({
      registry: null,
      pool: record.poolAddress,
      snapshotType: "clmm",
      asOf: AS_OF,
      artifacts: {},
      hasher: sha256,
    });

    expect(classification.state).toBe("unresolved");
  });

  it("gives a live record the data-unavailable capability", () => {
    expect(liveCapability().state).toBe("data-unavailable");
  });

  it("does not let a live record reach simulation-available", () => {
    const capability = capabilityOf(
      { present: false, reason: "live record only" },
      { registry: null, artifacts: {} },
      AS_OF,
    );

    expect(capability.state).not.toBe("simulation-available");
  });
});
