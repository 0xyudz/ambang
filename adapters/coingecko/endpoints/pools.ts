/**
 * Pool discovery and lookup.
 *
 * Thin on purpose: each function builds a path, calls the client, and returns
 * the raw body. No mapping happens here, so a mapping bug can never look like a
 * transport bug.
 *
 * Shapes below were verified against the live API, not only the docs. Where the
 * two differ, the comment says so — the `data.id` prefix is the important one.
 */
import type { ApiClient, ApiResult } from "../client.js";

/**
 * https://docs.coingecko.com/reference/top-pools-network
 *
 * `sort` accepts **only** `h24_volume_usd_desc` and `h24_tx_count_desc` on this
 * endpoint. Any other value returns a 400, not a silently unsorted page — measured
 * live in Phase 0. The reference page's `sort` enum now lists exactly those two
 * values, so the measurement and the documentation agree; when this comment was
 * first written the page stated neither, and the finding came from the 400.
 *
 * The cited slug was `pools-list` until Phase 10.9.8, which is a 404 — the endpoint
 * had been renamed `top-pools-network` upstream and the comment kept pointing at the
 * old path. A citation that 404s is worse than none, because it reads as verified.
 */
export type TopPoolsSort = "h24_volume_usd_desc" | "h24_tx_count_desc";

export type TopPoolsOptions = {
  readonly page?: number;
  readonly sort?: TopPoolsSort;
  /**
   * The related resources to ask for, as the endpoint's `include` list.
   *
   * It used to be `includeDex = true`, which sent `include=dex` and nothing else.
   * That is the same mistake `getPool` carried: `include=dex` returns the dex
   * resource but leaves the `base_token` and `quote_token` relationships
   * unresolvable, because a relationship carries only an `id` and the symbol and
   * mint live in the `included` array. Measured live on this endpoint: every row
   * came back with `baseToken: absent` and `quoteToken: absent`, so a discovery
   * card could show a pool's name and liquidity but not which two assets it holds.
   *
   * `LIST_INCLUDE` is the same list `search` and both feeds use, because all four
   * endpoints were measured to accept it.
   */
  readonly include?: string;
};

export function getTopPools(
  client: ApiClient,
  network: string,
  options: TopPoolsOptions = {},
): Promise<ApiResult<unknown>> {
  const params: Record<string, string | number> = {
    page: options.page ?? 1,
    sort: options.sort ?? "h24_volume_usd_desc",
  };
  if (options.include !== undefined && options.include !== "") params.include = options.include;

  return client.get(`/onchain/networks/${network}/pools`, params);
}

/**
 * https://docs.coingecko.com/reference/pool-address
 *
 * `pool` is the **raw on-chain address**, not the `solana_`-prefixed `data.id`
 * that the list endpoint returns. Passing the prefixed id yields a 404 —
 * measured live while recording the fixtures. Callers should take
 * `attributes.address`, never `id`.
 *
 * ## Why `include` is a string and not a boolean
 *
 * It used to be `includeDex = true`, which sent `include=dex` and nothing else.
 * That is the same mistake `search.ts` documents and fixes: the token
 * relationships (`base_token`, `quote_token`) carry only an `id`, and the symbol
 * and mint address live in the `included` array. Without the token resources the
 * mapper has a relationship it cannot resolve, so every detail record carried
 * `baseToken: absent` and `quoteToken: absent` — measured live on
 * `C1MgLojNLWBKADvu9BHdtgzz1oZX4dZ5zGdGcgvvW8Wz`, whose pair came back
 * unresolved while price, liquidity and volume resolved.
 *
 * A boolean cannot express "which resources", and `include=dex` is a legal
 * subset that produces a structurally valid but less useful response. So the
 * caller passes the list it wants, and `POOL_INCLUDE` in
 * `application/fetch-market-pool.ts` is what it passes.
 */
