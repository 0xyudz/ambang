/**
 * The production `BridgeDeps`: a real client, a real limiter, a real clock.
 *
 * ## Why the environment arrives as an argument
 *
 * This module could read `process.env` itself and nothing would stop it. It does
 * not, for one reason worth the extra parameter: the key must exist in exactly
 * one place — the argument to `createClient` — and a module that can read the
 * environment is a module that can be edited later to copy it somewhere else.
 * Here the only thing this function does with the key is hand it to the client,
 * which puts it in a request header and never exposes it.
 *
 * The absence of a key is a *result*, not a throw: a deployment without the
 * variable configured must answer with a sentence a reader can act on, not with
 * a 500 from an unhandled error at module load.
 *
 * ## Why the limiter is a module-level singleton
 *
 * `createRateLimiter` counts the calls *it* has made. One per request would
 * count to one every time and enforce nothing. So the caller builds these deps
 * once per instance and reuses them, which is also what makes the cache and the
 * in-flight map useful.
 *
 * ## What the budget does and does not guarantee
 *
 * `maxCalls` bounds one warm instance, not the month. It stops a single instance
 * from being talked into an unbounded number of upstream reads, which is the
 * amplification risk; it does not stop many instances from each spending their
 * own budget. A shared counter would need a store this deployment does not have,
 * so the limit is stated as what it is rather than presented as a quota guard.
 */
import { createClient } from "../../adapters/coingecko/client.js";
import { createMarketCache } from "../../adapters/coingecko/market-cache.js";
import { createRateLimiter } from "../../adapters/coingecko/rate-limit.js";
import type { BridgeDeps } from "./bridge.js";
import { createInFlight } from "./in-flight.js";

/** CoinGecko Pro base URL. Named here so no route spells it. */
export const BASE_URL = "https://pro-api.coingecko.com/api/v3/";

/** Per-request deadline. A hung socket must not hold a serverless invocation open. */
export const TIMEOUT_MS = 20_000;
/** Upstream reads per second this instance will make. */
export const REQUESTS_PER_SECOND = 2;
/** Upstream reads one warm instance may ever make. See the note above. */
export const MAX_CALLS_PER_INSTANCE = 200;
/** Detail records held in memory. Search is never cached. */
export const CACHE_CAPACITY = 50;

/** The only variable this bridge reads. Documented in `.env.example`. */
export const API_KEY_VAR = "COINGECKO_API_KEY";

/** A process environment, as a value. */
export type MarketEnv = Readonly<Record<string, string | undefined>>;

/**
 * Builds the real dependencies, or reports that the deployment is not configured.
 *
 * The returned reason names the variable and never its value — there is no value
 * to name, which is the only case this branch covers.
 */
export function createBridgeDeps(
  env: MarketEnv,
): { readonly ok: true; readonly deps: BridgeDeps } | { readonly ok: false; readonly reason: string } {
  const apiKey = env[API_KEY_VAR];
  if (typeof apiKey !== "string" || apiKey === "") {
    return {
      ok: false,
      reason:
        `This deployment has no ${API_KEY_VAR} configured, so it cannot read the market. ` +
        "The key is supplied as a server environment variable and is never sent to a browser.",
    };
  }

  // One limiter for the whole instance, built once. A limiter created per
  // request would count to one every time and enforce nothing, so it is hoisted
  // out of the client factory deliberately.
  const limiter = createLimiter();

  return {
    ok: true,
    deps: {
      createClient: () => buildClient(apiKey, limiter),
      now,
      cache: createMarketCache({ capacity: CACHE_CAPACITY }),
      inFlight: createInFlight(),
    },
  };
}

/** The instance's upstream budget. */
function createLimiter() {
  return createRateLimiter({
    requestsPerSecond: REQUESTS_PER_SECOND,
    maxCalls: MAX_CALLS_PER_INSTANCE,
    now: () => Date.now(),
    sleep,
  });
}

function buildClient(apiKey: string, limiter: ReturnType<typeof createLimiter>) {
  return createClient({ apiKey, baseUrl: BASE_URL, limiter, fetchImpl: fetch, sleep, timeoutMs: TIMEOUT_MS });
}

/** ISO8601 UTC. The clock is read here, at the I/O boundary, and nowhere above. */
function now(): string {
  return new Date().toISOString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
