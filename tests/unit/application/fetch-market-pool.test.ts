import { describe, it, expect } from "vitest";

import { fetchMarketPool } from "../../../application/fetch-market-pool.js";
import { searchMarketPools } from "../../../application/search-market-pools.js";
import type { ApiClient, ApiResult, QueryParams } from "../../../adapters/coingecko/client.js";
import { mayClaimLive } from "../../../core/market/origin.js";

const ADDRESS = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const NOW = "2026-12-07T12:00:00Z";

/** A detail response shaped like the live one. */
function detailBody(): unknown {
  return {
    data: {
      id: `solana_${ADDRESS}`,
      attributes: {
        address: ADDRESS,
        name: "SOL / USDC",
        base_token_price_usd: "60.84",
        reserve_in_usd: "4746332.0851",
        volume_usd: { h24: "17921763.85" },
        transactions: { h24: { buys: 1, sells: 2, unique_traders: 3 } },
        pool_created_at: "2026-05-01T00:00:00Z",
        pool_fee_percentage: null,
        market_cap_usd: null,
      },
      relationships: {
        dex: { data: { id: "raydium-clmm" } },
        base_token: { data: { id: "solana_SOL" } },
        quote_token: { data: { id: "solana_USDC" } },
      },
    },
    included: [
      { id: "raydium-clmm", type: "dex", attributes: { name: "Raydium CLMM" } },
      { id: "solana_SOL", type: "token", attributes: { address: "SOL", symbol: "SOL", name: "Solana" } },
      { id: "solana_USDC", type: "token", attributes: { address: "USDC", symbol: "USDC", name: "USD Coin" } },
    ],
  };
}

function okClient(body: unknown): { readonly client: ApiClient; readonly paths: string[] } {
  const paths: string[] = [];

  const client: ApiClient = {
    get<T>(_path: string): Promise<ApiResult<T>> {
      paths.push(_path);
      return Promise.resolve({ ok: true, status: 200, data: body as T });
    },
  };

  return { client, paths };
}

describe("a live record says it is live and carries provenance", () => {
  it("marks the record live", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.origin).toBe("live");
    expect(mayClaimLive(record.origin)).toBe(true);
  });

  it("records the request that produced it, with the retrieval instant", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.provenance).toHaveLength(1);
    expect(record.provenance[0]?.path).toContain(ADDRESS);
    expect(record.provenance[0]?.status).toBe(200);
    expect(record.provenance[0]?.retrievedAt).toBe(NOW);
  });

  it("names the upstream rather than leaving it to be inferred", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.provenance[0]?.sourceId).toBe("coingecko-onchain");
  });

  it("never puts a key in the recorded params", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    const serialized = JSON.stringify(record.provenance);
    expect(serialized).not.toContain("x_cg_pro_api_key");
    expect(serialized).not.toContain("api_key");
  });

  it("requests the token resources it needs to identify the pair", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.baseToken.present).toBe(true);
    expect(record.quoteToken.present).toBe(true);
  });

  it("reports the missing fee as absent with a reason, not as zero", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.poolFeePercentage.present).toBe(false);
    if (!record.poolFeePercentage.present) {
      expect(record.poolFeePercentage.reason).toContain("pool_fee_percentage");
    }
  });

  it("classifies freshness against the injected clock", async () => {
    const { client } = okClient(detailBody());
    const record = await fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS });

    expect(record.freshness.status).toBe("fresh");
    expect(record.freshness.ageMs).toBe(0);
  });
});

describe("a failed detail call is an error, not an empty record", () => {
  it("throws with the status", async () => {
    const client: ApiClient = {
      get: <T,>() => Promise.resolve({ ok: false, status: 404, error: "Not found" } as ApiResult<T>),
    };

    await expect(
      fetchMarketPool({ client, now: () => NOW }, { poolAddress: "nope" }),
    ).rejects.toThrow(/status 404/);
  });

  it("throws when the body carries no data resource", async () => {
    const { client } = okClient({});
    await expect(
      fetchMarketPool({ client, now: () => NOW }, { poolAddress: ADDRESS }),
    ).rejects.toThrow(/no data resource/);
  });
});

describe("search returns records plus a completeness verdict", () => {
  it("maps rows and reports the run as incomplete when the ceiling was hit", async () => {
    const client: ApiClient = {
      get<T>(_path: string, params?: QueryParams): Promise<ApiResult<T>> {
        const page = Number(params?.page ?? 1);
        const rows =
          page === 1
            ? [
                {
                  id: `solana_${ADDRESS}`,
                  attributes: { address: ADDRESS, name: "SOL / USDC", reserve_in_usd: "1" },
                  relationships: { dex: { data: { id: "orca" } } },
                },
              ]
            : [];
        return Promise.resolve({ ok: true, status: 200, data: { data: rows } as T });
      },
    };

    const result = await searchMarketPools(
      { client, now: () => NOW },
      { query: "SOL", maxPages: 1 },
    );

    expect(result.records).toHaveLength(1);
    expect(result.completeness.status).toBe("incomplete");
  });

  it("marks every search record live", async () => {
    const client: ApiClient = {
      get: <T,>() =>
        Promise.resolve({
          ok: true,
          status: 200,
          data: {
            data: [
              {
                id: `solana_${ADDRESS}`,
                attributes: { address: ADDRESS, name: "SOL / USDC" },
                relationships: {},
              },
            ],
          } as T,
        }),
    };

    const result = await searchMarketPools({ client, now: () => NOW }, { query: "SOL", maxPages: 1 });

    expect(result.records[0]?.origin).toBe("live");
  });

  it("drops an unusable row rather than failing the whole search", async () => {
    const client: ApiClient = {
      get: <T,>() =>
        Promise.resolve({
          ok: true,
          status: 200,
          data: {
            data: [
              { id: "solana_", attributes: {} },
              { id: `solana_${ADDRESS}`, attributes: { address: ADDRESS }, relationships: {} },
            ],
          } as T,
        }),
    };

    const result = await searchMarketPools({ client, now: () => NOW }, { query: "SOL", maxPages: 1 });

    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.poolAddress).toBe(ADDRESS);
  });
});
