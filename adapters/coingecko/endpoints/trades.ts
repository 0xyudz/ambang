/**
 * Trades, for the on-demand "did the range actually fill?" check.
 *
 * https://docs.coingecko.com/reference/pool-trades-contract-address-range
 *
 * Constraints from the reference page, all of which the caller must respect:
 * `from` and `to` are required ISO dates, the window is at most 30 days, neither
 * may be in the future, and `per_page` is 1..300.
 *
 * The endpoint is **Analyst plan and above**. That is a plan constraint rather than a
 * parameter one, so it cannot be enforced here — a Basic key receives an authorization
 * failure from the transport, and `http-failure.ts` reports it as a failure rather than as
 * an empty trade list. The distinction matters: "the plan does not include this" and "the
 * pool did not trade" are different findings and only one of them is about the pool.
 *
 * `cursor` is passed back **unchanged**. It is an opaque token; reconstructing it
 * from the last trade's id would work until it silently did not.
 *
 * The cited slug was `pool-trades` until Phase 10.9.8, which is a 404 — that page is the
 * *relative-window* trades endpoint, not this one. The page cited now is the range endpoint
 * this function actually calls.
 */
import type { ApiClient, ApiResult } from "../client.js";

export type TradesRangeOptions = {
  /** ISO `YYYY-MM-DD`. */
  readonly from: string;
  /** ISO `YYYY-MM-DD`. At most 30 days after `from`. */
  readonly to: string;
  /** 1..300. */
  readonly perPage?: number;
  /** `meta.next_cursor` from the previous page. `null` means the last page. */
  readonly cursor?: string | null;
  /**
   * Include the rows the API flags as anomalous. Defaults to `false` server-side.
   *
   * ## Why the recorder asks for them
   *
   * Leaving the parameter out does not mean "the tape has no anomalous trades".
   * It means "the server removed them before answering", so a count of zero is a
   * fact about the request rather than about the day. Measured on PancakeSwap
   * 2026-12-03: the default request returned 2,397 rows and zero flagged, while
   * `include_anomalous=true` returned **2,403 rows, 6 of them flagged**. The six
   * carry $2.00 of volume in total, so the volume is unchanged — but the row
   * count is not, and a recorder that never sent the flag could not have known
   * either number.
   *
   * Asking for them and then excluding them in `tape-classify.ts` makes the
   * exclusion count evidence. Asking for neither would leave the tape unable to
   * say whether it had filtered anything.
   */
  readonly includeAnomalous?: boolean;
};

export type RawTradesResponse = {
  readonly data: readonly unknown[];
  readonly meta?: { readonly next_cursor?: string | null };
};

export function getTradesRange(
  client: ApiClient,
  network: string,
  pool: string,
  options: TradesRangeOptions,
): Promise<ApiResult<RawTradesResponse>> {
  const params: Record<string, string | number | boolean> = {
    from: options.from,
    to: options.to,
    per_page: options.perPage ?? 300,
  };
  if (options.cursor !== undefined && options.cursor !== null) params.cursor = options.cursor;
  // Only sent when true: the API default is `false`, so omitting it is not the
  // same request as sending `false` only in the sense that both are recorded here
  // as an absence. The recorder always sends `true`, so the field is explicit.
  if (options.includeAnomalous === true) params.include_anomalous = true;

  return client.get(`/onchain/networks/${network}/pools/${pool}/trades/range`, params);
}

export type FetchAllTradesOptions = {
  readonly network: string;
  readonly pool: string;
  readonly from: string;
  readonly to: string;
  readonly perPage?: number;
  readonly maxPages?: number;
  readonly includeAnomalous?: boolean;
};

/**
 * Walks every page until `next_cursor` is null.
 *
 * The empty-page check matters as much as the null check: a malformed response
 * with neither data nor a cursor would otherwise re-request the same page.
 */
export async function fetchAllTrades(
  client: ApiClient,
  options: FetchAllTradesOptions,
): Promise<readonly unknown[]> {
  const maxPages = options.maxPages ?? 20;
  const trades: unknown[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < maxPages; page += 1) {
    const step = await readTradePage(client, options, cursor);
    trades.push(...step.rows);
    if (step.isDone) return trades;
    cursor = step.nextCursor;
  }

  return trades;
}

/**
 * One page plus the two reasons to stop, so the loop body stays flat.
 *
 * `isDone` is true on an empty page as well as on a null cursor: a malformed
 * response with neither data nor a cursor would otherwise re-request the same
 * page until `maxPages`.
 */
type TradePageStep = {
  readonly rows: readonly unknown[];
  readonly nextCursor: string | null;
  readonly isDone: boolean;
};

async function readTradePage(
  client: ApiClient,
  options: FetchAllTradesOptions,
  cursor: string | null,
): Promise<TradePageStep> {
  const result = await fetchTradePage(client, options, cursor);
  if (!result.ok) {
    throw new Error(`fetchAllTrades: request failed with status ${result.status}: ${result.error}`);
  }

  const rows = result.data.data ?? [];
  const nextCursor = result.data.meta?.next_cursor ?? null;
  return { rows, nextCursor, isDone: rows.length === 0 || nextCursor === null };
}

async function fetchTradePage(
  client: ApiClient,
  options: FetchAllTradesOptions,
  cursor: string | null,
): Promise<ApiResult<RawTradesResponse>> {
  return getTradesRange(client, options.network, options.pool, {
    from: options.from,
    to: options.to,
    perPage: options.perPage,
    cursor,
    includeAnomalous: options.includeAnomalous,
  });
}
