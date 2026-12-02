import { describe, it, expect } from "vitest";

import { fetchOhlcvRange } from "../../../adapters/coingecko/endpoints/ohlcv.js";
import type { ApiClient, ApiResult, QueryParams } from "../../../adapters/coingecko/client.js";

/**
 * The paging loop, tested against a stub client.
 *
 * The off-by-one in `before_timestamp` is the bug this file exists to prevent.
 * The API returns data up to *and including* the candle containing the requested
 * timestamp, so asking for the oldest timestamp again would return the same page
 * forever. A test that only checked "it eventually stops" would pass with a loop
 * that re-requests the same page until `maxPages`.
 */

type Page = readonly (readonly number[])[];

function stubClient(pages: readonly Page[]): { readonly client: ApiClient; readonly requests: number[] } {
  const requests: number[] = [];
  let index = 0;

  const client: ApiClient = {
    get: <T,>(_path: string, params?: QueryParams) => {
      requests.push(Number(params?.before_timestamp ?? 0));
      const page = pages[Math.min(index, pages.length - 1)] ?? [];
      index += 1;
      return Promise.resolve({
        ok: true,
        status: 200,
        data: { data: { attributes: { ohlcv_list: page } } },
      } as ApiResult<T>);
    },
  };

  return { client, requests };
}

function candle(ts: number): readonly number[] {
  return [ts, 10, 11, 9, 10.5, 1000];
}

describe("fetchOhlcvRange", () => {
  it("stops once the oldest row reaches the target", async () => {
    const { client } = stubClient([
      [candle(3000), candle(2000)],
      [candle(1000), candle(500)],
    ]);

    const result = await fetchOhlcvRange(client, {
      network: "solana",
      pool: "abc",
      timeframe: "day",
      oldestWantedTs: 800,
    });

    expect(result.reachedTarget).toBe(true);
    expect(result.rows).toHaveLength(4);
  });

  it("requests one second before the oldest candle it already has", async () => {
    // Not `oldest`, which would re-return that candle and never advance.
    const { client, requests } = stubClient([
      [candle(3000), candle(2000)],
      [candle(1000)],
      [],
    ]);

    await fetchOhlcvRange(client, {
      network: "solana",
      pool: "abc",
      timeframe: "day",
      oldestWantedTs: 1,
    });

    expect(requests[0]).toBeGreaterThan(2000);
    expect(requests[1]).toBe(1999);
    expect(requests[2]).toBe(999);
  });

  it("stops on an empty page instead of looping", async () => {
    const { client, requests } = stubClient([[]]);

    const result = await fetchOhlcvRange(client, {
      network: "solana",
      pool: "abc",
      timeframe: "day",
      oldestWantedTs: 1,
    });

    expect(result.rows).toHaveLength(0);
    expect(result.reachedTarget).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it("stops when a page makes no progress", async () => {
    // A repeated page means the cursor did not move. Re-requesting it would loop
    // until maxPages, burning quota for nothing.
    const { client, requests } = stubClient([
      [candle(2000)],
      [candle(2000)],
      [candle(2000)],
    ]);

    const result = await fetchOhlcvRange(client, {
      network: "solana",
      pool: "abc",
      timeframe: "day",
      oldestWantedTs: 1,
    });

    expect(result.reachedTarget).toBe(false);
    expect(requests).toHaveLength(2);
  });

  it("honours maxPages as a hard stop", async () => {
    const { client, requests } = stubClient([
      [candle(9000)],
      [candle(8000)],
      [candle(7000)],
      [candle(6000)],
    ]);

    const result = await fetchOhlcvRange(client, {
      network: "solana",
      pool: "abc",
      timeframe: "day",
      oldestWantedTs: 1,
      maxPages: 2,
    });

    expect(requests).toHaveLength(2);
    expect(result.pages).toBe(2);
    expect(result.reachedTarget).toBe(false);
  });

  it("throws with the status when a page fails", async () => {
    const client: ApiClient = {
      get: <T,>() =>
        Promise.resolve({ ok: false, status: 404, error: "Not found" } as ApiResult<T>),
    };

    await expect(
      fetchOhlcvRange(client, {
        network: "solana",
        pool: "abc",
        timeframe: "day",
        oldestWantedTs: 1,
      }),
    ).rejects.toThrow(/status 404/);
  });
});
