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
 *
 * ## Why the budget is settable and why the default moved
 *
 * Measured, one live pool read costs up to 14 upstream calls: one detail, up to
 * three OHLCV pages and up to ten trade pages (`fetch-market-pool.ts`). The old
 * default of 200 therefore refused every market route after about fourteen
 * distinct pool views — and because the counter is per warm instance and never
 * resets, a long-lived development server stayed refused until it was restarted.
 * That is a demo-ending state reached by ordinary browsing, and the 503 it
 * produced said "try again shortly", which was untrue.
 *
 * `AMBANG_MARKET_CALL_BUDGET` makes the bound an operator's number, and the
 * default is now sized from that measurement. An absent variable means the
 * default; a present-but-invalid one is refused by name, because a typo must
 * not silently leave a bound the operator believed was active turned off.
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
/**
 * Upstream reads one warm instance may ever make. See the note above.
 *
 * Sized from the measured cost of one live pool read (up to 14 calls: one detail,
 * three OHLCV pages, ten trade pages). The previous value of 200 ran out after
 * roughly fourteen distinct pool views, which a reader browsing Discover reaches
 * without trying. 2,000 leaves room for a demo while still bounding a runaway
 * loop. Overridable with `AMBANG_MARKET_CALL_BUDGET`.
 */
export const MAX_CALLS_PER_INSTANCE = 2_000;
/** Detail records held in memory. Search is never cached. */
export const CACHE_CAPACITY = 50;

/** The key variable. Documented in `.env.example`. */
export const API_KEY_VAR = "COINGECKO_API_KEY";
/** The optional per-instance call-budget override. Documented in `.env.example`. */
export const CALL_BUDGET_VAR = "AMBANG_MARKET_CALL_BUDGET";

/** A process environment, as a value. */
export type MarketEnv = Readonly<Record<string, string | undefined>>;

/**
 * The per-instance state: limiter, cache and in-flight registry.
 *
 * ## Why this is module scope and not a local in `createBridgeDeps`
 *
 * `handle()` builds its dependencies once per *request*, not once per instance. So state
 * created inside `createBridgeDeps` is thrown away when the request ends, and three things that
 * are only useful across requests were being rebuilt every time:
 *
 *   - the **rate limiter**, whose counter therefore never exceeded one — the pacing guarantee
 *     was enforced per request, which is no guarantee at all;
 *   - the **detail cache**, so a repeated read inside one warm instance never hit;
 *   - the **in-flight registry**, so two identical requests arriving together both went
 *     upstream. Measured on the running app: two concurrent `/api/market/pool` reads both
 *     returned `origin: "live"` in ~6.8s wall clock, and a second sequential read also
 *     returned `live` rather than `cached-live`.
 *
 * This was an implementation defect, not a deployment choice: `in-flight.ts` documents that
 * both callers "receive the same value, and the upstream saw one request", and `market-cache.ts`
 * exists to answer the second call. Neither could ever happen.
 *
 * ## Why the key is the API key
 *
 * A warm instance is reused for every caller that reaches it, and the state must not cross
 * deployments: the cache holds market records and the limiter holds a budget. Keying on the
 * credential means a process serving two configurations (only possible in a dev/test harness)
 * cannot hand one deployment's cached record to another's caller, and cannot let one spend the
 * other's budget. In production the key is constant, so this is one entry.
 *
 * ## Why an unbounded map is acceptable here
 *
 * The key is an environment variable, not user input, so the number of distinct keys is bounded
 * by how many deployments a process serves — one, in every real deployment. The eviction that
 * matters (the record cache) is already capacity-bounded by `createMarketCache`.
 */
type InstanceState = {
  readonly limiter: ReturnType<typeof createRateLimiter>;
  readonly cache: ReturnType<typeof createMarketCache>;
  readonly inFlight: ReturnType<typeof createInFlight>;
};

const instances = new Map<string, InstanceState>();

/** The registry key: one credential at one budget. See `stateFor`. */
function stateKeyOf(apiKey: string, maxCalls: number): string {
  return `${apiKey}\u0000${String(maxCalls)}`;
}

