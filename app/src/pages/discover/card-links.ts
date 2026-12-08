/**
 * The hrefs and display words a Discover card needs, in one place.
 *
 * ## Why the labels are a table
 *
 * The venue names come from `data/index.json` and are machine strings —
 * `pancakeswap-v3-solana`, `raydium-clmm`. A card that printed them raw would look like
 * a log file. The table maps what has been recorded and falls back to the raw value for
 * a venue nobody has added yet, which is honest: an unmapped venue is shown, not hidden.
 */

const DEX_LABELS: Readonly<Record<string, string>> = {
  orca: "Orca",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "pancakeswap-v3-solana": "PancakeSwap v3",
  "meteora-dlmm-pro": "Meteora DLMM",
  pumpswap: "PumpSwap",
  meteora: "Meteora",
};

const MECHANISM_WORDS: Readonly<Record<string, string>> = {
  clmm: "Concentrated liquidity",
  cp: "Constant product",
  unknown: "Mechanism not recorded",
};

export function dexLabel(dex: string | null): string {
  if (dex === null) return "Unknown venue";
  return DEX_LABELS[dex] ?? dex;
}

/**
 * The mechanism as a phrase.
 *
 * `null` and `"unknown"` are different facts and are worded differently: `null` means
 * there is no snapshot at all, so nothing could be identified; `"unknown"` means a
 * snapshot was recorded and nobody recorded what the mechanism is. Both are absences,
 * but only one of them is the pool's own record being incomplete.
 */
export function mechanismWord(value: string | null): string {
  if (value === null) return "Mechanism unknown";
  return MECHANISM_WORDS[value] ?? value;
}

/** A pool's own page, addressed by its pool address. */
export function poolHref(pool: string): string {
  return `#/pool/${encodeURIComponent(pool)}`;
}

/** The Planner, with this pool selected. The configurator's own route. */
export function plannerHref(pool: string): string {
  return `#/size?pool=${encodeURIComponent(pool)}`;
}
