import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import {
  chunk,
  describeDepth,
  describeTrades,
  hasFeePercentage,
  poolsFromTokenMulti,
  readBasePrice,
  readList,
  readNumber,
  readReserve,
  readString,
  readWindowVolume,
  selectCompleteCandle,
  selectFeeSample,
  selectReferencePool,
  solanaMints,
} from "../../../scripts/lib/gate-extract.mjs";

/**
 * The reading rules behind the five gate verdicts.
 *
 * ## Why the real fixtures are used
 *
 * `tests/fixtures/pool-detail-solana.json` and `ohlcv-solana-usdc.json` are
 * recorded responses, not hand-written ones. They carry the shapes that actually
 * caused trouble: `reserve_in_usd` as a decimal string, `pool_fee_percentage` as
 * an explicit `null`, `ohlcv_list` newest-first with a partial leading candle. A
 * test built on a tidy invented object would pass while the script failed on the
 * real thing.
 *
 * ## The two traps this file exists to pin
 *
 * 1. **The partial candle.** `ohlcv_list[0]` is today, still accumulating.
 *    Comparing it to a rolling 24-hour volume makes the ratio depend on the hour
 *    the script ran. `selectCompleteCandle` takes `[1]` and is asserted against
 *    the fixture, where the two rows differ by more than 2x.
 * 2. **The absent-versus-zero collapse.** `Number(null)` is `0` and `Number("")`
 *    is `0`, so a naive read turns "no fee published" into "a fee of zero" and
 *    turns "no volume" into "volume of zero". `readNumber` refuses both, and the
 *    test proves it.
 */

/** The parts of the recorded fixtures these tests read. */
type RawOhlcvRow = readonly number[];

type PoolDetail = {
  readonly data: {
    readonly attributes: {
      readonly pool_fee_percentage?: unknown;
      readonly volume_usd?: { readonly h24?: unknown };
      readonly base_token_price_usd?: unknown;
      readonly reserve_in_usd?: unknown;
    };
  };
};

type PoolList = {
  readonly data: readonly {
    readonly attributes?: Record<string, unknown>;
    readonly relationships?: { readonly dex?: { readonly data?: { readonly id?: unknown } } };
  }[];
};

type OhlcvResponse = {
  readonly data: { readonly attributes: { readonly ohlcv_list: readonly RawOhlcvRow[] } };
};

const FIXTURES = new URL("../../fixtures/", import.meta.url);
const readFixture = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8")) as T;

const POOL_DETAIL = readFixture<PoolDetail>("pool-detail-solana.json");
const OHLCV = readFixture<OhlcvResponse>("ohlcv-solana-usdc.json");
const POOL_LIST = readFixture<PoolList>("pool-solana-usdc.json");

