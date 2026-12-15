/**
 * OHLCV, including the paging loop the product actually needs.
 *
 * https://docs.coingecko.com/reference/pool-ohlcv-contract-address
 *
 * Verified live, and these are the properties a caller has to respect:
 *
 *   1. `start_timestamp` is **not a parameter** — the reference page does not list it and
 *      the API ignores it. Paging backwards with `before_timestamp` is the only way to walk
 *      history, so a loop built around `start_timestamp` silently returns page one forever.
 *   2. A `limit=1000` day request returns roughly six months, not 1000 rows. The cap is the
 *      API's, not the parameter's, so a loop must terminate on an empty page rather than on a
 *      row count. The reference page now states this ("Each call retrieves a max 6-month
 *      range"); when this comment was first written it did not, and the finding came from
 *      counting rows.
 *   3. Rows come back **newest first**. The mapper sorts; this layer does not
 *      reorder, so a paging bug stays visible.
 *
 * The cited slug was `pool-ohlcv` until Phase 10.9.8, which is a 404 — the page had been
 * renamed `pool-ohlcv-contract-address` upstream.
 */
import type { ApiClient, ApiResult } from "../client.js";

export type OhlcvTimeframe = "day" | "hour" | "minute" | "second";

export type OhlcvOptions = {
  readonly timeframe: OhlcvTimeframe;
  readonly aggregate?: number;
  readonly beforeTimestamp?: number;
  /** Maximum 1000. */
  readonly limit?: number;
  readonly currency?: "usd" | "token";
  readonly token?: string;
  readonly includeEmptyIntervals?: boolean;
};

/** One row as the API returns it: `[timestamp, open, high, low, close, volume]`. */
export type RawOhlcvRow = readonly number[];

export type RawOhlcvResponse = {
  readonly data: {
    readonly attributes: { readonly ohlcv_list: readonly RawOhlcvRow[] };
  };
};

export function getOhlcv(
  client: ApiClient,
  network: string,
  pool: string,
  options: OhlcvOptions,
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

  return client.get(
    `/onchain/networks/${network}/pools/${pool}/ohlcv/${options.timeframe}`,
    params,
  );
}

export type OhlcvRangeOptions = {
  readonly network: string;
  readonly pool: string;
  readonly timeframe: OhlcvTimeframe;
  /** Stop once the oldest fetched candle is at or before this Unix second. */
  readonly oldestWantedTs: number;
  /** Safety valve so a pathological pool cannot page forever. */
  readonly maxPages?: number;
};

export type OhlcvRangeResult = {
  readonly rows: readonly RawOhlcvRow[];
  readonly pages: number;
  /** True when the loop stopped because it reached the target, not because it ran dry. */
  readonly reachedTarget: boolean;
  /**
   * Why the loop stopped. `reachedTarget` alone cannot distinguish a genuinely
   * exhausted pool from a page ceiling, and the caller needs that difference:
   * refusing every `reachedTarget: false` would make every young pool unbuildable,
   * while accepting every one freezes a truncated history as if it were complete.
   *
   * - `target-reached` — the oldest row is at or before `oldestWantedTs`.
   * - `exhausted` — the API returned an empty page; there is no earlier history.
   * - `no-progress` — the cursor did not move, so continuing would repeat a page.
   * - `page-ceiling` — `maxPages` was reached before the target; history may exist.
   */
  readonly stopReason: OhlcvStopReason;
};

export type OhlcvStopReason = "target-reached" | "exhausted" | "no-progress" | "page-ceiling";

/** Mutable accumulator, kept out of the loop body to keep the function small. */
type RangeState = {
  readonly rows: RawOhlcvRow[];
  pages: number;
  before: number;
  oldest: number;
};

/** How far back to walk, and the safety valve. Shared by both series. */
export type PageBackOptions = {
  /** Stop once the oldest fetched candle is at or before this Unix second. */
  readonly oldestWantedTs: number;
  /** Safety valve so a pathological pool cannot page forever. */
  readonly maxPages?: number;
};

/** Reads one page ending at or before `before`. Throws on a failed request. */
export type OhlcvPageReader = (before: number) => Promise<readonly RawOhlcvRow[]>;

/**
 * Pages backwards until the oldest row is at or before `oldestWantedTs`, or a
 * page comes back empty.
 *
 * ## Why this is separated from the pool endpoint
 *
 * The token OHLCV endpoint has the same contract — same `before_timestamp` off-by-one, same
 * "max 6-month range per call", same newest-first rows — and the reference page states the
 * off-by-one explicitly for it. Two copies of this loop would be two chances to reintroduce the
 * bug it exists to prevent, and the token copy is the one that would be written second and
 * tested less. So the loop takes a page reader and the endpoints differ only in that argument.
 *
 * `before_timestamp` is set to `oldestTs - 1`, not `oldestTs`. The API returns data
 * **up to and including** the candle containing the timestamp, so asking for
 * `oldestTs` again would repeat that candle forever and the loop would never
 * advance. This off-by-one is the difference between a working backfill and an
 * infinite loop.
 *
 * An empty page terminates the loop. A pool with no history must not spin.
 */
export async function pageBackwards(
  readPage: OhlcvPageReader,
  options: PageBackOptions,
): Promise<OhlcvRangeResult> {
  const maxPages = options.maxPages ?? 20;
  const state: RangeState = {
    rows: [],
    pages: 0,
    before: Math.floor(Date.now() / 1000),
    oldest: Number.POSITIVE_INFINITY,
  };

  while (state.pages < maxPages) {
    const page = await readPage(state.before);
    state.pages += 1;

    if (page.length === 0) return finish(state, "exhausted");

    state.rows.push(...page);
    const pageOldest = oldestTimestamp(page);
    if (pageOldest >= state.oldest) {
      // No progress: the cursor did not move. Stop rather than re-request the
      // same page, which would otherwise loop until maxPages.
      return finish(state, "no-progress");
    }

    state.oldest = pageOldest;
    if (state.oldest <= options.oldestWantedTs) return finish(state, "target-reached");
    state.before = state.oldest - 1;
  }

  return finish(state, "page-ceiling");
}

/**
 * Pages one pool's candles backwards.
 *
 * A thin binding of `pageBackwards` to the pool endpoint. It exists so every existing caller keeps
 * the signature it had, and so the endpoint this reads stays named in one place.
 */
export async function fetchOhlcvRange(
  client: ApiClient,
  options: OhlcvRangeOptions,
): Promise<OhlcvRangeResult> {
  return pageBackwards((before) => fetchPage(client, options, before), options);
}

function finish(state: RangeState, stopReason: OhlcvStopReason): OhlcvRangeResult {
  return {
    rows: state.rows,
    pages: state.pages,
    reachedTarget: stopReason === "target-reached",
    stopReason,
  };
}

async function fetchPage(
  client: ApiClient,
  options: OhlcvRangeOptions,
  before: number,
): Promise<readonly RawOhlcvRow[]> {
  const result = await getOhlcv(client, options.network, options.pool, {
    timeframe: options.timeframe,
    beforeTimestamp: before,
    limit: 1000,
  });

  if (!result.ok) {
    throw new Error(
      `fetchOhlcvRange: request before ${before} failed with status ${result.status}: ${result.error}`,
    );
  }

  return result.data.data.attributes.ohlcv_list;
}

function oldestTimestamp(page: readonly RawOhlcvRow[]): number {
  return page.reduce(
    (min, row) => Math.min(min, row[0] ?? Number.POSITIVE_INFINITY),
    Number.POSITIVE_INFINITY,
  );
}
