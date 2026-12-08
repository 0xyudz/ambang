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
