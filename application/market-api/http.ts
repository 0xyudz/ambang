/**
 * Translating between the runtime's `Request`/`Response` and the bridge's own
 * primitives.
 *
 * ## Why the parameter list is closed
 *
 * `PARAMS` is the whole vocabulary this bridge understands. A query string may
 * carry anything — `?url=https://…`, `?path=/coins/list`, `?include=…` — and
 * every name not in this list is dropped here rather than forwarded. That is
 * what makes the endpoint a pool reader instead of a proxy: there is no code
 * path by which a caller's parameter reaches CoinGecko. Widening this list is
 * therefore a deliberate edit to a named constant, not a side effect of
 * passing an object through.
 *
 * ## Why this lives in `application/`
 *
 * `Request` and `Response` are web standards, so this module needs no Node API
 * and no runtime SDK. Keeping it here means the translation is typechecked and
 * covered by a test, while `api/*.ts` stays small enough to read in one look.
 */
import type { BridgeRequest } from "./bridge.js";
import type { MarketResponse } from "./respond.js";

/**
 * The only query parameters the bridge accepts.
 *
 * `network` and `address` serve the detail endpoint; `q` and `pages` serve
 * search; `feed` and `duration` serve the two discovery feeds; `timeframe` and
 * `days` serve the history read; `list`, `sort`, `min_reserve_usd` and
 * `min_pool_age_hours` serve the top-pools and megafilter reads; `dex` serves the
 * liquidity-events read, which needs the venue because coverage is a fact about it;
 * `trading_period` serves the token-series read, whose tape has a closed lookback
 * set rather than a day count.
 * They are listed together because one translator serves every route, and a
 * per-route list would be several places to forget to update.
 *
 * Widening this list is what lets a new parameter reach CoinGecko, so each name
 * here is a deliberate edit reviewed against the rule above: nothing on this list
 * is forwarded verbatim to an upstream path, and every one of them is validated
 * by `validate.ts` before use.
 */
export const PARAMS = [
  "network",
  "address",
  "q",
  "pages",
  "feed",
  "duration",
  "timeframe",
  "days",
  "list",
  "sort",
  "min_reserve_usd",
  "min_pool_age_hours",
  "dex",
  "trading_period",
] as const;

/** The bridge's view of an incoming request. */
export function toBridgeRequest(request: Request): BridgeRequest {
  const url = new URL(request.url);
  const query: Record<string, string | null> = {};

  for (const name of PARAMS) {
    query[name] = url.searchParams.get(name);
  }

  return { method: request.method, query };
}

/** The runtime response, built from the bridge's decision. */
export function toResponse(result: MarketResponse): Response {
  return new Response(result.body, { status: result.status, headers: result.headers });
}
