/**
 * Turning a thrown upstream error into the HTTP status and sentence a browser receives.
 *
 * ## Why this is its own module
 *
 * It was a function inside `bridge.ts`, and it grew when the provider's own `error_code`
 * started to matter. The mapping is now a table of remedies rather than a switch on a
 * status, which is worth reading and testing on its own — and `bridge.ts` was at its
 * size limit, so keeping it there would have meant compressing the thing that most
 * needs to stay legible.
 *
 * ## Why the provider's code wins over the status
 *
 * A `401` is three different findings on this API, and the documented `error_code` in the
 * body is the only thing that separates them:
 *
 *   - `10005` **plan restricted** — the key is valid; the endpoint is not on the
 *     subscription. The remedy is a plan decision, and no key rotation helps.
 *   - `10010`/`10011` **wrong key type** — a real key of the other type, so the root URL
 *     is wrong. The remedy is the host, not the plan.
 *   - `10002` **missing key** — nothing was sent. The remedy is the deployment's
 *     configuration.
 *
 * Reporting all three as "rejected this deployment's credentials" sends a reader after a
 * key rotation when the answer is a plan, and after a plan when the answer is a host.
 * So a provider code, when the body carried one, is consulted first.
 *
 * ## Why the status is still parsed from a message
 *
 * Not every throw site is typed: the search, feed and history loops throw plain errors
 * whose message carries `failed with status N`. That is fragile, and it is kept only as
 * a fallback so an un-typed site still maps to something better than a 502. Anything
 * unrecognised falls through to `unreachable` rather than being misreported as a client
 * error.
 *
 * The mapping is a table rather than a chain of `if`s so the reader can see every case at
 * once, and so the "unknown status" fallback is visibly last.
 */
import { UpstreamFailure } from "../../adapters/coingecko/provider-error.js";
import type { ProviderError, ProviderErrorClass } from "../../adapters/coingecko/provider-error.js";
import { fail } from "./respond.js";
import type { MarketResponse } from "./respond.js";

/**
 * The four outcomes a plain status can have, in order of specificity.
 *
 * `credentials` is deliberately still here for the un-typed sites: it is a worse sentence
 * than the provider-code table produces, and it is better than a 502.
 */
type FailureClass = "missing" | "quota" | "credentials" | "rejected" | "unreachable";

/**
 * What a 404 is about, because the bridge serves two different subjects.
 *
 * `/api/market/pool`, `/history` and `/liquidity` take a **pool** address; `/token-series`
 * takes a **token** address. A 404 from either means "the provider has no record of the thing
 * you named", but saying "no pool at that address" to a caller who asked about a token is
 * simply false — and it is the kind of false that sends a reader to check a pool address they
 * never typed. So the subject travels into the sentence.
 */
export type FailureSubject = "pool" | "token";

/**
 * How one upstream status is reported when no provider code is available.
 *
 * A `401`/`403` becomes a `503` on purpose: the key is a server concern, so a caller is
 * told the bridge cannot read the market right now, not that their credentials are bad.
 * A `0` — the client's sentinel for a request that never produced a response — is
 * deliberately *not* a 4xx, because nothing about the caller's request was wrong.
 */
const FAILURE: Readonly<Record<FailureClass, readonly [number, string]>> = {
  missing: [404, "CoinGecko has no pool at that address on this network."],
  quota: [429, "The market-data quota is momentarily spent. Try again shortly."],
  credentials: [503, "The market-data source rejected this deployment's credentials."],
  rejected: [400, "CoinGecko rejected the request for this pool or query."],
  unreachable: [502, "The market-data source could not be reached. Try again shortly."],
};

/**
 * The `missing` sentence, worded for whichever subject the route asked about.
 *
 * Only the 404 is subject-dependent: every other sentence is about the deployment or the
 * quota and reads the same for both. Keeping this beside `FAILURE` means a new subject is a
 * change in one place rather than a hunt through the table.
 */
function missingSentence(subject: FailureSubject): string {
  return subject === "token"
    ? "CoinGecko has no record of that token on this network. Its pool endpoints may still " +
        "answer for pools that hold it."
    : "CoinGecko has no pool at that address on this network.";
}

/**
 * The sentences for the classes where the provider told us what is actually wrong.
 *
 * Every one is written so the reader knows whether the remedy is theirs. The plan case
 * deliberately says the *endpoint* is outside the subscription: an operator who reads
 * "your plan" goes looking at a billing page, when the finding is that this one route is
 * not covered.
 */
const ACCESS_FAILURE: Partial<Readonly<Record<ProviderErrorClass, readonly [number, string]>>> = {
  "plan-restricted": [
    403,
    "This deployment's CoinGecko plan does not include this endpoint. The key is valid; " +
      "the endpoint is outside the subscription.",
  ],
  "invalid-key": [
    503,
    "CoinGecko rejected this deployment's key type. A Demo key and a Pro key are not " +
      "interchangeable, and each requires its own host.",
  ],
  "missing-key": [503, "This deployment sent no CoinGecko API key with the request."],
  "not-covered": [400, "CoinGecko does not track this data for this network or DEX."],
  "rate-limited": [429, "The market-data quota is momentarily spent. Try again shortly."],
};

/**
 * Maps a thrown error to a status and a safe sentence.
 *
 * Order matters: the rate limiter's own abort is not an upstream failure at all, so it is
 * checked first; then the provider's code; then the status the message names.
 */
export function upstreamFailure(error: unknown, subject: FailureSubject = "pool"): MarketResponse {
  if (isQuotaAbort(error)) {
    // The counter is per warm instance and never resets, so "try again shortly" would be
    // false: nothing the caller does recovers it. The remedy is the operator's — restart the
    // instance or raise `AMBANG_MARKET_CALL_BUDGET` — and the sentence says so.
    return fail(
      503,
      "This instance's upstream call budget is spent. It does not refill while the instance " +
        "stays warm: restart the server, or set AMBANG_MARKET_CALL_BUDGET higher.",
    );
  }

  const provider = providerErrorOf(error);
  const access = provider === null ? undefined : ACCESS_FAILURE[provider.class];
  if (access !== undefined) return fail(...access);

  const status = statusFrom(error instanceof Error ? error.message : "");
  const kind = classifyStatus(status);

  return kind === "missing" ? fail(404, missingSentence(subject)) : fail(...FAILURE[kind]);
}

/** The provider error carried by a typed failure, or `null` when there is none. */
function providerErrorOf(error: unknown): ProviderError | null {
  return error instanceof UpstreamFailure ? error.providerError : null;
}

/** The rate limiter's own abort, which is not an upstream failure. */
function isQuotaAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "QuotaExceededError";
}

function classifyStatus(status: number): FailureClass {
  if (status === 404) return "missing";
  if (status === 429) return "quota";
  if (status === 401 || status === 403) return "credentials";
  if (status >= 400 && status < 500) return "rejected";
  return "unreachable";
}

/** Extracts the upstream status from a message shaped `… failed with status 404: …`. */
function statusFrom(message: string): number {
  const match = /failed with status (\d{3})/.exec(message);
  if (match === null) return 0;

  const status = Number(match[1]);
  return Number.isInteger(status) ? status : 0;
}
