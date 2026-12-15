/**
 * Token-level OHLCV and trades: the same series, keyed by token rather than pool.
 *
 * https://docs.coingecko.com/reference/token-ohlcv-token-address
 * https://docs.coingecko.com/reference/token-trades-contract-address
 * https://docs.coingecko.com/reference/token-trades-contract-address-range
 *
 * ## Why a token series is not a substitute for a pool series
 *
 * A token's trades are aggregated **across every pool** that trades it, while a
 * pool's are that pool's alone. So the two answer different questions: "what did
 * this asset do" versus "what happened in this venue". A cross-venue view wants
 * the token series; a pool autopsy wants the pool series. Conflating them would
 * attribute one venue's activity to another, which is exactly the comparison the
 * product is supposed to make possible.
 *
 * ## What is shared with the pool endpoints, and what is not
 *
 * The response shape is identical — `data[].attributes.ohlcv_list` for candles and
 * `data[]` plus `meta.next_cursor` for trades — so the row types and the cursor
 * rule are reused. The paths and the plan constraints are not: token trades are
 * documented as Analyst-and-above like the pool range endpoint, and the recent
 * token trades endpoint takes `trade_volume_in_usd_greater_than` rather than a
 * date range.
 *
 * ## Why the recent endpoint is not given a page parameter
 *
 * It has none. It is a cursor walk, so `per_page` and `cursor` are the only
 * controls, and inventing `page` would be a parameter the provider ignores.
 *
 * ## Measured live (2026-12-12): what the reference page does not say
 *
 *   1. **`meta` names the two tokens and never the pool.** A token OHLCV response carries
 *      `meta.base` and `meta.quote` and no `pool_address`. The reference page says the series
 *      comes from "the most liquid pool of the token", so the source pool is chosen by the
 *      provider and *not reported*. A surface therefore cannot attribute this series to a
 *      venue, and must not present it as a pool's own history.
 *   2. **`meta.quote` is not the denomination of the numbers.** For SOL it reported
 *      `MONERO`/`XMR`, for USDC `Stellar`, for JUP `SOL` — the quote asset of whichever pool
 *      was picked. The returned closes were still USD: SOL's token series closed at 57.785
 *      while the SOL/USDC pool's own `base_token_price_usd` was 57.90. So `meta` describes the
 *      *source pool*, and `currency=usd` (the default) is what makes the figures USD.
 *   3. **`pool_address` is not a parameter.** Passing it returns 200 with identical rows, i.e.
 *      it is silently ignored. Nothing here may offer a caller a pool pin.
 *   4. **`trading_period` is a closed set** `1d|7d|30d`; `90d` returns 400 naming the three.
 *   5. **`per_page` is 1..300**; 500 and 0 both return
 *      `400 "Invalid per_page. must be an integer between 1 and 300 (inclusive)"`.
 *   6. **`kind` on a token tape is pool-relative, not token-relative.** Measured over the USDC
 *      tape: four of eight rows had USDC as `from_token_address` and were labelled `buy`,
 *      because `kind` describes the base token of the *pool* the row came from. Reusing the
 *      pool mapper's `kind` here would label roughly half the rows as the opposite of what
 *      happened to the queried token. `mappers/token-trade.ts` derives direction from
 *      `from_token_address`/`to_token_address` instead and never reads `kind`.
 */
import type { ApiClient, ApiResult } from "../client.js";
import { pageBackwards } from "./ohlcv.js";
import type { OhlcvRangeResult, OhlcvTimeframe, RawOhlcvResponse, RawOhlcvRow } from "./ohlcv.js";
import type { RawTradesResponse } from "./trades.js";

