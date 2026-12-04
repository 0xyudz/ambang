/**
 * The pool's page on the venue that hosts it.
 *
 * ## Why this is a lookup table and not a URL builder
 *
 * A deep link is a promise that a URL reaches a specific page, and a wrong guess
 * is a broken promise a user discovers only after leaving the product. So every
 * entry below was **loaded in a real browser on 2026-12-04** and checked twice:
 * once that a real pool renders its own name and TVL, and once that a malformed
 * address does not. The four venues tested and what happened:
 *
 *   orca           `www.orca.so/pools/{address}`                 real: "SOL / USDC", TVL $17.4 M
 *                                                                 fake: empty page, 400, "Non-base58 character"
 *   raydium-clmm   `raydium.io/clmm/create-position/?pool_id=…`   real: "SOL / USDC", liquidity $5.3 M
 *                                                                 fake: "Application error", "Non-base58 character"
 *   meteora        `app.meteora.ag/dlmm/{address}`                real: "MU - USDC", TVL $2.80 M
 *                                                                 fake: blank fields, 400s
 *   pancakeswap    no entry. Nothing measured, so nothing offered.
 *
 * A venue absent from the table returns `unverified-venue` rather than a guess.
 * `pancakeswap-v3-solana` is absent on purpose: the product tracks one such pool
 * and its link has not been verified, so the panel says so.
 *
 * ## Why the range is not in the URL
 *
 * The brief's E1 asks for "pool and range pre-filled". The pool half is real. The
 * range half is not: five plausible parameter names were tried against Raydium
 * (`minPrice`, `maxPrice`, `lower`, `upper`, `min`, `max`, `priceLower`,
 * `priceUpper`) and **none changed the range inputs** — the page always opened at
 * its own default of 60.54–73.99. Orca's `?lower=&upper=` was worse than inert: it
 * left the range inputs empty. Meteora ignored `?lower=&upper=` entirely.
 *
 * So the link carries the pool and the copy states that the range is not carried,
 * because a URL that silently drops half of what it claims to pre-fill is the
 * kind of quiet failure this product exists to refuse.
 */
import type { Bounds } from "../engine/range/bounds.js";
import type { PoolMeta } from "../types/pool-meta.js";

/** Base58, the alphabet Solana addresses use. 32..44 characters. */
const ADDRESS_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Verified venue pages, keyed by the DEX id the snapshot records.
 *
 * The value is the prefix the pool address is appended to. Two are path suffixes
 * and one is a query value, which is why this is a full prefix rather than a
 * template with a placeholder — the shape of the URL is the venue's choice, not
 * something this module should normalise.
 */
const VENUE_PREFIX: Readonly<Record<string, string>> = {
  orca: "https://www.orca.so/pools/",
  "raydium-clmm": "https://raydium.io/clmm/create-position/?pool_id=",
  meteora: "https://app.meteora.ag/dlmm/",
};

/** Why no link could be offered. Each is a different statement to the reader. */
export type PoolUrlUnavailable = "no-dex" | "unverified-venue" | "bad-address";

export type PoolUrlOutcome =
  | { readonly kind: "link"; readonly url: string }
  | { readonly kind: "unavailable"; readonly reason: PoolUrlUnavailable };

/**
 * The pool's page on its venue, or the reason there is none.
 *
 * `dex` is `string | null` on `PoolMeta` because the API does not always name the
 * venue. `null` is reported as `no-dex` rather than mapped to a default: guessing
 * a venue would produce a link to the wrong product.
 */
export function poolPageUrl(pool: Pick<PoolMeta, "dex" | "address">): PoolUrlOutcome {
  if (pool.dex === null) return { kind: "unavailable", reason: "no-dex" };

  const prefix = VENUE_PREFIX[pool.dex];
  if (prefix === undefined) return { kind: "unavailable", reason: "unverified-venue" };

  // The address goes into a URL path or query value, so it is validated here
  // rather than trusted from a file. A malformed address would otherwise become a
  // link to a page that renders an error the reader would blame on Ambang.
  if (!ADDRESS_PATTERN.test(pool.address)) {
    return { kind: "unavailable", reason: "bad-address" };
  }

  return { kind: "link", url: `${prefix}${pool.address}` };
}

/**
 * The two bounds as the text a reader would type into the venue.
 *
 * Exported because the panel prints them, and the panel must not build price
 * strings of its own: a venue that reads prices to two decimals and a panel that
 * rounds to four would show a reader two different ranges for one position.
 */
export type RangePrefill = {
  readonly lower: string;
  readonly upper: string;
};

/** Formats a bounds pair for display and for copying. Digits are the caller's. */
export function rangePrefill(bounds: Bounds, format: (value: number) => string): RangePrefill {
  return { lower: format(bounds.lower), upper: format(bounds.upper) };
}
