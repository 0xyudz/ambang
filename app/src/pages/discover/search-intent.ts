/**
 * Query classification for unified search.
 *
 * Distinguishes between:
 * - Network names (Solana, Ethereum, etc.)
 * - Token tickers (SOL, USDC, JUP)
 * - Token/project names (Jupiter, Raydium)
 * - Trading pairs (SOL/USDC, USDT/USDC)
 * - Venue names (Orca, Raydium, Meteora)
 * - Pool addresses (base58 strings)
 *
 * Network queries have special handling: searching for "Solana" should
 * return pools on the Solana network, not substring-match the DEX name.
 *
 * ## Why an address is 32-44 characters and not "40 or more"
 *
 * A Solana address is base58, and base58 has no fixed length: it encodes 32
 * bytes, which is 43 or 44 characters for most values and 32 at the short end.
 * The rule this file used to carry (`40+ alphanumeric`) classified almost every
 * real address as generic text, so the address branch never ran and the search
 * the placeholder advertises could not work. Length is checked at both ends and
 * the alphabet is checked too: a string containing `0`, `O`, `I` or `l` is not
 * base58 and must not be treated as an address.
 */

export type SearchIntent =
  | { type: "network"; network: "solana" | "ethereum" | "other" }
  | { type: "ticker"; ticker: string }
  | { type: "pair"; symbols: [string, string] }
  | { type: "address"; address: string }
  | { type: "generic"; text: string };

/** Known supported networks. */
const NETWORKS = {
  solana: ["solana", "serum"],
  ethereum: ["ethereum", "evm"],
};

/** Known token tickers that are unlikely to be substrings. */
const TICKERS = new Set(["SOL", "USDC", "USDT", "JUP", "RAY", "COPE", "GMT", "COPE"]);

/**
 * The base58 alphabet: 0, O, I and l are excluded because they are ambiguous.
 *
 * Venue names are not a classification here. They used to have a branch that
 * matched them and then returned `generic` anyway, which is why the table could
 * be deleted without changing any behaviour: a venue query is a substring query,
 * and `generic` already reads `row.dex`.
 */
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/u;

/** The shortest and longest a base58-encoded 32-byte Solana address can be. */
export const MIN_ADDRESS_LENGTH = 32;
export const MAX_ADDRESS_LENGTH = 44;

/**
 * Whether a query is shaped like a Solana address.
 *
 * Both ends of the range are inclusive: 32 is a real (if rare) encoding of 32
 * bytes and 44 is the common one. A 31-character string is a truncated paste,
 * and treating it as an address would send it to a matcher that reads only the
 * address field, where it could never match anything but a prefix.
 */
export function looksLikeAddress(text: string): boolean {
  return (
    text.length >= MIN_ADDRESS_LENGTH &&
    text.length <= MAX_ADDRESS_LENGTH &&
    BASE58.test(text)
  );
}

/**
 * Classifies a search query to understand user intent.
 *
 * Returns the most specific classification first. For example,
 * "SOL/USDC" is classified as a pair, not as generic text. The order matters and
 * is asserted by test: a pair is checked before an address (a slash cannot appear
 * in base58), and an address before a ticker (a 44-character base58 string may
 * contain "SOL" as a substring and must still be read as an address).
 */
export function classifySearchIntent(query: string): SearchIntent {
  const trimmed = query.trim();
  if (trimmed === "") return { type: "generic", text: "" };

  return (
    asPair(trimmed) ??
    asAddress(trimmed) ??
    asNetwork(trimmed) ??
    asTicker(trimmed) ??
    { type: "generic", text: trimmed }
  );
}

/** "SOL/USDC" or "sol/usdc", when both sides look like a ticker. */
function asPair(trimmed: string): SearchIntent | null {
  if (!trimmed.includes("/")) return null;

  const parts = trimmed.split("/");
  if (parts.length !== 2) return null;

  const sym1 = (parts[0] ?? "").toUpperCase().trim();
  const sym2 = (parts[1] ?? "").toUpperCase().trim();
  const ok = (symbol: string) => symbol.length >= 2 && symbol.length <= 10;

  return ok(sym1) && ok(sym2) ? { type: "pair", symbols: [sym1, sym2] } : null;
}

/** A base58-shaped string of 32-44 characters. */
function asAddress(trimmed: string): SearchIntent | null {
  return looksLikeAddress(trimmed) ? { type: "address", address: trimmed } : null;
}

