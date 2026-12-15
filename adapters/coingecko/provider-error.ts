/**
 * CoinGecko's own `error_code`, read so a plan limit is not reported as a bad key.
 *
 * ## The defect this closes
 *
 * The client reported every non-2xx as an HTTP status and a body preview. The bridge
 * then mapped `401`/`403` to one sentence — "the market-data source rejected this
 * deployment's credentials" — and that sentence is wrong in the most expensive case.
 * CoinGecko documents three different `401` bodies:
 *
 *   - `10002` **Missing API Key** — no key was sent at all.
 *   - `10005` **Plan Restricted** — the key is valid and the endpoint is not on the
 *     subscription. The credentials are fine; the plan is the limit.
 *   - `10010` / `10011` **Invalid API Key** — the key is a real key of the *other*
 *     type, so the root URL is wrong (a Pro key against `api.coingecko.com`, or a Demo
 *     key against `pro-api.coingecko.com`).
 *
 * A reader told "your credentials were rejected" when the truth is "this endpoint is
 * not on your plan" goes looking for a key to rotate, and there is none to rotate.
 * A reader told the same thing when the truth is "your Demo key is pointed at the Pro
 * host" goes looking for a plan upgrade, and no upgrade fixes it. Those are three
 * findings with three different remedies, and the only place the difference exists is
 * the body, which the status alone does not carry.
 *
 * ## Why the parse is lenient about the body
 *
 * The body is upstream text. A proxy error page, an HTML maintenance notice, or a
 * truncated response must all leave this function returning `null` rather than
 * throwing — it is called from inside the failure path, which is the worst place to
 * discover a new exception. Anything that is not a JSON object with a numeric
 * `error_code` is simply "no provider code", and the caller falls back to the HTTP
 * status.
 *
 * ## Why the code is kept as a number and also classified
 *
 * The number is the provider's vocabulary and is what a log should quote; the class is
 * this repository's vocabulary and is what a surface branches on. Keeping both means a
 * future code can be classified without losing the evidence of which code it was.
 *
 * https://docs.coingecko.com/docs/errors-and-rate-limits
 */

/**
 * What a provider error code means for the caller, in the terms a remedy is written in.
 *
 * `not-covered` is deliberately separate from `plan-restricted`: a `400` saying
 * "liquidity events are not tracked for this network or DEX" is a fact about the
 * provider's coverage, not about the subscription, and no upgrade changes it.
 */
export type ProviderErrorClass =
  | "missing-key"
  | "invalid-key"
  | "plan-restricted"
  | "invalid-parameter"
  | "rate-limited"
  | "not-covered"
  | "server"
  | "unknown";

/** One provider error, as the body stated it. */
export type ProviderError = {
  readonly code: number;
  readonly message: string | null;
  readonly class: ProviderErrorClass;
};

/** The documented codes, and the class each one belongs to. */
const CODE_CLASSES: Readonly<Record<number, ProviderErrorClass>> = {
  10002: "missing-key",
  10005: "plan-restricted",
  10010: "invalid-key",
  10011: "invalid-key",
  10014: "invalid-parameter",
};

/**
 * The class for a documented code, or `null` when the code is not one this module knows.
 *
 * `null` rather than `"unknown"` so the caller can tell "the provider named a code I do
 * not recognise" from "the provider named no code", which are different findings about
 * how far to trust the body.
 */
function classOf(code: number): ProviderErrorClass | null {
  return CODE_CLASSES[code] ?? null;
}

/**
 * Reads `error_code` and `error_message` from a failed response body.
 *
 * ## The two shapes the provider actually sends
 *
 * Measured live, and they differ — which is the reason this function is not a one-liner:
 *
 *   - **Flat**, on some `400`s: `{"timestamp":…,"error_code":10010,…}`. The wrong-key-type
 *     response uses this shape.
 *   - **Nested under `status`**, on most `401`s: `{"status":{"error_code":10002,
 *     "error_message":"API Key Missing"}}`. The missing-key response uses this one.
 *
 * A parser that read only the top level returned `null` for every nested body — so the
 * two most common credential failures were reported as an unknown failure with no code at
 * all. That was caught by probing the live API, not by the unit tests, because the unit
 * tests had been written against the flat shape the docs show.
 *
 * Both are accepted, with the flat one winning when a body somehow carries both: it is the
 * more specific placement, and `status` is also the name of an unrelated field on some
 * successful payloads.
 *
 * Returns `null` when neither placement carries a numeric `error_code`. The message is kept
 * only when it is a non-empty string, so a surface never renders an empty quotation.
 */