export type TokenOhlcvOptions = {
  readonly timeframe: OhlcvTimeframe;
  readonly aggregate?: number;
  readonly beforeTimestamp?: number;
  /** Maximum 1000. */
  readonly limit?: number;
  readonly currency?: "usd" | "token";
  readonly token?: string;
  readonly includeEmptyIntervals?: boolean;
  /**
   * Include token data from inactive pools, using the most recent swap.
   *
   * Documented and measured (200). Left `undefined` by default so the request is exactly the
   * one the reference page describes; a caller that wants the wider source opts in.
   */
  readonly includeInactiveSource?: boolean;
};

/** https://docs.coingecko.com/reference/token-ohlcv-token-address */
export function getTokenOhlcv(
  client: ApiClient,
  network: string,
  tokenAddress: string,
  options: TokenOhlcvOptions,
): Promise<ApiResult<RawOhlcvResponse>> {
  const params: Record<string, string | number | boolean> = {
    aggregate: options.aggregate ?? 1,
    limit: options.limit ?? 1000,
    currency: options.currency ?? "usd",
  };
  if (options.beforeTimestamp !== undefined) params.before_timestamp = options.beforeTimestamp;
  if (options.token !== undefined) params.token = options.token;
  if (options.includeEmptyIntervals !== undefined) {
    params.include_empty_intervals = options.includeEmptyIntervals;
  }
  if (options.includeInactiveSource !== undefined) {
    params.include_inactive_source = options.includeInactiveSource;
  }

  return client.get(
    `/onchain/networks/${network}/tokens/${tokenAddress}/ohlcv/${options.timeframe}`,
    params,
  );
}

export type TokenOhlcvRangeOptions = {
  readonly network: string;
  readonly tokenAddress: string;
  readonly timeframe: OhlcvTimeframe;
  /** Stop once the oldest fetched candle is at or before this Unix second. */
  readonly oldestWantedTs: number;
  /** Safety valve so a pathological token cannot page forever. */
  readonly maxPages?: number;
};

/**
 * A paged token series, plus the `meta` block from the last page read.
 *
 * `meta` travels because it is the only attribution the endpoint offers — and because it is
 * captured from the response rather than reconstructed, so a page that carried no `meta` yields
 * absent fields rather than an invented source.
 */
export type TokenOhlcvRangeResult = OhlcvRangeResult & { readonly meta: unknown };

/**
 * Pages one token's candles backwards.
 *
 * The same loop the pool series uses — the off-by-one and the empty-page stop are identical
 * contracts, and the token reference page documents the off-by-one explicitly. Binding it here
 * rather than copying it is what keeps the token path from being the untested second copy.
 */
export async function fetchTokenOhlcvRange(
  client: ApiClient,
  options: TokenOhlcvRangeOptions,
): Promise<TokenOhlcvRangeResult> {
  // Captured from the last page that answered. A `let` rather than a return value because the
  // shared loop's contract is rows-only, and widening it would make every pool caller carry a
  // field it has no use for.
  let meta: unknown = null;

  const result = await pageBackwards(async (before) => {
    const page = await readTokenPage(client, options, before);
    meta = page.meta;
    return page.rows;
  }, options);

  return { ...result, meta };
}

async function readTokenPage(
  client: ApiClient,
  options: TokenOhlcvRangeOptions,
  before: number,
): Promise<{ readonly rows: readonly RawOhlcvRow[]; readonly meta: unknown }> {
  const result = await getTokenOhlcv(client, options.network, options.tokenAddress, {
    timeframe: options.timeframe,
    beforeTimestamp: before,
    limit: 1000,
  });

  if (!result.ok) {
    throw new Error(
      `fetchTokenOhlcvRange: request before ${String(before)} failed with status ` +
        `${String(result.status)}: ${result.error}`,
    );
  }

  return {
    rows: result.data.data.attributes.ohlcv_list,
    meta: (result.data as { readonly meta?: unknown }).meta ?? null,
  };
}

/**
 * The two tokens a token OHLCV response says it read, or a reason they could not be read.
 *
 * Read by `mappers/token-series-source.ts`, which carries the reasoning about what this block is
 * and is not. This endpoint module only re-exports it so a caller of the endpoint has one door.
 */
