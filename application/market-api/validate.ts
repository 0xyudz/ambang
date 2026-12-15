/**
 * Validating what a browser is allowed to ask the market bridge for.
 *
 * ## Why every input is checked here rather than forwarded
 *
 * The bridge sits between an untrusted client and a metered upstream API. Two
 * things follow, and both are security properties rather than tidiness:
 *
 *   1. **No passthrough.** A parameter that is not named below cannot reach
 *      CoinGecko, so this cannot become a general-purpose proxy. That is the
 *      difference between an endpoint that reads pools and a hole that spends
 *      the API key on whatever URL a caller invents.
 *   2. **Bounded amplification.** Search has no last-page marker (measured in
 *      Phase 4), so `maxPages` is a client-visible number that multiplies
 *      upstream calls. It is clamped here, not trusted, because one request with
 *      `maxPages: 1000` would be a thousand calls against a shared monthly quota.
 *
 * ## Why the pool address is checked as base58
 *
 * An address reaches a URL path on the upstream side. Accepting arbitrary text
 * would let `../` or a query separator change which endpoint is called. Base58
 * has no `/`, `?`, `.` or `%`, so a valid address cannot alter the path, and
 * rejecting everything else is cheaper to reason about than escaping it.
 *
 * ## Why the failure carries a status and a sentence
 *
 * A 400 with a reason is actionable; a 500 is not, and an empty 200 would be
 * read as "no results". The sentence names the parameter, never an internal
 * detail, and never echoes the raw input back — reflecting input into a response
 * is how an error message becomes an injection point.
 */
import { TOKEN_TRADING_PERIODS } from "../../adapters/coingecko/endpoints/token-history.js";
import type { TokenTradingPeriod } from "../../adapters/coingecko/endpoints/token-history.js";

/** Only Solana is in scope. Named once so the message and the check cannot drift. */
export const SUPPORTED_NETWORKS = ["solana"] as const;
export type SupportedNetwork = (typeof SUPPORTED_NETWORKS)[number];

/** Search pages a single request may fetch. Each page is one upstream call. */
export const MAX_SEARCH_PAGES = 3;
/** Longest search string accepted, in characters. */
export const MAX_QUERY_LENGTH = 64;
/** CoinGecko returns 20 rows per page; this bounds the mapped record count. */
export const SEARCH_PAGE_SIZE = 20;

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** A rejected request: an HTTP status and a sentence safe to return. */
export type Invalid = {
  readonly ok: false;
  readonly status: number;
  readonly error: string;
};

export type Valid<T> = { readonly ok: true; readonly value: T };
export type Checked<T> = Valid<T> | Invalid;

export function invalid(status: number, error: string): Invalid {
  return { ok: false, status, error };
}

/**
 * Runs checks in order and stops at the first refusal.
 *
 * Every route here validates several parameters and returns the first failure, which
 * written out is one `if (!x.ok) return x` per parameter — five branches in a row, each
 * of which is a place to forget the `return`. Collecting them keeps the *order* visible
 * (order is observable: a bad address and a bad timeframe must report the address) and
 * keeps each route's validation inside its complexity budget.
 *
 * The tuple form is what preserves the types: `checks` is a mapped tuple, so the result
 * is a tuple of each check's value in the order they were passed.
 */
export function collect<const T extends readonly Checked<unknown>[]>(
  checks: T,
): Checked<{ readonly [K in keyof T]: T[K] extends Checked<infer V> ? V : never }> {
  const values: unknown[] = [];

  for (const check of checks) {
    if (!check.ok) return check;
    values.push(check.value);
  }

  return { ok: true, value: values as { readonly [K in keyof T]: T[K] extends Checked<infer V> ? V : never } };
}

/** The network slug, or a 400 naming the supported set. */
export function checkNetwork(raw: string | null): Checked<SupportedNetwork> {
  if (raw === null || raw === "") {
    return invalid(400, `A network is required. Supported: ${SUPPORTED_NETWORKS.join(", ")}.`);
  }
  if (!(SUPPORTED_NETWORKS as readonly string[]).includes(raw)) {
    return invalid(400, `Unsupported network. Supported: ${SUPPORTED_NETWORKS.join(", ")}.`);
  }

  return { ok: true, value: raw as SupportedNetwork };
}

/**
 * A base58 pool address.
 *
 * Length is checked as well as the alphabet because a 20-character base58 string
 * passes the character class and is still not a Solana address; letting it
 * through would spend an upstream call to learn what we already know.
 */
export function checkPoolAddress(raw: string | null): Checked<string> {
  if (raw === null || raw === "") {
    return invalid(400, "A pool address is required.");
  }
  if (!BASE58.test(raw)) {
    return invalid(400, "That is not a Solana pool address. Expected 32–44 base58 characters.");
  }

  return { ok: true, value: raw };
}

