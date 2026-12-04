/**
 * Shape check for the recorded token-logo file.
 *
 * ## Why a malformed row is an error rather than a skipped row
 *
 * Every card reads this file, and a row that is *nearly* right — a `mint` that is a
 * number, an `imageUrl` that is an empty string — would render a broken `<img>` or a
 * logo attached to the wrong token. Both are worse than a visible error, because the
 * card's numbers would still look correct while its identity was wrong.
 *
 * ## Why `imageUrl` may be `null`
 *
 * The API publishes no artwork for some tokens, and that is a fact about the token
 * rather than a broken file. `null` says so; the component draws an initial.
 *
 * ## Why `pools` is checked too
 *
 * A card holds a pool address and no mint. If the `pools` array were missing, every
 * card would silently render two initials instead of two logos, which looks like the
 * API having no artwork rather than a broken record. The array is required for that
 * reason.
 */
import type { PoolPair, TokenLogo, TokenLogoFile } from "../../../core/types/token-logo.js";

export function isTokenLogo(value: unknown): value is TokenLogo {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.mint === "string" && value.mint !== "",
    value.symbol === null || typeof value.symbol === "string",
    value.imageUrl === null || (typeof value.imageUrl === "string" && value.imageUrl !== ""),
  ];

  return checks.every(Boolean);
}

export function isPoolPair(value: unknown): value is PoolPair {
  if (!isRecord(value)) return false;

  const checks: readonly boolean[] = [
    typeof value.pool === "string" && value.pool !== "",
    typeof value.baseMint === "string" && value.baseMint !== "",
    typeof value.quoteMint === "string" && value.quoteMint !== "",
  ];

  return checks.every(Boolean);
}

/** The whole file, so a reader learns the schema version it was written under. */
export function isTokenLogoFile(value: unknown): value is TokenLogoFile {
  if (!isRecord(value)) return false;

  const header: readonly boolean[] = [
    value.schemaVersion === 1,
    typeof value.network === "string" && value.network !== "",
    typeof value.fetchedAt === "string" && value.fetchedAt !== "",
    Array.isArray(value.tokens),
    Array.isArray(value.pools),
  ];
  if (!header.every(Boolean)) return false;

  const tokens = value.tokens as readonly unknown[];
  const pools = value.pools as readonly unknown[];
  return tokens.every(isTokenLogo) && pools.every(isPoolPair);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
