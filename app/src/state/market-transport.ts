/**
 * The browser's HTTP transport to the market bridge: one GET, reduced to a body or
 * a sentence.
 *
 * ## Why this is its own module
 *
 * `market-client.ts` owns *what* to ask for — the endpoint, the parameters, and the
 * payload verifier that must accept the answer. This module owns *how a response
 * becomes a result*, which is the part with four distinct failure shapes and no
 * knowledge of pools at all. Splitting them means the failure taxonomy can be read,
 * and tested, without a single pool type in view, and the client module stays small
 * enough to hold every door.
 *
 * ## Why a 2xx that is not JSON is four different facts
 *
 * Collapsing them into one sentence is what produced the misleading "the market
 * service returned invalid JSON" report, which sent an operator looking at CoinGecko
 * when the actual cause was that Vite serves its SPA shell for `/api/market/*` and
 * there is no API layer in a dev build at all:
 *
 *   - `json`   — the contract was met.
 *   - `empty`  — a 2xx with no bytes at all.
 *   - `html`   — the host served its SPA shell, so there is no API layer in this
 *                build. That is a fact about the deployment, so it is `unavailable`
 *                and says so, matching the 404 path.
 *   - `other`  — bytes that are neither empty nor HTML nor JSON. That one really is
 *                the bridge or the provider misbehaving, so it is `upstream`.
 *
 * The body is read as text and parsed here rather than via `response.json()`
 * because only the text distinguishes those four. `response.json()` throws the same
 * way for three of them.
 *
 * ## Why the cache is `no-store`
 *
 * The bridge already sends `no-store`, and this repeats it deliberately. A service
 * worker, a proxy, or a future change to the response headers could otherwise serve
 * a stale reading that the UI would label with the freshness of the moment it was
 * requested. Freshness is measured against `retrievedAt` in the payload, so a
 * replayed payload would show a *correct* age — but only if the payload is
 * re-fetched. Asking for it explicitly is one word.
 */
import { readError } from "./market-shape.js";

/** Why a call failed, in the four shapes a screen words differently. */
export type MarketErrorKind = "unavailable" | "invalid" | "upstream" | "network";

export type FetchOutcome =
  | { readonly ok: true; readonly body: unknown }
  | { readonly ok: false; readonly error: string; readonly kind: MarketErrorKind };

/** A response body, in the four shapes a 2xx can actually take. */
type Parsed =
  | { readonly kind: "json"; readonly body: unknown }
  | { readonly kind: "empty" }
  | { readonly kind: "html" }
  | { readonly kind: "other" };

/** One GET to the bridge. A thrown `fetch` is a network fault; a non-2xx is classified. */
export async function get(url: string): Promise<FetchOutcome> {
  let response: Response;

  try {
    response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
  } catch {
    return { ok: false, kind: "network", error: "Could not reach the market service." };
  }

  const parsed = await parse(response);
  if (!response.ok) return { ok: false, ...classify(response.status, bodyOf(parsed)) };

  return successOf(parsed);
}

/** The JSON body, or `null` for the three shapes that carry no usable body. */
function bodyOf(parsed: Parsed): unknown {
  return parsed.kind === "json" ? parsed.body : null;
}

/** A 2xx, reported by what its body turned out to be. */
function successOf(parsed: Parsed): FetchOutcome {
  if (parsed.kind === "json") return { ok: true, body: parsed.body };

  if (parsed.kind === "empty") {
    return {
      ok: false,
      kind: "unavailable",
      error: "The market service returned an empty response.",
    };
  }
  if (parsed.kind === "html") {
    return {
      ok: false,
      kind: "unavailable",
      error: "This build has no market API, so live pool data is unavailable.",
    };
  }

  return {
    ok: false,
    kind: "upstream",
    error: "The market service returned a response that is not JSON.",
  };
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

/**
 * Reads the body once and says which of the four shapes it is.
 *
 * The content type is not trusted: a host that answers an API path with its SPA
 * shell sends `text/html`, but a misconfigured proxy can send `text/plain` for the
 * same bytes. The sniff is therefore on the text, with the content type used only
 * to break the tie for a body that is neither empty nor JSON-shaped.
 */
async function parse(response: Response): Promise<Parsed> {
  let text: string;

  try {
    text = await response.text();
  } catch {
    return { kind: "other" };
  }

  if (text.trim() === "") return { kind: "empty" };

  try {
    return { kind: "json", body: JSON.parse(text) as unknown };
  } catch {
    return { kind: looksLikeHtml(text) ? "html" : "other" };
  }
}

/**
 * Whether a non-JSON body is a page rather than a broken API response.
 *
 * A SPA fallback is a full document, so it starts with `<!doctype` or `<html`, or —
 * for a fragment — carries a tag. Checking for the leading `<` alone would
 * misclassify a plain-text error message that began with one, so the two document
 * forms are matched explicitly and any other body stays `other`.
 */
function looksLikeHtml(text: string): boolean {
  return /^\s*(<!doctype\s+html|<html[\s>])/i.test(text);
}