/**
 * A base58 token address.
 *
 * ## Why this is a separate function from `checkPoolAddress`
 *
 * The alphabet and the length bound are identical — a Solana token account and a Solana pool
 * account are both base58 public keys — but the *sentence* is not. A caller who sent a token
 * address to the pool route, or a pool address to the token route, must be told which one it
 * got wrong; sharing one message would make the two routes blame the same parameter and leave
 * the caller with no way to tell which request was malformed.
 *
 * The security property is the same as `checkPoolAddress`: base58 has no `/`, `?`, `.` or `%`,
 * so a valid value cannot alter the upstream path.
 */
export function checkTokenAddress(raw: string | null): Checked<string> {
  if (raw === null || raw === "") {
    return invalid(400, "A token address is required.");
  }
  if (!BASE58.test(raw)) {
    return invalid(400, "That is not a Solana token address. Expected 32–44 base58 characters.");
  }

  return { ok: true, value: raw };
}

/** A trimmed search string within the length bound, with no control characters. */
export function checkQuery(raw: string | null): Checked<string> {
  if (raw === null) return invalid(400, "A search query is required.");

  const query = raw.trim();
  if (query === "") return invalid(400, "A search query is required.");
  if (query.length > MAX_QUERY_LENGTH) {
    return invalid(400, `The search query must be at most ${String(MAX_QUERY_LENGTH)} characters.`);
  }
  if (CONTROL_CHARS.test(query)) {
    return invalid(400, "The search query contains characters that cannot be searched for.");
  }

  return { ok: true, value: query };
}

/**
 * Pages to fetch, clamped to `MAX_SEARCH_PAGES`.
 *
 * Absent means one page. A value that is not a positive integer is a 400 rather
 * than a silent default: a client that asked for `pages=abc` and received one
 * page would have no way to learn its request was ignored.
 */
export function checkPages(raw: string | null): Checked<number> {
  if (raw === null || raw === "") return { ok: true, value: 1 };

  const pages = Number(raw);
  if (!Number.isInteger(pages) || pages < 1) {
    return invalid(400, "`pages` must be a positive integer.");
  }
  if (pages > MAX_SEARCH_PAGES) {
    return invalid(400, `\`pages\` may be at most ${String(MAX_SEARCH_PAGES)}.`);
  }

  return { ok: true, value: pages };
}

/** GET is the only method this bridge serves. */
export function checkMethod(method: string | undefined): Checked<"GET"> {
  if (method === "GET") return { ok: true, value: "GET" };
  return invalid(405, "Only GET is supported.");
}

/**
 * Which discovery feed, or a 400 naming the two that exist.
 *
 * Required for the feed route and refused when unknown, rather than defaulted to
 * one of them: a caller that asked for `feed=top` and received the newest pools
 * would have no way to learn its request was ignored, and would read a list it
 * did not ask for as the answer to its question.
 */
export const FEED_KINDS = ["new", "trending"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];

export function checkFeed(raw: string | null): Checked<FeedKind> {
  if (raw === null || raw === "") {
    return invalid(400, `A feed is required. Supported: ${FEED_KINDS.join(", ")}.`);
  }
  if (!(FEED_KINDS as readonly string[]).includes(raw)) {
    return invalid(400, `Unsupported feed. Supported: ${FEED_KINDS.join(", ")}.`);
  }

  return { ok: true, value: raw as FeedKind };
}

/**
 * A parameter whose value must come from a closed set, or be absent.
 *
 * Both `duration` and `timeframe` are this shape and both are metered upstream, so
 * the refusal happens here: the caller gets a 400 naming the accepted set instead of
 * a call that fails. Absent handling differs per parameter, so it is a parameter of
 * this helper rather than a rule — `duration` stays absent (the endpoint has a default
 * this bridge does not guess) while `timeframe` falls back to `day`.
 */
function checkEnum<T extends string>(
  raw: string | null,
  accepted: readonly T[],
  absent: T,
  name: string,
): Checked<T>;
function checkEnum<T extends string>(
  raw: string | null,
  accepted: readonly T[],
  absent: undefined,
  name: string,
): Checked<T | undefined>;
function checkEnum<T extends string>(
  raw: string | null,
  accepted: readonly T[],
  absent: T | undefined,
  name: string,
): Checked<T | undefined> {
  if (raw === null || raw === "") return { ok: true, value: absent };
  if (!(accepted as readonly string[]).includes(raw)) {
    return invalid(400, `\`${name}\` must be one of: ${accepted.join(", ")}.`);
  }

  return { ok: true, value: raw as T };
}

