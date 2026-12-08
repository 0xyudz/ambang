import type { MarketPoolRecord } from "../../../core/types/market-data.js";

/**
 * A live record for the detail-page tests, shaped like a real bridge payload.
 *
 * Shared so a missing-field test changes one field and leaves the rest a valid
 * record: a fixture that had to be rebuilt per test would drift into shapes the
 * verifier would reject, and the test would prove the wrong thing.
 */

export const LIVE_ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

export function liveRecord(overrides: Partial<MarketPoolRecord> = {}): MarketPoolRecord {
  return {
    origin: "live",
    network: "solana",
    poolAddress: LIVE_ADDRESS,
    poolId: `solana_${LIVE_ADDRESS}`,
    name: { present: true, value: "SOL / USDC" },
    dex: { present: true, value: "raydium-clmm" },
    baseToken: { present: true, value: { address: "So111", symbol: "SOL", name: "Solana" } },
    quoteToken: { present: true, value: { address: "EPjF", symbol: "USDC", name: "USD Coin" } },
    priceUsd: { present: true, value: "61.6099094583294" },
    liquidityUsd: { present: true, value: "4786653.525" },
    volumeUsd24h: { present: true, value: "18770360.2858311" },
    fdvUsd: { present: false, reason: "not reported" },
    marketCapUsd: { present: false, reason: "not reported" },
    poolCreatedAt: { present: true, value: "2026-05-01T00:00:00Z" },
    poolFeePercentage: { present: false, reason: "pool_fee_percentage was null" },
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
        path: `/onchain/networks/solana/pools/${LIVE_ADDRESS}`,
        params: {},
        retrievedAt: "2026-12-08T10:00:00Z",
        sourceTimestamp: null,
        status: 200,
      },
    ],
    ...overrides,
  };
}