export { readTokenSeriesSource } from "../mappers/token-series-source.js";
export type { TokenSeriesSource } from "../mappers/token-series-source.js";

/**
 * The lookback windows the recent token tape accepts.
 *
 * Measured: `30d` returns 300 rows, `90d` returns
 * `400 "Invalid trading_period. Allowed values: 1d, 7d, 30d"`. The set is closed and is
 * declared here so the bridge refuses an impossible window instead of spending a call to be
 * told the same thing.
 */
export const TOKEN_TRADING_PERIODS = ["1d", "7d", "30d"] as const;
export type TokenTradingPeriod = (typeof TOKEN_TRADING_PERIODS)[number];

export type TokenTradesRecentOptions = {
  /** Only trades worth at least this much, in USD. */
  readonly tradeVolumeInUsdGreaterThan?: number;
  /** 1..300. Measured: 500 and 0 both return 400. */
  readonly perPage?: number;
  readonly cursor?: string | null;
  /** How far back the tape reaches. The provider's default is `1d`. */
  readonly tradingPeriod?: TokenTradingPeriod;
  /**
   * Include rows the provider flags anomalous. Defaults to `false` server-side, which means
   * the server removes them before answering — so an absent flag is a filtered tape, not a
   * tape with no anomalous trades. Same rule as the pool range endpoint.
   */
  readonly includeAnomalous?: boolean;
};

/**
 * https://docs.coingecko.com/reference/token-trades-contract-address
 *
 * The recent tape across all pools. Cursor-based, so `per_page` and `cursor` only.
 *
 * Each row carries `pool_address` and `pool_dex`, which is the one thing this endpoint
 * reports that the OHLCV endpoint does not: the tape *is* attributable to a venue row by row,
 * even though the candle series is not attributable at all.
 */
export function getTokenTradesRecent(
  client: ApiClient,
  network: string,
  tokenAddress: string,
  options: TokenTradesRecentOptions = {},
): Promise<ApiResult<RawTradesResponse>> {
  const params: Record<string, string | number | boolean> = { per_page: options.perPage ?? 300 };
  if (options.tradeVolumeInUsdGreaterThan !== undefined) {
    params.trade_volume_in_usd_greater_than = options.tradeVolumeInUsdGreaterThan;
  }
  if (options.cursor !== undefined && options.cursor !== null) params.cursor = options.cursor;
  if (options.tradingPeriod !== undefined) params.trading_period = options.tradingPeriod;
  if (options.includeAnomalous === true) params.include_anomalous = true;

  return client.get(`/onchain/networks/${network}/tokens/${tokenAddress}/trades`, params);
}

export type TokenTradesRangeOptions = {
  /** ISO `YYYY-MM-DD`. */
  readonly from: string;
  /** ISO `YYYY-MM-DD`. At most 30 days after `from`. */
  readonly to: string;
  readonly perPage?: number;
  readonly cursor?: string | null;
  readonly includeAnomalous?: boolean;
};

/**
 * https://docs.coingecko.com/reference/token-trades-contract-address-range
 *
 * `from` and `to` are inclusive ISO dates and the window is at most 30 days, the
 * same contract the pool range endpoint carries.
 */
export function getTokenTradesRange(
  client: ApiClient,
  network: string,
  tokenAddress: string,
  options: TokenTradesRangeOptions,
): Promise<ApiResult<RawTradesResponse>> {
  const params: Record<string, string | number | boolean> = {
    from: options.from,
    to: options.to,
    per_page: options.perPage ?? 300,
  };
  if (options.cursor !== undefined && options.cursor !== null) params.cursor = options.cursor;
  if (options.includeAnomalous === true) params.include_anomalous = true;

  return client.get(`/onchain/networks/${network}/tokens/${tokenAddress}/trades/range`, params);
}
