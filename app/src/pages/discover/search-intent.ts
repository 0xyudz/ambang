/**
 * Query classification for unified search.
 *
 * Distinguishes between:
 * - Network names (Solana, Ethereum, etc.)
 * - Token tickers (SOL, USDC, JUP)
 * - Token/project names (Jupiter, Raydium)
 * - Trading pairs (SOL/USDC, USDT/USDC)
 * - Venue names (Orca, Raydium, Meteora)
 * - Pool addresses (hex strings)
 *
 * Network queries have special handling: searching for "Solana" should
 * return pools on the Solana network, not substring-match the DEX name.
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

/** Known venue names. */
const VENUES = {
  orca: ["orca"],
  raydium: ["raydium", "ray"],
  meteora: ["meteora"],
  "pancakeswap-v3": ["pancakeswap"],
};

/**
 * Classifies a search query to understand user intent.
 *
 * Returns the most specific classification first. For example,
 * "SOL/USDC" is classified as a pair, not as generic text.
 */
export function classifySearchIntent(query: string): SearchIntent {
  const trimmed = query.trim();
  if (trimmed === "") {
    return { type: "generic", text: "" };
  }

  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();

  // Check for pair: "SOL/USDC" or "sol/usdc"
  if (trimmed.includes("/")) {
    const parts = trimmed.split("/");
    if (parts.length === 2) {
      const sym1 = (parts[0] ?? "").toUpperCase().trim(); const sym2 = (parts[1] ?? "").toUpperCase().trim();
      if (sym1.length >= 2 && sym1.length <= 10 && sym2.length >= 2 && sym2.length <= 10) {
        return { type: "pair", symbols: [sym1, sym2] };
      }
    }
  }

  // Check for pool address (40+ hex characters, case-insensitive)
  if (/^[a-zA-Z0-9]{40,}$/.test(trimmed)) {
    return { type: "address", address: trimmed };
  }

  // Check for network name
  for (const [network, keywords] of Object.entries(NETWORKS)) {
    if (keywords.some((kw) => lower === kw)) {
      return { type: "network", network: network as "solana" | "ethereum" | "other" };
    }
  }

  // Check for exact ticker match (case-insensitive)
  if (TICKERS.has(upper) && trimmed.length <= 10) {
    return { type: "ticker", ticker: upper };
  }

  // Check for venue name
  for (const [, keywords] of Object.entries(VENUES)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return { type: "generic", text: trimmed }; // Still treat as generic but venue name
    }
  }

  // Default: generic substring search
  return { type: "generic", text: trimmed };
}

/**
 * Filters results based on intent.
 *
 * Network queries must match the network.
 * Ticker queries must match the token symbol.
 * Pair queries must match both symbols.
 */
export function matchesIntent(
  row: { name: string; dex: string | null; symbols: string[] },
  intent: SearchIntent,
): boolean {
  if (intent.type === "generic") {
    // Substring match
    const lower = intent.text.toLowerCase();
    const haystack = [row.name, row.dex ?? "", ...row.symbols];
    return haystack.some((value) => value.toLowerCase().includes(lower));
  }

  if (intent.type === "network") {
    // For now, all committed pools are on Solana
    // This is a placeholder for future multi-chain support
    return intent.network === "solana";
  }

  if (intent.type === "ticker") {
    // Match any symbol that equals or contains the ticker
    return row.symbols.some((sym) => sym.toUpperCase().includes(intent.ticker));
  }

  if (intent.type === "pair") {
    // Both symbols must be present in the row
    const upper1 = intent.symbols[0].toUpperCase();
    const upper2 = intent.symbols[1].toUpperCase();
    const matches = row.symbols.map((s) => s.toUpperCase());
    
    // Check symbol array first
    if (matches.some((s) => s.includes(upper1)) && matches.some((s) => s.includes(upper2))) {
      return true;
    }
    
    // Then check name (with and without spaces around the slash)
    const nameUpper = row.name.toUpperCase();
    const patterns = [
      `${upper1}/${upper2}`,      // SOL/USDC
      `${upper1} / ${upper2}`,    // SOL / USDC
      `${upper1}  /  ${upper2}`,  // SOL  /  USDC (extra spaces)
      `${upper2}/${upper1}`,      // USDC/SOL
      `${upper2} / ${upper1}`,    // USDC / SOL
      `${upper2}  /  ${upper1}`,  // USDC  /  SOL
    ];
    
    return patterns.some((pattern) => nameUpper.includes(pattern));
  }

  if (intent.type === "address") {
    // Match pool address
    return row.name.includes(intent.address) || row.symbols.includes(intent.address);
  }

  return false;
}