describe("readNumber", () => {
  it("parses the decimal strings the API actually sends", () => {
    expect(readNumber("19005927.1571")).toBeCloseTo(19_005_927.1571, 3);
    expect(readNumber("71.859415115366677592835692188")).toBeCloseTo(71.8594, 3);
  });

  it("passes a finite number through", () => {
    expect(readNumber(42)).toBe(42);
    expect(readNumber(0)).toBe(0);
  });

  it("refuses null rather than turning it into zero", () => {
    // This is the whole reason the function exists: `Number(null)` is 0, which
    // would report an unpublished fee as a measured zero.
    expect(readNumber(null)).toBeNull();
    expect(readNumber(undefined)).toBeNull();
  });

  it("refuses an empty string rather than turning it into zero", () => {
    expect(readNumber("")).toBeNull();
    expect(readNumber("   ")).toBeNull();
  });

  it("refuses a non-numeric string rather than returning NaN", () => {
    expect(readNumber("n/a")).toBeNull();
    expect(readNumber("—")).toBeNull();
  });

  it("refuses a non-finite number", () => {
    expect(readNumber(Number.NaN)).toBeNull();
    expect(readNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("readString and readList", () => {
  it("returns a non-empty string and refuses an empty one", () => {
    expect(readString("SOL / USDC")).toBe("SOL / USDC");
    expect(readString("")).toBeNull();
    expect(readString(null)).toBeNull();
  });

  it("returns the data array, or an empty array for anything else", () => {
    expect(readList(POOL_LIST)).toHaveLength(POOL_LIST.data.length);
    expect(readList({})).toEqual([]);
    expect(readList(null)).toEqual([]);
  });
});

describe("selectReferencePool", () => {
  it("picks the liquid pool whose base price is far from $1", () => {
    const pool = selectReferencePool(POOL_LIST.data);

    expect(pool).not.toBeNull();
    expect(pool!.address).toBe("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE");
    // SOL at ~$72: a token-denominated volume would be two orders of magnitude off.
    expect(pool!.basePriceUsd).toBeGreaterThan(10);
  });

  it("skips a pool priced near a dollar, where the gate could not discriminate", () => {
    // The price condition is the gate. A $1 base token makes USD and token units
    // the same number to two decimals, so such a pool is useless as a reference.
    const nearDollar = [
      { attributes: { address: "A", reserve_in_usd: "5000000", base_token_price_usd: "1.00" } },
    ];
    expect(selectReferencePool(nearDollar)).toBeNull();
  });

  it("skips a pool below the liquidity floor", () => {
    const shallow = [
      { attributes: { address: "B", reserve_in_usd: "999999", base_token_price_usd: "72" } },
    ];
    expect(selectReferencePool(shallow)).toBeNull();
  });

  it("returns null rather than a guess when nothing qualifies", () => {
    expect(selectReferencePool([])).toBeNull();
  });
});

describe("selectCompleteCandle", () => {
  it("takes the second newest candle, which is yesterday and complete", () => {
    const candle = selectCompleteCandle(OHLCV.data.attributes.ohlcv_list);

    expect(candle).not.toBeNull();
    // 1796083200 is 2026-12-01, the complete day the brief names.
    expect(new Date(candle!.timestamp * 1_000).toISOString().slice(0, 10)).toBe("2026-12-01");
  });

  it("does not take the partial leading candle", () => {
    const rows = OHLCV.data.attributes.ohlcv_list;
    const candle = selectCompleteCandle(rows);

    // The fixture's two leading candles differ by more than 2x in volume, so
    // taking the wrong one is visible rather than a rounding difference.
    expect(candle!.volume).toBeCloseTo(77_999_552.99586374, 2);
    expect(candle!.volume).not.toBeCloseTo(rows[0]![5]!, 2);
  });

  it("returns null for a single candle rather than falling back to the partial one", () => {
    expect(selectCompleteCandle([OHLCV.data.attributes.ohlcv_list[0]])).toBeNull();
  });

  it("returns null for a malformed row", () => {
    // The row it would take is index 1, so the malformed row is the second one.
    expect(selectCompleteCandle([[1, 2, 3]])).toBeNull();
    expect(
      selectCompleteCandle([
        [1, 2, 3, 4, 5, 6],
        [1, 2, 3, 4, 5, Number.NaN],
      ]),
    ).toBeNull();
  });
});

describe("pool detail readers", () => {
  it("reads the rolling 24-hour volume", () => {
    expect(readWindowVolume(POOL_DETAIL)).toBeCloseTo(75_287_445.6263261, 1);
  });

  it("reads the base price", () => {
    expect(readBasePrice(POOL_DETAIL)).toBeCloseTo(71.8594, 3);
  });

  it("reads the reserve as a number", () => {
    expect(readReserve(POOL_DETAIL)).toBeCloseTo(19_005_927.1571, 3);
  });

  it("returns null when the detail response has no attributes", () => {
    expect(readWindowVolume({})).toBeNull();
    expect(readBasePrice({})).toBeNull();
    expect(readReserve({})).toBeNull();
  });
});

describe("hasFeePercentage", () => {
  it("reports the recorded null as no fee, which is the G2 finding", () => {
    // The fixture is a real response: the key exists and its value is null.
    expect(POOL_DETAIL.data.attributes.pool_fee_percentage).toBeNull();
    expect(hasFeePercentage(POOL_DETAIL)).toBe(false);
  });

  it("counts an explicit zero as present, because a zero fee is a measurement", () => {
    const zeroFee = { data: { attributes: { pool_fee_percentage: 0 } } };
    expect(hasFeePercentage(zeroFee)).toBe(true);
  });

  it("counts an absent key as no fee", () => {
    expect(hasFeePercentage({ data: { attributes: {} } })).toBe(false);
  });
});

describe("selectFeeSample", () => {
  it("spreads the sample across venues rather than taking the first ten rows", () => {
    // Built from the real DEX spread: ten Orca pools would be a much weaker
    // finding than ten pools across seven venues.
    const pools = ["orca", "raydium-clmm", "meteora", "pumpswap", "humidifi"].flatMap((dex) =>
      [1, 2, 3].map((index) => ({
        attributes: { address: `${dex}-${index}`, name: `${dex} ${index}` },
        relationships: { dex: { data: { id: dex } } },
      })),
    );

    const sample = selectFeeSample(pools, 10);

    expect(sample).toHaveLength(10);
    expect(new Set(sample.map((entry) => entry.dex)).size).toBe(5);
  });

  it("caps at two pools per venue", () => {
    const pools = [1, 2, 3, 4].map((index) => ({
      attributes: { address: `orca-${index}` },
      relationships: { dex: { data: { id: "orca" } } },
    }));

    expect(selectFeeSample(pools, 10)).toHaveLength(2);
  });

  it("skips a pool with no DEX id, since it cannot contribute to the spread", () => {
    const pools = [
      { attributes: { address: "no-dex" } },
      { attributes: { address: "orca-1" }, relationships: { dex: { data: { id: "orca" } } } },
    ];

    expect(selectFeeSample(pools, 10).map((entry) => entry.address)).toEqual(["orca-1"]);
  });
});

describe("describeDepth", () => {
  it("counts distinct timestamps, not rows", () => {
    // Paging repeats a boundary candle, and counting rows would overstate depth
    // by one per page — the exact number G3 compares to 730.
    const rows = [
      [1_700_000_000, 1, 1, 1, 1, 10],
      [1_700_086_400, 1, 1, 1, 1, 10],
      [1_700_086_400, 1, 1, 1, 1, 10],
    ];

    expect(describeDepth(rows).candles).toBe(2);
  });

  it("reports the oldest and newest as ISO dates", () => {
    const depth = describeDepth([
      [1_700_086_400, 1, 1, 1, 1, 10],
      [1_700_000_000, 1, 1, 1, 1, 10],
    ]);

    expect(depth.newest).toBe("2023-11-15");
    expect(depth.oldest).toBe("2023-11-14");
  });

  it("reports null dates and zero candles for an empty set", () => {
    expect(describeDepth([])).toEqual({ candles: 0, oldest: null, newest: null });
  });

  it("ignores a row with a non-numeric timestamp", () => {
    expect(describeDepth([[Number.NaN, 1, 1, 1, 1, 10]]).candles).toBe(0);
  });
});

describe("solanaMints", () => {
  it("returns every Solana mint, not a sample", () => {
    // The brief records that sampling 50 of 844 mints produced a false G4 FAIL.
    const issuer = {
      tokens: [
        { platforms: { solana: "mint-a" } },
        { platforms: { solana: "mint-b" } },
        { platforms: { ethereum: "0xdead" } },
      ],
    };

    expect(solanaMints(issuer)).toEqual(["mint-a", "mint-b"]);
  });

  it("deduplicates a mint listed twice", () => {
    const issuer = {
      tokens: [{ platforms: { solana: "mint-a" } }, { platforms: { solana: "mint-a" } }],
    };

    expect(solanaMints(issuer)).toEqual(["mint-a"]);
  });

  it("returns an empty array when the issuer has no tokens", () => {
    expect(solanaMints({})).toEqual([]);
    expect(solanaMints(null)).toEqual([]);
  });
});

describe("poolsFromTokenMulti", () => {
  it("reads pools from included, not data", () => {
    // `data` holds the tokens; the pools are sideloaded into `included`. Reading
    // `data` would find zero pools and report a false FAIL.
    const response = {
      data: [{ id: "token", type: "token" }],
      included: [
        { type: "pool", attributes: { address: "pool-1", reserve_in_usd: "120000" } },
        { type: "token", attributes: { address: "not-a-pool" } },
      ],
    };

    const pools = poolsFromTokenMulti(response);

    expect(pools).toEqual([{ address: "pool-1", reserveUsd: 120_000 }]);
  });

  it("returns an empty array when nothing was sideloaded", () => {
    expect(poolsFromTokenMulti({ data: [] })).toEqual([]);
  });
});

describe("chunk", () => {
  it("splits into batches of the requested size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns one batch when the list is smaller than the size", () => {
    expect(chunk([1, 2], 50)).toEqual([[1, 2]]);
  });

  it("returns nothing for an empty list", () => {
    expect(chunk([], 50)).toEqual([]);
  });
});

describe("describeTrades", () => {
  it("counts a trade usable only when it has both a volume and a timestamp", () => {
    const trades = [
      { attributes: { volume_in_usd: "434.04", block_timestamp: "2026-12-02T00:00:00Z" } },
      { attributes: { volume_in_usd: "10.00" } },
      { attributes: { block_timestamp: "2026-12-02T00:00:00Z" } },
    ];

    const reading = describeTrades(trades);

    expect(reading.usable).toBe(1);
    expect(reading.total).toBe(3);
  });

  it("counts anomalous trades separately rather than dropping them", () => {
    const trades = [
      {
        attributes: {
          volume_in_usd: "1",
          block_timestamp: "2026-12-02T00:00:00Z",
          is_anomalous: true,
        },
      },
    ];

    const reading = describeTrades(trades);

    expect(reading.anomalous).toBe(1);
    expect(reading.usable).toBe(1);
  });

  it("accepts a trade whose fields are not nested under attributes", () => {
    const trades = [{ volume_in_usd: "1", block_timestamp: "2026-12-02T00:00:00Z" }];
    expect(describeTrades(trades).usable).toBe(1);
  });

  it("reports zero usable for an empty page, without inventing a pass", () => {
    expect(describeTrades([])).toEqual({ usable: 0, total: 0, anomalous: 0 });
  });
});
