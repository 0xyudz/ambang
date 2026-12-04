/**
 * Token logos, read from `data/tokens.json` in the browser.
 *
 * ## Why one fetch serves the whole session
 *
 * The file holds every recorded token and is a few kilobytes. It is read once and
 * cached, so a reader moving between cards does not re-download it and two cards on
 * the same screen cannot disagree about a logo.
 *
 * ## Why a missing file is an empty record, not an error
 *
 * A fresh clone has no token records, and a card without artwork is still a correct
 * card. Only a file that exists and is malformed is an error, because that means a
 * committed file is wrong — and in that case the component falls back to initials
 * rather than taking the screen down.
 *
 * ## Why the pool lookup goes through `pools`
 *
 * A card knows its pool address. Turning `SOL / USDC` into two mints would mean
 * parsing a display string, which is the mistake route classification exists to avoid.
 * The recording step read the pool's `relationships` and wrote the pair down, so the
 * card looks up the pair and then each mint.
 */
import type { PoolPair, TokenLogo } from "../../../core/types/token-logo.js";
import { isTokenLogoFile } from "./token-logo-shape.js";

const TOKENS_URL = "/data/tokens.json";

export type TokenLogoRecord = {
  readonly logos: ReadonlyMap<string, TokenLogo>;
  readonly pairs: ReadonlyMap<string, PoolPair>;
};

/** One side of a pool: the token's recorded identity, or just its mint. */
export type PoolSide = {
  readonly mint: string;
  readonly symbol: string | null;
  readonly imageUrl: string | null;
};

const EMPTY: TokenLogoRecord = { logos: new Map(), pairs: new Map() };

let cached: Promise<TokenLogoRecord> | null = null;

/** The recorded logos and pairs, read once per page load. */
export function loadTokenLogos(): Promise<TokenLogoRecord> {
  cached ??= fetchLogos().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}

/**
 * Both sides of one pool, in the order the pool's pair reads.
 *
 * Never throws: artwork is decoration, and a card whose numbers are correct must not
 * fail to render because a logo file is missing. An unreadable record and a pool with no
 * entry both produce an empty list, which the component draws as nothing.
 *
 * The symbol comes from the record rather than from the pool's display name. Splitting
 * `SOL / USDC` would be parsing a string the API composes, and the recording step
 * already knows which mint is which side.
 */
export async function poolSides(pool: string): Promise<readonly PoolSide[]> {
  try {
    const record = await loadTokenLogos();
    const pair = record.pairs.get(pool);
    if (pair === undefined) return [];

    return [side(record, pair.baseMint), side(record, pair.quoteMint)];
  } catch {
    return [];
  }
}

function side(record: TokenLogoRecord, mint: string): PoolSide {
  const logo = record.logos.get(mint);
  return {
    mint,
    symbol: logo?.symbol ?? null,
    imageUrl: logo?.imageUrl ?? null,
  };
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearTokenLogoCache(): void {
  cached = null;
}

async function fetchLogos(): Promise<TokenLogoRecord> {
  const response = await fetch(TOKENS_URL, { headers: { accept: "application/json" } });
  if (response.status === 404) return EMPTY;

  if (!response.ok) throw new Error(`Could not load ${TOKENS_URL} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!isTokenLogoFile(parsed)) throw new Error(`${TOKENS_URL} is not a valid token-logo file.`);

  return {
    logos: new Map(parsed.tokens.map((logo) => [logo.mint, logo])),
    pairs: new Map(parsed.pools.map((pair) => [pair.pool, pair])),
  };
}
