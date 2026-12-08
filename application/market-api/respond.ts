/**
 * The HTTP shape of the market bridge: status, headers, and the response body.
 *
 * ## Why the envelope is not just the record
 *
 * A caller needs three things the record alone does not say: whether the request
 * succeeded, which data origin it received, and — for a search — whether the
 * result set was exhausted. Wrapping them in one object means a client cannot
 * accidentally render a `cached-live` payload as live, because the origin sits
 * next to the payload rather than inside a record the UI might reshape.
 *
 * ## Why the cache header is `no-store`
 *
 * Every response from this bridge is a live reading of a metered upstream. A
 * shared cache holding it would serve one reader's stale figures to the next
 * while the payload still said `live`, which is precisely the conflation Phase 4
 * forbids. `no-store` makes the browser ask again, and the freshness label is
 * then true.
 *
 * ## Why the body is serialized through a guard
 *
 * The record contains no secret today. The guard exists so that stays true: it
 * walks the payload once before it leaves and refuses to send anything carrying a
 * key-shaped string. A check that runs on every response is worth more than a
 * convention that a future field could quietly break.
 */

/** What every successful response says about itself. */
export type MarketEnvelope<T> = {
  readonly ok: true;
  /** The origin the payload actually is. Never widened by the bridge. */
  readonly origin: "live" | "cached-live";
  readonly data: T;
};

/** A failed response. `error` is always a sentence written here, never an upstream dump. */
export type MarketErrorBody = {
  readonly ok: false;
  readonly error: string;
};

export type MarketResponse = {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
};

/**
 * Cache, method and content policy, in one place so no route can differ.
 *
 * ## Why there is no `access-control-allow-origin`
 *
 * Same-origin is enforced by *omitting* the CORS headers, not by writing them.
 * `access-control-allow-origin: same-origin` is not a legal value — the only
 * legal forms are `*`, a single origin, or `null` — so it would be a header
 * that reads like a policy and is not one. A browser refuses to expose a
 * cross-origin response that carries no ACAO at all, which is exactly the
 * guarantee wanted here: another site cannot spend this deployment's quota.
 *
 * `cross-origin-resource-policy` is set instead, because it is a real header
 * that also blocks the non-CORS paths (an `<img>`, a `no-cors` fetch) that an
 * absent ACAO alone would not.
 */
export function responseHeaders(status: number): Readonly<Record<string, string>> {
  return {
    "content-type": "application/json; charset=utf-8",
    // A live reading must not be reused: see the header note above.
    "cache-control": "no-store, max-age=0",
    "cross-origin-resource-policy": "same-origin",
    "x-content-type-options": "nosniff",
    ...(status === 405 ? { allow: "GET" } : {}),
  };
}

/** A successful payload, with the origin the caller must display. */
export function ok<T>(data: T, origin: MarketEnvelope<T>["origin"]): MarketResponse {
  const envelope: MarketEnvelope<T> = { ok: true, origin, data };
  return respond(200, envelope);
}

/** A failure, already reduced to a safe sentence by the caller. */
export function fail(status: number, error: string): MarketResponse {
  return respond(status, { ok: false, error });
}

function respond(status: number, body: unknown): MarketResponse {
  return {
    status,
    headers: responseHeaders(status),
    body: serialize(body),
  };
}

/**
 * Serializes, refusing to emit anything key-shaped.
 *
 * The API key is a `CG-` prefixed token. If one ever reached a payload — a future
 * field, a debug value, an error string built from a request — this turns a leak
 * into a 500 instead. The error deliberately does not quote the match, because
 * the match is the secret.
 */
export function serialize(body: unknown): string {
  const json = JSON.stringify(body);

  if (json === undefined) {
    throw new Error("market-api: response body is not serializable");
  }
  if (KEY_SHAPED.test(json)) {
    throw new Error("market-api: refusing to serialize a response that carries a key-shaped value");
  }

  return json;
}

/**
 * A `CG-` prefixed literal long enough to be a real Pro key.
 *
 * Kept loose on the tail so a key with unusual characters is still caught; the
 * prefix plus length is what makes a false positive unlikely.
 */
const KEY_SHAPED = /CG-[A-Za-z0-9_-]{16,}/;