export function getPool(
  client: ApiClient,
  network: string,
  pool: string,
  include?: string,
): Promise<ApiResult<unknown>> {
  const params: Record<string, string> = {};
  if (include !== undefined && include !== "") params.include = include;

  return client.get(`/onchain/networks/${network}/pools/${pool}`, params);
}

/**
 * https://docs.coingecko.com/reference/pools-megafilter
 *
 * Useful for discovery by liquidity rather than volume. The filter runs before
 * paging, so a high threshold can return fewer rows than `per_page` without
 * meaning the result set is exhausted.
 *
 * ## Why the sort enum is this endpoint's own
 *
 * It accepts 23 values (`h6_trending`, `fdv_usd_desc`, `pool_created_at_desc`, …)
 * and its documented default is `h6_trending`, **not** the top-pools endpoint's
 * `h24_volume_usd_desc`. Reusing `TopPoolsSort` here would have quietly asked for
 * a sort the endpoint does not document as its default, and — because the
 * parameter is validated upstream — any value outside its enum is a 400. So the
 * two endpoints get separate types.
 *
 * ## Why `dexes` is validated against a single network
 *
 * The reference states it plainly: "`dexes` can only be used when a single
 * `networks` is specified." Passing a comma-separated network list with a dex
 * filter is therefore a request the endpoint will not honour, so `getMegaFilterPools`
 * refuses to build it rather than sending a call that cannot mean what it says.
 *
 * ## Why the range filters are numbers and not strings
 *
 * They are `type: number` in the contract, unlike the decimal *response* fields
 * which are strings. Sending `reserve_in_usd_min=1e6` as text is accepted, but a
 * caller passing `"1,000,000"` would be rejected upstream with a 400 that does not
 * name the parameter. `Number` here, `string` on the way out — the two directions
 * are not symmetric and the comments say which is which.
 */
export type MegaFilterSort =
  | "m5_trending"
  | "h1_trending"
  | "h6_trending"
  | "h24_trending"
  | "h24_tx_count_desc"
  | "h24_tx_count_asc"
  | "h24_volume_usd_desc"
  | "h24_volume_usd_asc"
  | "m5_price_change_percentage_asc"
  | "h1_price_change_percentage_asc"
  | "h6_price_change_percentage_asc"
  | "h24_price_change_percentage_asc"
  | "m5_price_change_percentage_desc"
  | "h1_price_change_percentage_desc"
  | "h6_price_change_percentage_desc"
  | "h24_price_change_percentage_desc"
  | "fdv_usd_asc"
  | "fdv_usd_desc"
  | "reserve_in_usd_asc"
  | "reserve_in_usd_desc"
  | "price_asc"
  | "price_desc"
  | "pool_created_at_desc";

/** The durations the `*_duration` filters accept. */
export type MegaFilterDuration = "5m" | "1h" | "6h" | "24h";

/** The `checks` values the endpoint documents. */
export type MegaFilterCheck = "no_honeypot" | "good_gt_score" | "on_coingecko" | "has_social";

/**
 * A filter range, as the endpoint's `_min`/`_max` pair.
 *
 * Modelled as one object per metric rather than six loose parameters so a caller
 * cannot pass a minimum for one metric and a maximum for another by transposition.
 */
export type NumericRange = {
  readonly min?: number;
  readonly max?: number;
};

export type MegaFilterOptions = {
  /** Comma-separated GeckoTerminal network ids. */
  readonly networks?: string;
  /** Comma-separated DEX ids. Only legal with a single network. */
  readonly dexes?: string;
  readonly page?: number;
  readonly sort?: MegaFilterSort;
  /** Related resources to include: `base_token`, `quote_token`, `dex`, `network`. */
  readonly include?: string;
  readonly reserveInUsd?: NumericRange;
  readonly fdvUsd?: NumericRange;
  readonly h24VolumeUsd?: NumericRange;
  /** Pool age in hours, which is how the endpoint expresses "created within N hours". */
  readonly poolCreatedHour?: NumericRange;
  readonly txCount?: NumericRange;
  readonly txCountDuration?: MegaFilterDuration;
  readonly buys?: NumericRange;
  readonly buysDuration?: MegaFilterDuration;
  readonly sells?: NumericRange;
  readonly sellsDuration?: MegaFilterDuration;
  readonly priceChangePercentage?: NumericRange;
  readonly priceChangeDuration?: MegaFilterDuration;
  readonly holderCount?: NumericRange;
  readonly top10HoldersPercentage?: NumericRange;
  readonly checks?: readonly MegaFilterCheck[];
};