export function readProviderError(text: string): ProviderError | null {
  const body = parseBody(text);
  if (body === null) return null;

  const source = placementOf(body);
  if (source === null) return null;

  const code = source.error_code;
  if (typeof code !== "number" || !Number.isInteger(code)) return null;

  const message = source.error_message;

  return {
    code,
    message: typeof message === "string" && message.trim() !== "" ? message.trim() : null,
    class: classOf(code) ?? classFromUnrecognisedCode(code),
  };
}

/**
 * The object that carries the code: the body itself, or its `status` member.
 *
 * `null` when neither is an object, which means the body is JSON but not an error the
 * provider described.
 */
function placementOf(body: Record<string, unknown>): Record<string, unknown> | null {
  if (typeof body.error_code === "number") return body;

  const status = body.status;
  if (typeof status === "object" && status !== null) return status as Record<string, unknown>;

  return null;
}

/** The body as a JSON object, or `null` when it is anything else. */
function parseBody(text: string): Record<string, unknown> | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  return parsed as Record<string, unknown>;
}

/**
 * The class for a code that is not in the documented table.
 *
 * A `400` is the one status whose body carries a semantic reason rather than a transport
 * one, so an unrecognised `400` code is read as a coverage or parameter refusal — which is
 * what every measured `400` from this API turned out to be. Everything else stays `unknown`
 * rather than being guessed into a class whose remedy would be wrong.
 */
function classFromUnrecognisedCode(code: number): ProviderErrorClass {
  // The measured coverage refusal: `{"status":{"error_code":400,"error_message":
  // "Liquidity events are not tracked for this network or DEX."}}`. The provider reuses
  // `400` as a semantic code here, so the status number is the code.
  return code === 400 ? "not-covered" : "unknown";
}

/**
 * Whether a class names a limit the operator can act on without a code change.
 *
 * Used by the bridge to decide between "this deployment is misconfigured" and "this
 * endpoint is outside what the subscription covers" — the first is a fix, the second is
 * a scope statement the surface must print.
 */
export function isAccessClass(providerClass: ProviderErrorClass): boolean {
  return providerClass === "plan-restricted" || providerClass === "not-covered";
}

/**
 * A failed upstream read, carrying the provider's own code.
 *
 * ## Why a class rather than a longer message
 *
 * The bridge has to turn a thrown error into an HTTP status and a sentence, and the
 * difference between "your plan does not include this endpoint" and "your key is wrong"
 * lives in the provider's `error_code`. Encoding that into the message and parsing it
 * back out would be the prose-matching this repository keeps refusing to do: it works
 * until an `error_message` happens to contain the word `status`, and then it reports
 * the wrong remedy with no test failing.
 *
 * So the code travels as a field. `message` is unchanged from what the old plain
 * `Error` carried — status and the upstream text — because that string is what a log
 * quotes and what the existing failure tests assert on.
 *
 * ## Why `providerError` may be `null`
 *
 * A body that is not the provider's JSON (a proxy page, an empty 502, a truncated
 * response) yields no code. That is reported as "no provider code", and the bridge
 * falls back to the HTTP status — which is the same behaviour it had before, so a
 * deployment behind a broken proxy is no worse off.
 */
export class UpstreamFailure extends Error {
  readonly status: number;
  readonly providerError: ProviderError | null;

  constructor(message: string, status: number, providerError: ProviderError | null) {
    super(message);
    this.name = "UpstreamFailure";
    this.status = status;
    this.providerError = providerError;
  }
}

