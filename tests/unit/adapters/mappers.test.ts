import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { mapPool, inferPoolType } from "../../../adapters/coingecko/mappers/pool.js";
import { mapCandles } from "../../../adapters/coingecko/mappers/ohlcv.js";

/**
 * These tests run against **recorded real responses**, not hand-written JSON.
 *
 * `tests/fixtures/provenance.json` records the exact path, params and time of
 * each capture. A fabricated fixture would let a fabricated mapper pass, which is
 * why the recorder exists rather than a literal in this file.
 */

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../fixtures",
);

function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(path.join(FIXTURES, name), "utf8")) as T;
}

type Detail = {
  readonly data: {
    readonly id: string;
    readonly attributes: {
      readonly address: string;
      readonly name: string;
      readonly pool_name: string;
      readonly reserve_in_usd: string;
      readonly pool_created_at: string;
      readonly pool_fee_percentage: string | null;
    };
    readonly relationships: { readonly dex: { readonly data: { readonly id: string } } };
  };
};

const POOL_TYPES = {
  clmm: ["orca", "raydium-clmm", "pancakeswap-v3-solana"],
  cp: ["raydium", "pumpswap"],
};

const detail = fixture<Detail>("pool-detail-solana.json");

describe("mapPool against a recorded pool response", () => {
  it("keeps reserve_in_usd as a string", () => {
    // Parsing here would lose precision before the engine decides it is safe to.
    const meta = mapPool(detail.data, { feeTier: null, poolTypeByDex: POOL_TYPES });
    expect(typeof meta.reserveInUsd).toBe("string");
    expect(meta.reserveInUsd).toBe(detail.data.attributes.reserve_in_usd);
  });

  it("reads the raw address, not the prefixed id", () => {
    const meta = mapPool(detail.data, { feeTier: null, poolTypeByDex: POOL_TYPES });
    expect(meta.address).toBe("Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE");
    expect(meta.address).not.toContain("solana_");
  });

  it("reads the DEX from relationships.dex.data.id", () => {
    const meta = mapPool(detail.data, { feeTier: null, poolTypeByDex: POOL_TYPES });
    expect(meta.dex).toBe("orca");
  });

  it("passes pool_created_at through as a string", () => {
    const meta = mapPool(detail.data, { feeTier: null, poolTypeByDex: POOL_TYPES });
    expect(meta.poolCreatedAt).toBe(detail.data.attributes.pool_created_at);
    expect(typeof meta.poolCreatedAt).toBe("string");
  });

  it("leaves feeTier null when the caller supplied none", () => {
    // Recorded reality: pool_fee_percentage is null on this pool, as it was on
    // 12 of 12 pools in Phase 0. Null is the normal case, not an error.
    expect(detail.data.attributes.pool_fee_percentage).toBeNull();
    const meta = mapPool(detail.data, { feeTier: null, poolTypeByDex: POOL_TYPES });
    expect(meta.feeTier).toBeNull();
  });

  it("carries a fee tier when the caller resolved one", () => {
    const meta = mapPool(detail.data, {
      feeTier: { value: 0.003, source: "dex-default" },
      poolTypeByDex: POOL_TYPES,
    });
    expect(meta.feeTier).toEqual({ value: 0.003, source: "dex-default" });
  });
});

describe("inferPoolType", () => {
  it("maps a listed concentrated-liquidity venue to clmm", () => {
    expect(inferPoolType("orca", POOL_TYPES)).toBe("clmm");
  });

  it("maps a listed constant-product venue to cp", () => {
    expect(inferPoolType("raydium", POOL_TYPES)).toBe("cp");
  });

  it("maps an unlisted venue to unknown rather than guessing", () => {
    expect(inferPoolType("some-new-dex", POOL_TYPES)).toBe("unknown");
  });

  it("maps a null DEX to unknown", () => {
    expect(inferPoolType(null, POOL_TYPES)).toBe("unknown");
  });
});

type Ohlcv = { readonly data: { readonly attributes: { readonly ohlcv_list: number[][] } } };

const ohlcv = fixture<Ohlcv>("ohlcv-solana-usdc.json");

describe("mapCandles against a recorded OHLCV response", () => {
  it("returns one candle per input row", () => {
    const candles = mapCandles(ohlcv.data.attributes.ohlcv_list);
    expect(candles).toHaveLength(ohlcv.data.attributes.ohlcv_list.length);
  });

  it("sorts ascending, because the API returns newest first", () => {
    const raw = ohlcv.data.attributes.ohlcv_list;
    expect(raw[0]![0]!).toBeGreaterThan(raw[raw.length - 1]![0]!);

    const candles = mapCandles(raw);
    for (let i = 1; i < candles.length; i += 1) {
      expect(candles[i]![0]).toBeGreaterThan(candles[i - 1]![0]);
    }
  });

  it("deduplicates repeated timestamps, keeping the last occurrence", () => {
    const rows = [
      [100, 1, 2, 0.5, 1.5, 10],
      [200, 1, 2, 0.5, 1.5, 20],
      [100, 9, 9, 9, 9, 99],
    ];
    const candles = mapCandles(rows);
    expect(candles).toHaveLength(2);
    // The later page wins for a duplicated boundary candle.
    expect(candles[0]).toEqual([100, 9, 9, 9, 9, 99]);
  });

  it("throws and names the index of a malformed row", () => {
    const rows = [
      [100, 1, 2, 0.5, 1.5, 10],
      [200, 1, 2, 0.5],
    ];
    expect(() => mapCandles(rows)).toThrow(/row 1/);
  });

  it("throws when high is below low", () => {
    const rows = [[100, 1, 0.5, 2, 1.5, 10]];
    expect(() => mapCandles(rows)).toThrow(/high 0.5 below low 2/);
  });

  it("throws when high is below the open or close", () => {
    expect(() => mapCandles([[100, 5, 2, 0.5, 1.5, 10]])).toThrow(/below open\/close/);
  });

  it("throws when low is above the open or close", () => {
    expect(() => mapCandles([[100, 1, 5, 3, 1.5, 10]])).toThrow(/above open\/close/);
  });

  it("reports every bad row at once rather than one per attempt", () => {
    const rows = [
      [100, 1, 2, 0.5, 1.5, 10],
      [200, 1, 2],
      [300, 1, 0.5, 2, 1.5, 10],
    ];
    expect(() => mapCandles(rows)).toThrow(/2 malformed row\(s\)/);
    expect(() => mapCandles(rows)).toThrow(/row 1/);
    expect(() => mapCandles(rows)).toThrow(/row 2/);
  });

  it("rejects a non-finite value instead of propagating NaN", () => {
    expect(() => mapCandles([[100, Number.NaN, 2, 0.5, 1.5, 10]])).toThrow(/not a finite number/);
  });
});
