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
 *
 * ## Why the window and the page walk are separate functions
 *
 * The loop and the date arithmetic were inline, and together they put this one function over
 * the repository's size, statement and complexity limits. Splitting them is not cosmetic: the
 * window is a pure calculation about a timestamp, and the walk is the only part that performs
 * I/O, so each can be read without the other in view. The behaviour is unchanged — the same
 * ten-page ceiling, the same `next_cursor` termination, the same incomplete verdict when the
 * ceiling is what stopped the walk.
 */
export async function fetchTradesWithCompletion(
  client: ApiClient,
  network: MarketNetwork,
  pool: string,
  retrievedAt: string,
): Promise<TradesResult> {
  try {
    const window = tradeWindowOf(retrievedAt);
    const walk = await walkTradePages(client, { network, pool, ...window });
    const mapped = mapTrades(walk.trades);
    const completionStatus = walk.hitPageLimit
      ? { complete: false, reason: `Trades may be incomplete (page limit reached)` }
      : { complete: true, reason: null };

    return {
      trades:
        mapped.length > 0 ? present(mapped) : absent("No trades in the last 24 hours"),
      ...completionStatus,
      pages: walk.pagesFetched,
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

/** The 24-hour window ending at `retrievedAt`, as the `YYYY-MM-DD` bounds the endpoint takes. */
function tradeWindowOf(retrievedAt: string): { readonly from: string; readonly to: string } {
  const retrieved = new Date(retrievedAt);
  const yesterday = new Date(retrieved.getTime() - 24 * 3600 * 1000);

  return {
    from: yesterday.toISOString().split("T")[0] ?? "1970-01-01",
    to: retrieved.toISOString().split("T")[0] ?? "1970-01-01",
  };
}

/** One tape query's arguments: the pool, the window, and the network. */
type TradeWalkQuery = {
  readonly network: MarketNetwork;
  readonly pool: string;
  readonly from: string;
  readonly to: string;
};

/** What the walk found: the rows, how many pages were read, and whether the ceiling stopped it. */
type TradeWalk = {
  readonly trades: readonly unknown[];
  readonly pagesFetched: number;
  readonly hitPageLimit: boolean;
};

/**
 * Walks up to ten pages of the tape, stopping at the last page or the ceiling.
 *
 * `hitPageLimit` is the honest verdict: it is true only when the walk stopped *because* it ran
 * out of pages while the provider was still offering more. An empty page or a null cursor means
 * the tape genuinely ended, and reporting that as incomplete would understate a complete read.
 */
async function walkTradePages(client: ApiClient, query: TradeWalkQuery): Promise<TradeWalk> {
  const maxPages = 10;
  const trades: unknown[] = [];
  let cursor: string | null = null;
  let pagesFetched = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const step = await readTradePage(client, query, cursor);
    pagesFetched += 1;
    trades.push(...step.rows);
    cursor = step.nextCursor;
    if (step.done) break;
  }

  return { trades, pagesFetched, hitPageLimit: pagesFetched >= maxPages && cursor !== null };
}

/** One page of the tape: its rows, the cursor for the next page, and whether it was the last. */
async function readTradePage(
  client: ApiClient,
  query: TradeWalkQuery,
  cursor: string | null,
): Promise<{ readonly rows: readonly unknown[]; readonly nextCursor: string | null; readonly done: boolean }> {
  const response = await getTradesRange(client, query.network, query.pool, {
    from: query.from,
    to: query.to,
    perPage: 100,
    cursor,
    includeAnomalous: true,
  });

  if (!response.ok) {
    throw new Error(`Trades fetch failed: ${response.error}`);
  }

  const rows = response.data.data ?? [];
  const nextCursor = response.data.meta?.next_cursor ?? null;

  // An empty page is as final as a null cursor: a malformed response carrying neither data nor
  // a cursor would otherwise re-request the same page until the ceiling.
  return { rows, nextCursor, done: rows.length === 0 || nextCursor === null };
}