/**
 * The per-instance call budget from the environment, or the default.
 *
 * Absent (or blank) is the default, so a deployment that never sets the variable
 * behaves exactly as before. A present-but-invalid value is a refusal rather than
 * a silent fallback: an operator who wrote `2000c` believed a bound was active,
 * and answering with the default would hide that it was not.
 */
export function resolveCallBudget(
  env: MarketEnv,
): { readonly ok: true; readonly maxCalls: number } | { readonly ok: false; readonly reason: string } {
  const raw = env[CALL_BUDGET_VAR];
  if (raw === undefined) return { ok: true, maxCalls: MAX_CALLS_PER_INSTANCE };

  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, maxCalls: MAX_CALLS_PER_INSTANCE };
  if (!/^\d+$/.test(trimmed)) return { ok: false, reason: invalidBudget(trimmed) };

  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? { ok: true, maxCalls: parsed }
    : { ok: false, reason: invalidBudget(trimmed) };
}

function invalidBudget(got: string): string {
  return (
    `${CALL_BUDGET_VAR} must be a positive whole number of upstream calls, got "${got}". ` +
    "Leave it unset to use the default of " +
    `${MAX_CALLS_PER_INSTANCE}.`
  );
}

/**
 * The state for one credential, created on first use and reused after.
 *
 * ## Why a missing key is a `null` rather than an entry
 *
 * `createBridgeDeps` refuses an absent key before asking for state, so this is only reached
 * with a real key. Returning `null` for anything else keeps the refusal in the one place that
 * words it, instead of this module inventing a second sentence for the same condition.
 *
 * ## Why the budget is part of the map key
 *
 * The limiter is built once and its counter lives for the life of the process. Keying only on
 * the credential would make the first budget a process observe the permanent one, so a changed
 * `AMBANG_MARKET_CALL_BUDGET` would appear to be ignored. Keying on both means a changed
 * budget gets a fresh limiter, while the ordinary case — one credential, one budget — still
 * gets exactly one shared state.
 */
function stateFor(apiKey: string, maxCalls: number): InstanceState | null {
  const mapKey = stateKeyOf(apiKey, maxCalls);
  const existing = instances.get(mapKey);
  if (existing !== undefined) return existing;
  if (apiKey === "") return null;

  const created: InstanceState = {
    // One limiter for the whole instance, built once. A limiter created per
    // request would count to one every time and enforce nothing.
    limiter: createRateLimiter({
      requestsPerSecond: REQUESTS_PER_SECOND,
      maxCalls,
      now: () => Date.now(),
      sleep,
    }),
    cache: createMarketCache({ capacity: CACHE_CAPACITY }),
    inFlight: createInFlight(),
  };

  instances.set(mapKey, created);
  return created;
}

/**
 * Forgets every per-instance state. Test-only.
 *
 * A suite that asserts "the limiter counts across requests" must start from an empty registry,
 * or it inherits whatever an earlier case left behind and its assertion becomes order-dependent.
 * Exported for that reason and used nowhere else.
 */
export function resetInstanceState(): void {
  instances.clear();
}

/**
 * Builds the real dependencies, or reports that the deployment is not configured.
 *
 * Two refusals live here and both name the variable to fix: an absent key, and a
 * call budget that is present but not a positive whole number. Neither names a
 * value: the key has none to name, and the budget's own value is echoed only in
 * the refusal for that same value.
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

  const budget = resolveCallBudget(env);
  if (!budget.ok) return { ok: false, reason: budget.reason };

  const state = stateFor(apiKey, budget.maxCalls);
  if (state === null) {
    return { ok: false, reason: `This deployment has no ${API_KEY_VAR} configured.` };
  }

  return {
    ok: true,
    deps: {
      createClient: () => buildClient(apiKey, state.limiter),
      now,
      cache: state.cache,
      inFlight: state.inFlight,
    },
  };
}

function buildClient(apiKey: string, limiter: ReturnType<typeof createRateLimiter>) {
  return createClient({ apiKey, baseUrl: BASE_URL, limiter, fetchImpl: fetch, sleep, timeoutMs: TIMEOUT_MS });
}

/** ISO8601 UTC. The clock is read here, at the I/O boundary, and nowhere above. */
function now(): string {
  return new Date().toISOString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
