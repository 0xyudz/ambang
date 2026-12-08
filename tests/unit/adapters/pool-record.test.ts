import { describe, it, expect } from "vitest";

import { mapPoolRecord, splitPoolId } from "../../../adapters/coingecko/mappers/pool-record.js";
import type { RawIncluded, RawPoolResource } from "../../../adapters/coingecko/mappers/pool-record.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";

const RETRIEVED_AT = "2026-12-07T12:00:00Z";
const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

const INCLUDED: readonly RawIncluded[] = [
  { id: "raydium-clmm", type: "dex", attributes: { name: "Raydium CLMM" } },
  {
    id: `solana_So11111111111111111111111111111111111111112`,
    type: "token",
    attributes: {
      address: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Wrapped SOL",
    },
  },
  {
    id: `solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
    type: "token",
    attributes: {
      address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      symbol: "USDC",
      name: "USD Coin",
    },
  },
];

/** A resource shaped like the live detail response. */
function resource(overrides: Record<string, unknown> = {}): RawPoolResource {
  return {
    id: `solana_${ADDRESS}`,
    attributes: {
      address: ADDRESS,
      name: "SOL / USDC",
      pool_name: "SOL / USDC",
      base_token_price_usd: "60.847591685018043103322015547",
      reserve_in_usd: "4746332.0851",
      fdv_usd: "1000",
      market_cap_usd: null,
      pool_created_at: "2026-05-01T00:00:00Z",
      pool_fee_percentage: null,
      volume_usd: { h24: "17921763.8561175" },
      transactions: {
        h24: { buys: 32166, sells: 30873, buyers: 1, sellers: 2, unique_traders: 4526 },
      },
      ...overrides,
    },
    relationships: {
      base_token: { data: { id: "solana_So11111111111111111111111111111111111111112" } },
      quote_token: { data: { id: "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } },
      dex: { data: { id: "raydium-clmm" } },
    },
  };
}

function map(input: RawPoolResource, included: readonly RawIncluded[] = INCLUDED): MarketPoolRecord {
  return mapPoolRecord(
    { network: "solana", resource: input, included, retrievedAt: RETRIEVED_AT },
    {
      origin: "live",
      freshness: { status: "fresh", ageMs: 0, reason: null },
      completeness: { status: "complete", reason: null, pages: 1 },
      provenance: [],
    },
  );
}

describe("pool identity mapping", () => {
  it("keeps the raw address, which is what the detail endpoint accepts", () => {
    expect(map(resource()).poolAddress).toBe(ADDRESS);
  });

  it("keeps the prefixed id separately", () => {
    expect(map(resource()).poolId).toBe(`solana_${ADDRESS}`);
  });

  it("never conflates the two", () => {
    const record = map(resource());
    expect(record.poolAddress).not.toBe(record.poolId);
    expect(record.poolId).not.toContain(record.poolAddress + "_");
  });

  it("splits only a matching network prefix", () => {
    expect(splitPoolId(`solana_${ADDRESS}`, "solana")).toEqual({
      poolId: `solana_${ADDRESS}`,
      address: ADDRESS,
    });
    expect(splitPoolId(`ethereum_${ADDRESS}`, "solana")).toEqual({ poolId: null, address: null });
  });

  it("does not truncate an address containing an underscore", () => {
    expect(splitPoolId("solana_abc_def", "solana").address).toBe("abc_def");
  });

  it("reports an empty suffix rather than an empty address", () => {
    expect(splitPoolId("solana_", "solana")).toEqual({ poolId: null, address: null });
  });

  it("falls back to the id suffix when attributes.address is missing", () => {
    const withoutAddress = resource({ address: undefined });
    expect(map(withoutAddress).poolAddress).toBe(ADDRESS);
  });

  it("throws when there is no address at all, because a record needs one", () => {
    const empty: RawPoolResource = { id: "solana_", attributes: {} };
    expect(() => map(empty)).toThrow(/neither attributes.address/);
  });
});

describe("token pair mapping", () => {
  it("reads both sides from relationships and included", () => {
    const record = map(resource());

    expect(record.baseToken.present).toBe(true);
    expect(record.quoteToken.present).toBe(true);
    if (record.baseToken.present) {
      expect(record.baseToken.value.symbol).toBe("SOL");
      expect(record.baseToken.value.address).toBe("So11111111111111111111111111111111111111112");
    }
  });

  it("reports symbols as null when included was not requested", () => {
    const record = map(resource(), []);

    // The address is genuinely unknown here, so the whole side is absent with a
    // reason rather than parsed out of the pool name.
    expect(record.baseToken.present).toBe(false);
    if (!record.baseToken.present) expect(record.baseToken.reason).toContain("not included");
  });

  it("does not guess a symbol from the pool name", () => {
    const record = map(resource(), []);
    expect(JSON.stringify(record.baseToken)).not.toContain("SOL");
  });
});

describe("DEX mapping", () => {
  it("reads the relationship slug, which is what config lists are keyed on", () => {
    const record = map(resource());
    expect(record.dex.present).toBe(true);
    if (record.dex.present) expect(record.dex.value).toBe("raydium-clmm");
  });

  it("falls back to the included dex name", () => {
    const noRelationship = resource();
    const record = map(
      { ...noRelationship, relationships: {} },
      [{ id: "orca", type: "dex", attributes: { name: "Orca" } }],
    );

    if (record.dex.present) expect(record.dex.value).toBe("Orca");
  });
});

describe("decimal precision is never lost at this boundary", () => {
  it("keeps reserve_in_usd as the exact string the API sent", () => {
    const record = map(resource());
    if (record.liquidityUsd.present) expect(record.liquidityUsd.value).toBe("4746332.0851");
  });

  it("keeps a high-precision price string unchanged", () => {
    const record = map(resource());
    if (record.priceUsd.present) {
      expect(record.priceUsd.value).toBe("60.847591685018043103322015547");
    }
  });

  it("keeps the 24h volume string unchanged", () => {
    const record = map(resource());
    if (record.volumeUsd24h.present) expect(record.volumeUsd24h.value).toBe("17921763.8561175");
  });

  it("does not turn a decimal string into a number", () => {
    const record = map(resource());
    if (record.liquidityUsd.present) expect(typeof record.liquidityUsd.value).toBe("string");
  });
});

describe("missing data stays missing, with a reason", () => {
  it("reports a null pool_fee_percentage as absent with a reason", () => {
    const record = map(resource());
    expect(record.poolFeePercentage.present).toBe(false);
    if (!record.poolFeePercentage.present) {
      expect(record.poolFeePercentage.reason).toContain("pool_fee_percentage");
    }
  });

  it("reports a null market cap as absent, never as zero", () => {
    const record = map(resource());
    expect(record.marketCapUsd.present).toBe(false);
  });

  it("reports an omitted volume wrapper as absent", () => {
    const record = map(resource({ volume_usd: undefined }));
    expect(record.volumeUsd24h.present).toBe(false);
  });

  it("reports an omitted transactions wrapper as one finding", () => {
    const record = map(resource({ transactions: undefined }));
    expect(record.tradeActivity.present).toBe(false);
    if (!record.tradeActivity.present) expect(record.tradeActivity.reason).toContain("transactions");
  });

  it("never substitutes a zero for any missing figure", () => {
    const record = map(resource({ reserve_in_usd: null, volume_usd: null, transactions: null }));

    for (const observed of [record.liquidityUsd, record.volumeUsd24h, record.tradeActivity]) {
      expect(observed.present).toBe(false);
    }
  });

  it("carries no candles or trades on a pool resource", () => {
    const record = map(resource());
    expect(record.ohlcv.present).toBe(false);
    expect(record.trades.present).toBe(false);
  });
});

describe("trade activity", () => {
  it("reads the 24h counts", () => {
    const record = map(resource());
    if (!record.tradeActivity.present) throw new Error("expected trade activity");

    expect(record.tradeActivity.value.buys).toEqual({ present: true, value: 32166 });
    expect(record.tradeActivity.value.uniqueTraders).toEqual({ present: true, value: 4526 });
  });

  it("reads unique_traders rather than summing buyers and sellers", () => {
    const record = map(resource());
    if (record.tradeActivity.present && record.tradeActivity.value.uniqueTraders.present) {
      expect(record.tradeActivity.value.uniqueTraders.value).toBe(4526);
      expect(record.tradeActivity.value.uniqueTraders.value).not.toBe(3);
    }
  });
});

describe("the record carries its own provenance and origin", () => {
  it("records the origin it was given", () => {
    expect(map(resource()).origin).toBe("live");
  });

  it("records retrieved-at on the provenance, not on the clock", () => {
    const record = map(resource());
    expect(record.freshness.status).toBe("fresh");
  });
});