/**
 * `trending_pools`'s `duration`, which is an enum and not a range.
 *
 * Measured live: `duration=1h` returns 200 and `duration=7d` returns **400**. An
 * unsupported value is rejected upstream rather than ignored, so this refuses it
 * here — one fewer metered call to learn what the endpoint's own enum already
 * says. Absent is allowed: the endpoint has a default, and this bridge does not
 * guess what it is.
 *
 * ## Why the feed is part of the question
 *
 * `new_pools` has no `duration` parameter at all. A request for `feed=new` with a
 * duration would be accepted upstream and the parameter silently dropped, so the
 * caller would receive the newest pools while believing it had asked for a trending
 * window. Making the feed an argument is what lets this refuse that, and it keeps the
 * two halves of "is this duration legal" in one place.
 */
export const TRENDING_DURATIONS = ["5m", "1h", "6h", "24h"] as const;
export type CheckedDuration = (typeof TRENDING_DURATIONS)[number];

export function checkDuration(
  raw: string | null,
  feed: FeedKind,
): Checked<CheckedDuration | undefined> {
  const duration = checkEnum(raw, TRENDING_DURATIONS, undefined, "duration");
  if (!duration.ok || duration.value === undefined) return duration;
  if (feed === "trending") return duration;

  return invalid(400, "`duration` applies to the trending feed only.");
}

/**
 * The OHLCV timeframe, restricted to the two this build reads.
 *
 * The endpoint accepts `day`, `hour`, `minute` and `second` and rejects `week`
 * with a **400** (all measured live). Only `day` and `hour` are offered here
 * because those are the two the Historical surface asks for and the two whose
 * row counts were measured; `minute`/`second` would each return a few hours at
 * most and offering them would invite a "history" claim over a window that is
 * not history. `week` is refused here rather than upstream so the caller gets a
 * 400 naming the accepted set instead of a metered call that fails.
 */
export const HISTORY_TIMEFRAMES = ["day", "hour"] as const;
export type CheckedTimeframe = (typeof HISTORY_TIMEFRAMES)[number];

export function checkTimeframe(raw: string | null): Checked<CheckedTimeframe> {
  return checkEnum(raw, HISTORY_TIMEFRAMES, "day", "timeframe");
}

/** Longest history window a single request may ask for, in days. */
export const MAX_HISTORY_DAYS = 365;
/**
 * Days of history, clamped to `MAX_HISTORY_DAYS`.
 *
 * The bound is a quota bound, not a data one: the OHLCV loop fetches up to
 * `MAX_CANDLE_PAGES` pages, each one a metered call, and a caller asking for
 * ten years would spend the same pages to reach the same ceiling. Refusing an
 * impossible number is more honest than silently capping it, because the
 * coverage object reports the window actually achieved and the two would
 * otherwise disagree with no explanation.
 */
export function checkDays(raw: string | null): Checked<number> {
  if (raw === null || raw === "") return { ok: true, value: 30 };

  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1) {
    return invalid(400, "`days` must be a positive integer.");
  }
  if (days > MAX_HISTORY_DAYS) {
    return invalid(400, `\`days\` may be at most ${String(MAX_HISTORY_DAYS)}.`);
  }

  return { ok: true, value: days };
}

/**
 * `checkEnum`, exported for the modules that own a parameter group.
 *
 * `validate-discovery.ts` validates the top-pools and megafilter parameters, which
 * are only meaningful on that route. It needs the same closed-set rule, and the
 * alternative — a second copy of the "absent or from this set" logic — is exactly
 * the duplication that lets two routes disagree about what they accept.
 */
export { checkEnum as checkEnumValue };

/**
 * The lookback a token tape asks for.
 *
 * ## Why this is a closed set and not a day count
 *
 * Measured live: `trading_period=30d` returns 300 rows, and `90d` returns
 * `400 "Invalid trading_period. Allowed values: 1d, 7d, 30d"`. The endpoint has no `days`
 * parameter, so a caller asking for ninety days cannot be served — and answering with thirty
 * days while the request said ninety would present a shorter window as the requested one. The
 * refusal names the three accepted values instead.
 *
 * ## Why the set is imported rather than redeclared
 *
 * `TOKEN_TRADING_PERIODS` is the adapter's own constant, sitting beside the function that sends
 * the parameter. A second list here would be a second place to add a window the endpoint does
 * not accept, and the two would drift silently — this route would then accept `90d` and spend a
 * metered call to be told what the adapter already knows.
 *
 * Absent is allowed and means the provider's default (`1d`), which the adapter applies. This
 * bridge does not restate that default: the response echoes the window it asked for, so a label
 * cannot drift from the request.
 */
export function checkTradingPeriod(raw: string | null): Checked<TokenTradingPeriod | undefined> {
  return checkEnum(raw, TOKEN_TRADING_PERIODS, undefined, "trading_period");
}
