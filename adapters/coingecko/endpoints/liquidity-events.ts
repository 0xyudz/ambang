/**
 * Pool liquidity events: add and remove events, with USD value at event time.
 *
 * https://docs.coingecko.com/reference/pool-liquidity-events-contract-address
 *
 * ## Coverage is a documented subset, not "every pool"
 *
 * The reference page states the supported set explicitly: **Solana only**, and
 * within Solana only **PumpSwap** and **Meteora DAMM v2**. Pools on any other
 * network or DEX return `400` — measured live: an orca pool, a Meteora pool that
 * is not DAMM v2, and the reference page's own Ethereum example all returned
 * `{"error_code":400,"error_message":"Liquidity events are not tracked for this
 * network or DEX."}`. A pool on a *supported* DEX with no events returns `200`
 * with an empty `data` array instead.
 *
 * That distinction is the whole reason this module exposes `coverage` rather than
 * letting a caller read an empty list as "this pool never had liquidity changes".
 * "Not tracked" and "none happened" are different findings.
 *
 * ## Why the cursor is passed back unchanged
 *
 * Same rule as trades: `meta.next_cursor` is opaque, `null` on the last page, and
 * an invalid or expired cursor is a `400` rather than an empty page. Reconstructing
 * a cursor from the last row's id would work until it silently did not.
 *
 * ## Why amounts stay decimal strings
 *
 * `base_token_amount`, `quote_token_amount` and `volume_in_usd` carry more
 * precision than a double holds — one measured `volume_in_usd` had 88 decimal
 * places. Parsing here would make every consumer inherit this file's rounding, and
 * the engine is the layer allowed to decide when precision is lost.
 */
import type { ApiClient, ApiResult } from "../client.js";

/** The two DEX ids the provider documents as covered. Compared case-insensitively. */
export const LIQUIDITY_EVENT_DEXES = ["pumpswap", "meteora-damm-v2"] as const;

/** The only network the endpoint covers. */
export const LIQUIDITY_EVENT_NETWORK = "solana";

export type LiquidityEventKind = "add" | "remove";

export type LiquidityEventsOptions = {
  /** `add`, `remove`, or absent for both. */
  readonly kind?: LiquidityEventKind;
  /** Only events worth at least this much, in USD. Must be positive. */
  readonly volumeInUsdGreaterThan?: number;
  /** `meta.next_cursor` from the previous page. `null` means the last page. */
  readonly cursor?: string | null;
  /** 1..50. The endpoint's own default is 20. */
  readonly perPage?: number;
};

export type RawLiquidityEvent = {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly attributes?: unknown;
};

export type RawLiquidityEventsResponse = {
  readonly data?: unknown;
  readonly meta?: { readonly next_cursor?: unknown };
};

/**
 * Whether the provider documents coverage for this network and DEX pair.
 *
 * Deliberately a pure predicate rather than a fetch: it lets a surface explain
 * "liquidity events are not tracked here" *before* spending a metered call, and it
 * keeps the covered set in one named place instead of in a caller's `if`.
 */
export function isLiquidityEventCovered(network: string, dexId: string | null): boolean {
  if (network !== LIQUIDITY_EVENT_NETWORK) return false;
  if (dexId === null) return false;

  const normalized = dexId.toLowerCase();
  return (LIQUIDITY_EVENT_DEXES as readonly string[]).includes(normalized);
}

export function getLiquidityEvents(
  client: ApiClient,
  network: string,
  pool: string,
  options: LiquidityEventsOptions = {},
): Promise<ApiResult<RawLiquidityEventsResponse>> {
  const params: Record<string, string | number> = { per_page: options.perPage ?? 20 };
  if (options.kind !== undefined) params.kind = options.kind;
  if (options.volumeInUsdGreaterThan !== undefined) {
    params.volume_in_usd_greater_than = options.volumeInUsdGreaterThan;
  }
  if (options.cursor !== undefined && options.cursor !== null) params.cursor = options.cursor;

  return client.get(`/onchain/networks/${network}/pools/${pool}/liquidity_events`, params);
}

export type FetchLiquidityEventsOptions = LiquidityEventsOptions & {
  readonly network: string;
  readonly pool: string;
  /** Safety valve: each page is one metered call. */
  readonly maxPages?: number;
};

export type LiquidityEventsResult = {
  readonly events: readonly RawLiquidityEvent[];
  readonly pages: number;
  /**
   * Why the walk stopped.
   *
   * `exhausted` is the only reason that justifies "this is every event in the
   * requested filter". `page-ceiling` means more may exist, and a caller that
   * rendered either as the complete set would be overclaiming.
   */
  readonly stopReason: "exhausted" | "page-ceiling" | "no-progress";
};

/**
 * Walks pages until `next_cursor` is null.
 *
 * The no-progress check is not defensive noise: a malformed response carrying a
 * cursor equal to the one just sent would otherwise re-request the same page until
 * `maxPages`, spending the quota to learn nothing.
 */
export async function fetchLiquidityEvents(
  client: ApiClient,
  options: FetchLiquidityEventsOptions,
): Promise<LiquidityEventsResult> {
  const maxPages = options.maxPages ?? 5;
  const events: RawLiquidityEvent[] = [];
  let cursor: string | null = null;
  let pages = 0;

  while (pages < maxPages) {
    const step = await readEventPage(client, options, cursor);
    pages += 1;
    events.push(...step.rows);

    if (step.nextCursor === null) return { events, pages, stopReason: "exhausted" };
    if (step.nextCursor === cursor) return { events, pages, stopReason: "no-progress" };
    cursor = step.nextCursor;
  }

  return { events, pages, stopReason: "page-ceiling" };
}

type EventPageStep = {
  readonly rows: readonly RawLiquidityEvent[];
  readonly nextCursor: string | null;
};

async function readEventPage(
  client: ApiClient,
  options: FetchLiquidityEventsOptions,
  cursor: string | null,
): Promise<EventPageStep> {
  const result = await getLiquidityEvents(client, options.network, options.pool, {
    ...options,
    cursor,
  });

  if (!result.ok) {
    throw new Error(
      `fetchLiquidityEvents: request failed with status ${String(result.status)}: ${result.error}`,
    );
  }

  const rows = Array.isArray(result.data.data) ? (result.data.data as readonly RawLiquidityEvent[]) : [];
  const next = result.data.meta?.next_cursor;

  return { rows, nextCursor: typeof next === "string" && next !== "" ? next : null };
}
