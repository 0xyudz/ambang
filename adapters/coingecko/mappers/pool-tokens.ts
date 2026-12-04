/**
 * Raw pool JSON to the two `TokenLogo`s and the pool→pair row a card needs.
 *
 * ## Why both sides come from `included`
 *
 * `included` is the only place the API publishes `image_url`, and it is keyed by the
 * token's resource id. `relationships` carries the same ids but no artwork, so reading
 * one side from each would be a way to get a logo for one token and a `null` for the
 * other on the same response.
 *
 * ## Why a missing logo is kept as `null` rather than dropping the token
 *
 * A token with no artwork is still a token the pool pairs, and a card that drew one
 * logo where the pool has two would misrepresent the pair. The `null` travels to the
 * component, which renders an initial instead of a picture.
 *
 * ## Why the pair comes from `relationships`, not from `included` order
 *
 * `included` is a set, and its order is not a documented contract — it happened to be
 * base-then-quote on every response measured, but relying on that would be reading a
 * fact the API never promised. `relationships.base_token` and `relationships.quote_token`
 * say which is which by name, so the pair is read from there and only the artwork is
 * read from `included`.
 */
import type { PoolPair, TokenLogo } from "../../../core/types/token-logo.js";
import { stripResourcePrefix } from "./token-pools.js";

/** One entry of the response's `included` array, as far as this mapper reads it. */
type RawIncludedToken = {
  readonly type?: unknown;
  readonly attributes?: {
    readonly address?: unknown;
    readonly symbol?: unknown;
    readonly image_url?: unknown;
  };
};

type RawPoolRelationships = {
  readonly base_token?: { readonly data?: { readonly id?: unknown } | null } | null;
  readonly quote_token?: { readonly data?: { readonly id?: unknown } | null } | null;
};

export type MapPoolTokensResult = {
  readonly logos: readonly TokenLogo[];
  /** The pool's two mints, or `null` when either relationship is missing. */
  readonly pair: PoolPair | null;
  /** Reasons a token could not be read. Never silently dropped. */
  readonly skipped: readonly string[];
};

export function mapPoolTokens(
  included: readonly unknown[],
  relationships: RawPoolRelationships | undefined,
  pool: string,
): MapPoolTokensResult {
  const logos: TokenLogo[] = [];
  const skipped: string[] = [];

  for (const item of included) {
    const entry = item as RawIncludedToken;
    if (entry.type !== "token") continue;

    const logo = readLogo(entry);
    if (typeof logo === "string") skipped.push(logo);
    else logos.push(logo);
  }

  return { logos, pair: readPair(relationships, pool), skipped };
}

/** One token's identity and artwork, or the reason it cannot be recorded. */
function readLogo(entry: RawIncludedToken): TokenLogo | string {
  const address = entry.attributes?.address;
  if (typeof address !== "string" || address === "") return "an included token has no address";

  return {
    mint: address,
    symbol: readOptionalString(entry.attributes?.symbol),
    imageUrl: readOptionalString(entry.attributes?.image_url),
  };
}

/**
 * The pool's two mints, or `null`.
 *
 * `null` rather than a guess: a pool whose relationships are missing cannot be added
 * to the catalogue, and inventing a pair from `included` order would attach artwork to
 * the wrong side of a name.
 */
function readPair(relationships: RawPoolRelationships | undefined, pool: string): PoolPair | null {
  const baseMint = stripResourcePrefix(readRelationshipId(relationships?.base_token));
  const quoteMint = stripResourcePrefix(readRelationshipId(relationships?.quote_token));
  if (baseMint === null || quoteMint === null) return null;

  return { pool, baseMint, quoteMint };
}

function readRelationshipId(
  relationship: { readonly data?: { readonly id?: unknown } | null } | null | undefined,
): string | null {
  const id = relationship?.data?.id;
  return typeof id === "string" && id !== "" ? id : null;
}

function readOptionalString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