/** A known network name, matched whole rather than by substring. */
function asNetwork(trimmed: string): SearchIntent | null {
  const lower = trimmed.toLowerCase();
  const match = Object.entries(NETWORKS).find(([, keywords]) =>
    keywords.some((keyword) => lower === keyword),
  );
  if (match === undefined) return null;

  return { type: "network", network: match[0] as "solana" | "ethereum" | "other" };
}

/** A known ticker, matched whole and case-insensitively. */
function asTicker(trimmed: string): SearchIntent | null {
  const upper = trimmed.toUpperCase();
  return TICKERS.has(upper) && trimmed.length <= 10 ? { type: "ticker", ticker: upper } : null;
}

/**
 * The fields a query is allowed to read.
 *
 * `pool` is required rather than optional on purpose: the address branch can
 * only work if the caller hands over the address, and an optional field is how
 * this defect survived in the first place.
 */
export type SearchableRow = {
  readonly name: string;
  readonly dex: string | null;
  readonly symbols: readonly string[];
  /** The pool address, from `DiscoverRow.entry.pool`. */
  readonly pool: string;
};

/**
 * Filters results based on intent.
 *
 * Network queries must match the network.
 * Ticker queries must match the token symbol.
 * Pair queries must match both symbols.
 * Address queries must match the pool address and nothing else.
 */
export function matchesIntent(row: SearchableRow, intent: SearchIntent): boolean {
  switch (intent.type) {
    case "generic":
      return matchesGeneric(row, intent.text);
    case "network":
      // Every committed pool in this build is on Solana. A placeholder for
      // multi-chain support, and the reason a network query is not a failure.
      return intent.network === "solana";
    case "ticker":
      return matchesTicker(row, intent.ticker);
    case "pair":
      return matchesPair(row, intent.symbols);
    case "address":
      return matchesAddress(row.pool, intent.address);
  }
}

/**
 * The four fields a generic query reads.
 *
 * These are the same four `discover-filters.ts` reads, deliberately: the two
 * search paths used to disagree about what "search" meant, and the address-aware
 * one was only reachable when the unified search was idle. Reading the address
 * here is also what makes a 12-character prefix work, because a prefix is too
 * short to be classified as an address and is therefore generic.
 */
function matchesGeneric(row: SearchableRow, text: string): boolean {
  const needle = text.toLowerCase();
  const haystack = [row.name, row.dex ?? "", ...row.symbols, row.pool];

  return haystack.some((value) => value.toLowerCase().includes(needle));
}

/** Any recorded symbol that equals or contains the ticker. */
function matchesTicker(row: SearchableRow, ticker: string): boolean {
  return row.symbols.some((symbol) => symbol.toUpperCase().includes(ticker));
}

/** Both symbols present, in either order, read from the symbols or the name. */
function matchesPair(row: SearchableRow, symbols: readonly [string, string]): boolean {
  const upper1 = symbols[0].toUpperCase();
  const upper2 = symbols[1].toUpperCase();
  const recorded = row.symbols.map((symbol) => symbol.toUpperCase());

  if (recorded.some((s) => s.includes(upper1)) && recorded.some((s) => s.includes(upper2))) {
    return true;
  }

  const nameUpper = row.name.toUpperCase();
  return pairPatterns(upper1, upper2).some((pattern) => nameUpper.includes(pattern));
}

/**
 * The six spellings of a pair in a display name.
 *
 * `data/index.json` writes `SOL / USDC`; the search field's placeholder writes
 * `SOL/USDC`. Both are accepted in either order, because a reader who knows the
 * pair does not reliably know which side the catalogue put first.
 */
function pairPatterns(left: string, right: string): readonly string[] {
  return [
    `${left}/${right}`,
    `${left} / ${right}`,
    `${left}  /  ${right}`,
    `${right}/${left}`,
    `${right} / ${left}`,
    `${right}  /  ${left}`,
  ];
}

/**
 * Whether a pool address answers an address query.
 *
 * Prefix, not substring: a reader pasting the first twelve characters of an
 * address from a screenshot is doing something reasonable, but the match has to
 * start where the address starts, or a fragment would match any pool that
 * happened to contain it.
 *
 * Case-sensitive, because base58 is. Folding case would let two distinct
 * addresses collide, which is the one thing an address lookup must not do.
 */
function matchesAddress(pool: string, address: string): boolean {
  return address !== "" && pool.startsWith(address);
}