/**
 * The `include` set the discovery surfaces need.
 *
 * `network` is included because megafilter spans networks by default, so a row's
 * own relationships are the only way to learn which chain it is on.
 */
export const MEGAFILTER_INCLUDE = "base_token,quote_token,dex,network";

export function getMegaFilterPools(
  client: ApiClient,
  options: MegaFilterOptions = {},
): Promise<ApiResult<unknown>> {
  assertDexesNeedOneNetwork(options);

  const params: Record<string, string | number | boolean> = {
    page: options.page ?? 1,
    sort: options.sort ?? "h6_trending",
  };

  copyOptional(params, options, ["networks", "dexes", "include"] as const);
  copyRanges(params, options);
  copyDurations(params, options);
  if (options.checks !== undefined && options.checks.length > 0) {
    params.checks = options.checks.join(",");
  }

  return client.get("/onchain/pools/megafilter", params);
}

/**
 * Refuses the one combination the endpoint documents as invalid.
 *
 * Thrown rather than returned as a 400 because this is a programming error, not a
 * caller error: the bridge validates its own inputs before reaching here, so a
 * request that arrives with several networks *and* a dex filter is a bug in the
 * caller, and a silent drop of `dexes` would answer a different question.
 */
function assertDexesNeedOneNetwork(options: MegaFilterOptions): void {
  if (options.dexes === undefined) return;
  if (options.networks === undefined) return;
  if (!options.networks.includes(",")) return;

  throw new Error("getMegaFilterPools: `dexes` requires a single network, not a list");
}

/** Copies the named string options that are present. */
function copyOptional(
  params: Record<string, string | number | boolean>,
  options: MegaFilterOptions,
  names: readonly ("networks" | "dexes" | "include")[],
): void {
  for (const name of names) {
    const value = options[name];
    if (value !== undefined && value !== "") params[name] = value;
  }
}

/** Expands each `NumericRange` into its `_min` and `_max` parameters. */
function copyRanges(
  params: Record<string, string | number | boolean>,
  options: MegaFilterOptions,
): void {
  const ranges: readonly (readonly [string, NumericRange | undefined])[] = [
    ["reserve_in_usd", options.reserveInUsd],
    ["fdv_usd", options.fdvUsd],
    ["h24_volume_usd", options.h24VolumeUsd],
    ["pool_created_hour", options.poolCreatedHour],
    ["tx_count", options.txCount],
    ["buys", options.buys],
    ["sells", options.sells],
    ["price_change_percentage", options.priceChangePercentage],
    ["holder_count", options.holderCount],
    ["top_10_holders_percentage", options.top10HoldersPercentage],
  ];

  for (const [name, range] of ranges) {
    if (range?.min !== undefined) params[`${name}_min`] = range.min;
    if (range?.max !== undefined) params[`${name}_max`] = range.max;
  }
}

/** Expands each duration selector into its `_duration` parameter. */
function copyDurations(
  params: Record<string, string | number | boolean>,
  options: MegaFilterOptions,
): void {
  const durations: readonly (readonly [string, MegaFilterDuration | undefined])[] = [
    ["tx_count", options.txCountDuration],
    ["buys", options.buysDuration],
    ["sells", options.sellsDuration],
    ["price_change_percentage", options.priceChangeDuration],
  ];

  for (const [name, duration] of durations) {
    if (duration !== undefined) params[`${name}_duration`] = duration;
  }
}
