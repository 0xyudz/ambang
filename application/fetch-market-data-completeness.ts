/**
 * Helpers for fetching and validating OHLCV and trades completeness.
 *
 * These functions track whether all requested data was retrieved or whether
 * pagination limits were hit, so the application layer can mark the record
 * `complete` or `incomplete` accordingly.
 */
import type { ApiClient } from "../adapters/coingecko/client.js";
import { fetchOhlcvRange } from "../adapters/coingecko/endpoints/ohlcv.js";
import { getTradesRange } from "../adapters/coingecko/endpoints/trades.js";
import { mapCandles } from "../adapters/coingecko/mappers/ohlcv.js";
import { mapTrades } from "../adapters/coingecko/mappers/market-trades.js";
import { absent, present } from "../core/market/observed.js";
import type { MarketNetwork } from "../core/types/market-data.js";

export type OhlcvResult = {
  readonly ohlcv: { readonly present: true; readonly value: unknown } | { readonly present: false; readonly reason: string };
  readonly complete: boolean;
  readonly reason: string | null;
  readonly pages: number;
};

export type TradesResult = {
  readonly trades: { readonly present: true; readonly value: unknown } | { readonly present: false; readonly reason: string };
  readonly complete: boolean;
  readonly reason: string | null;
  readonly pages: number;
};

/**
 * Fetches hourly candles for the last 48 hours.
 * Returns completeness: `complete` only if `reachedTarget` was true.
 */
export async function fetchOhlcvWithCompletion(
  client: ApiClient,
  network: MarketNetwork,
  pool: string,
  retrievedAt: string,
): Promise<OhlcvResult> {
  try {
    const twoHoursAgo = Math.floor(Date.parse(retrievedAt) / 1000) - 2 * 3600;
    const result = await fetchOhlcvRange(client, {
      network,
      pool,
      timeframe: "hour",
      oldestWantedTs: twoHoursAgo,
      maxPages: 3,
    });
    const candles = mapCandles(result.rows);

    const completionStatus =
      result.reachedTarget
        ? { complete: true, reason: null }
        : { complete: false, reason: "OHLCV window incomplete (page limit reached before target)" };

    return {
      ohlcv:
        candles.length > 0
          ? present(candles)
          : absent("No hourly candles available for this pool"),
      ...completionStatus,
      pages: result.pages,
    };
  } catch (error) {
    return {
      ohlcv: absent(`Could not fetch OHLCV: ${error instanceof Error ? error.message : String(error)}`),
      complete: false,
      reason: `OHLCV fetch failed`,
      pages: 0,
    };
  }
}

/**
 * Fetches trades for the last 24 hours.
 * We cannot distinguish "all trades fetched" from "hit page limit" in the returned array,
 * so we assume maxPages=10 means we're incomplete if we got that many pages.
 */
export async function fetchTradesWithCompletion(
  client: ApiClient,
  network: MarketNetwork,
  pool: string,
  retrievedAt: string,
): Promise<TradesResult> {
  const maxPages = 10;
  try {
    const retrieved = new Date(retrievedAt);
    const yesterday = new Date(retrieved.getTime() - 24 * 3600 * 1000);
    const from = yesterday.toISOString().split("T")[0] ?? "1970-01-01";
    const to = retrieved.toISOString().split("T")[0] ?? "1970-01-01";

    let pagesFetched = 0;
    const trades: unknown[] = [];
    let cursor: string | null = null;

    for (let page = 0; page < maxPages; page += 1) {
      const response = await getTradesRange(client, network, pool, {
        from,
        to,
        perPage: 100,
        cursor,
        includeAnomalous: true,
      });

      if (!response.ok) {
        throw new Error(`Trades fetch failed: ${response.error}`);
      }

      const rows = response.data.data ?? [];
      pagesFetched += 1;
      trades.push(...rows);

      cursor = response.data.meta?.next_cursor ?? null;
      if (rows.length === 0 || cursor === null) break;
    }

    const hitPageLimit = pagesFetched >= maxPages && cursor !== null;
    const mapped = mapTrades(trades);
    const completionStatus = hitPageLimit
      ? { complete: false, reason: `Trades may be incomplete (page limit reached)` }
      : { complete: true, reason: null };

    return {
      trades:
        mapped.length > 0 ? present(mapped) : absent("No trades in the last 24 hours"),
      ...completionStatus,
      pages: pagesFetched,
    };
  } catch (error) {
    return {
      trades: absent(`Could not fetch trades: ${error instanceof Error ? error.message : String(error)}`),
      complete: false,
      reason: `Trades fetch failed`,
      pages: 0,
    };
  }
}
