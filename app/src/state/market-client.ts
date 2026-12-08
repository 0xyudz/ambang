/**
 * The browser's only door to live market data.
 *
 * ## Why this file exists instead of a `fetch` in the page
 *
 * Three rules meet here and each one would be easy to break at a call site.
 * The browser must never reach CoinGecko (no key, and `app/` is forbidden from
 * importing the adapter); a failure must become a sentence rather than an
 * exception a component renders as a blank screen; and a payload must be verified
 * before any component reads it. One module that does all three means a second
 * caller inherits them instead of reimplementing them.
 *
 * ## Why a 404 from the bridge is not "no results"
 *
 * The bridge answers `404` when CoinGecko has no pool at an address. But a static
 * deployment that has no API layer at all also answers `404` ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â for the route
 * itself. Those are different facts with different fixes, so the body is parsed:
 * a bridge 404 carries `{ ok: false, error }`, while a missing route carries the
 * host's HTML or an empty body. The two are reported differently.
 *
 * ## Why `cache: "no-store"` is set on every call
 *
 * The bridge already sends `no-store`, and this repeats it deliberately. A
 * service worker, a proxy, or a future change to the response headers could
 * otherwise serve a stale reading that the UI would label with the freshness of
 * the moment it was requested. Freshness is measured against `retrievedAt` in the
 * payload, so a replayed payload would show a *correct* age ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â but only if the
 * payload is re-fetched. Asking for it explicitly is one word.
 */
import { readError, verifyPoolPayload, verifySearchPayload } from "./market-shape.js";
import type { SearchPayload, Verified } from "./market-shape.js";
import type { MarketPoolRecord } from "../../../core/types/market-data.js";
export type { MarketPoolRecord } from "../../../core/types/market-data.js";

/** Where the bridge lives. Relative, so the app works from any origin. */
const BASE = "/api/market";

/** One verified result, or a sentence. Never a thrown exception. */
export type MarketResult<T> =
  | { readonly ok: true; readonly origin: "live" | "cached-live"; readonly data: T }
  | { readonly ok: false; readonly error: string; readonly kind: MarketErrorKind };

/**
 * Why a call failed, in the four shapes a screen words differently.
 *
 * `unavailable` is separate from `upstream` because it is the one failure that is
 * about this deployment rather than about the pool or the API, and a static-only
 * build produces it for every call.
 */
export type MarketErrorKind = "unavailable" | "invalid" | "upstream" | "network";

/** One pool by address. */
export async function fetchLivePool(poolAddress: string): Promise<MarketResult<MarketPoolRecord>> {
  const query = new URLSearchParams({ network: "solana", address: poolAddress });
  const outcome = await get(`${BASE}/pool?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifyPoolPayload(outcome.body));
}

/** A search, with the completeness verdict the bridge attached. */
export async function fetchLiveSearch(
  text: string,
  pages: number,
): Promise<MarketResult<SearchPayload>> {
  const query = new URLSearchParams({ network: "solana", q: text, pages: String(pages) });
  const outcome = await get(`${BASE}/search?${query.toString()}`);
  if (!outcome.ok) return outcome;

  return verified(verifySearchPayload(outcome.body));
}

type FetchOutcome =
  | { readonly ok: true; readonly body: unknown }
  | { readonly ok: false; readonly error: string; readonly kind: MarketErrorKind };

/**
 * One GET, reduced to a body or a sentence.
 *
 * A thrown `fetch` is a network fault; a non-2xx is classified by status; a body
 * that is not JSON means something between the app and the bridge answered, which
 * is reported as `unavailable` rather than as an upstream failure.
 */
async function get(url: string): Promise<FetchOutcome> {
  let response: Response;

  try {
    response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
  } catch {
    return { ok: false, kind: "network", error: "Could not reach the market service." };
  }

  const body = await parse(response);
  
  // If response is 2xx but body is null (invalid JSON), treat as unavailable
  if (response.ok && body === null) {
    return { ok: false, kind: "unavailable", error: "The market service returned invalid JSON." };
  }
  
  if (response.ok) return { ok: true, body };

  return { ok: false, ...classify(response.status, body) };
}

/**
 * Maps a failed status to a sentence.
 *
 * `503` is `unavailable` and not `upstream`: it is the status the bridge uses for
 * "this deployment is not configured", which is a fact about the build rather
 * than about the pool. Its own sentence is used when the body carried one, so the
 * operator's message ("the key variable is not set") reaches the reader instead of
 * a generic line. The variable is named on the server side only.
 */
function classify(
  status: number,
  body: unknown,
): { readonly error: string; readonly kind: MarketErrorKind } {
  if (status === 404 && !isBridgeError(body)) {
    // No API route at this address: the deployment is static-only.
    return {
      kind: "unavailable",
      error: "This build has no market API, so live pool data is unavailable.",
    };
  }
  if (status === 503) return { kind: "unavailable", error: readError(body) };
  // 429 and 5xx are the source's problems, not the request's. Grouping them with
  // 4xx would tell a reader their query was wrong while the quota was spent.
  if (status === 429 || status >= 500) return { kind: "upstream", error: readError(body) };
  if (status >= 400) return { kind: "invalid", error: readError(body) };

  return { kind: "upstream", error: readError(body) };
}

/** Whether a body is the bridge's own error shape rather than a host error page. */
function isBridgeError(body: unknown): boolean {
  return typeof body === "object" && body !== null && "error" in body;
}

async function parse(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function verified<T>(outcome: Verified<T>): MarketResult<T> {
  if (!outcome.ok) return { ok: false, kind: "upstream", error: outcome.error };

  return { ok: true, origin: outcome.origin, data: outcome.data };
}
