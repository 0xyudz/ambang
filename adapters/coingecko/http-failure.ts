/**
 * Turning a failed HTTP attempt into a classified, quotable failure.
 *
 * ## Why the failure has a `kind` at all
 *
 * The old client reported every failure as a status and a body preview. That is
 * enough to debug a run and not enough to decide anything: a `0` status means
 * the request never left the machine, a `timeout` means it left and the answer
 * did not arrive in time, a `429` means the quota is momentarily spent, and a
 * `not-json` means something between us and CoinGecko answered instead. Those
 * want four different responses — abort the run, raise the deadline, back off,
 * or look at the proxy — and a caller that only sees a string has to pattern
 * match on prose to tell them apart.
 *
 * ## Why `retry-after` is honoured even though it is not currently sent
 *
 * Measured live on the Analyst plan: a `200` carries only `x-request-id`, and no
 * `x-ratelimit-*` or `retry-after` header is returned. So today this parses
 * nothing. It is implemented anyway because the alternative is a retry policy
 * that hard-codes 2 s against an API that may start telling us the real answer,
 * and because a `429` is exactly the case where guessing is most expensive. When
 * the header is absent the caller keeps its own delay, which is the documented
 * policy in `client.ts`.
 *
 * ## Why the parser is defensive about the header object
 *
 * The test double used across this repo returns a bare `{ status, text }` object
 * cast to `Response`, so `response.headers` may not exist. Reaching into it
 * without a guard turns a stubbed success path into a crash inside the error
 * handler, which is the worst place to discover a missing field.
 */

/** Why a request failed, in the four shapes a caller can act on. */
export type ApiErrorKind = "network" | "timeout" | "http" | "not-json";

/** Status used for a request that never produced an HTTP response. */
export const NETWORK_FAILURE_STATUS = 0;

const BODY_PREVIEW_CHARS = 200;

/**
 * The server's own back-off hint, in milliseconds, or `null`.
 *
 * Accepts both documented forms: delta-seconds (`retry-after: 30`) and an HTTP
 * date. A negative or unparseable value is `null` rather than `0`, because `0`
 * would read as "retry immediately" — a claim the server did not make.
 */
export function readRetryAfterMs(response: Response): number | null {
  const raw = headerValue(response, "retry-after");
  if (raw === null) return null;

  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.round(seconds * 1_000) : null;

  const asDate = Date.parse(raw);
  if (!Number.isFinite(asDate)) return null;

  const delta = asDate - Date.now();
  return delta > 0 ? delta : null;
}

function headerValue(response: Response, name: string): string | null {
  try {
    const value = response.headers?.get(name);
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  } catch {
    // A stub without a headers object, or a proxy that made `get` throw.
    return null;
  }
}

/** A short, quoted preview of the body so the cause is visible in a log. */
export function previewBody(text: string): string {
  return text.slice(0, BODY_PREVIEW_CHARS);
}

/**
 * The sentence a caller logs or shows.
 *
 * `timeout` is worded as a deadline rather than as a network fault: they are
 * different findings, and only one of them suggests the API is down.
 */
export function describeFailure(status: number, text: string, kind: ApiErrorKind): string {
  const body = previewBody(text);

  if (kind === "timeout") {
    return body === "" ? "request timed out" : `request timed out: ${body}`;
  }
  if (kind === "network") return `network error: ${body}`;
  if (kind === "not-json") return `response was not JSON: ${body}`;

  return body === "" ? `HTTP ${String(status)}` : `HTTP ${String(status)}: ${body}`;
}

/** Classifies a response that arrived but is not a 2xx. */
export function httpErrorKind(status: number): ApiErrorKind {
  return status === NETWORK_FAILURE_STATUS ? "network" : "http";
}
