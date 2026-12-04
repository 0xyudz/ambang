/**
 * Raw token-pool JSON to `RawExitRoute`.
 *
 * ## Why the mint comes from `relationships`, not from the pool name
 *
 * A pool's `name` is a display string like `SKHY / USDC`, and the tokens in it are
 * whatever the API chose to put there. Classification needs identity, so the mints
 * are read from `relationships.base_token.data.id` and `relationships.quote_token.data.id`
 * and the `solana_` prefix is stripped — that prefix is Coingecko's resource id, not
 * part of the address, and leaving it on would make every stable lookup miss.
 *
 * ## Why a missing reserve excludes the row instead of zeroing it
 *
 * A route with no usable reserve cannot contribute to a sum, and adding `0` for it
 * would silently shrink the denominator and inflate every other pool's share. The row
 * is dropped and counted, so the panel can say how many were excluded and why.
 */
import type { RawExitRoute } from "../../../core/engine/exit/exit-route.js";

/** The subset of one pool resource this mapper reads. */
type RawTokenPoolRow = {
  readonly attributes?: {
    readonly address?: unknown;
    readonly name?: unknown;
    readonly reserve_in_usd?: unknown;
  };
  readonly relationships?: {
    readonly base_token?: { readonly data?: { readonly id?: unknown } | null } | null;
    readonly quote_token?: { readonly data?: { readonly id?: unknown } | null } | null;
    readonly dex?: { readonly data?: { readonly id?: unknown } | null } | null;
  };
};

export type MapTokenPoolsResult = {
  readonly routes: readonly RawExitRoute[];
  /** Rows that could not be mapped, with the reason. Never silently dropped. */
  readonly skipped: readonly string[];
};

/**
 * Maps one page of rows.
 *
 * `symbolByMint` is passed in because symbols arrive in `included`, which is a
 * separate top-level array keyed by resource id. The caller builds it once per page;
 * this function stays a pure mapping of rows.
 */
export function mapTokenPools(
  rows: readonly unknown[],
  symbolByMint: ReadonlyMap<string, string>,
): MapTokenPoolsResult {
  const routes: RawExitRoute[] = [];
  const skipped: string[] = [];

  for (const [index, raw] of rows.entries()) {
    const mapped = mapOne(raw as RawTokenPoolRow, symbolByMint);
    if (typeof mapped === "string") skipped.push(`row ${index}: ${mapped}`);
    else routes.push(mapped);
  }

  return { routes, skipped };
}

/** A route, or the reason this row could not become one. */
function mapOne(raw: RawTokenPoolRow, symbolByMint: ReadonlyMap<string, string>): RawExitRoute | string {
  const identity = readIdentity(raw);
  if (typeof identity === "string") return identity;

  const mints = readMints(raw.relationships, identity.poolAddress);
  if (typeof mints === "string") return mints;

  const reserveUsd = readReserve(raw.attributes?.reserve_in_usd, identity.poolAddress);
  if (typeof reserveUsd === "string") return reserveUsd;

  return {
    poolAddress: identity.poolAddress,
    dex: readRelationshipId(raw.relationships?.dex),
    poolName: identity.poolName,
    reserveUsd,
    baseMint: mints.baseMint,
    quoteMint: mints.quoteMint,
    baseSymbol: symbolByMint.get(mints.baseMint) ?? null,
    quoteSymbol: symbolByMint.get(mints.quoteMint) ?? null,
  };
}

/** The pool's own address and display name, or the reason either is missing. */
function readIdentity(
  raw: RawTokenPoolRow,
): { readonly poolAddress: string; readonly poolName: string } | string {
  const address = raw.attributes?.address;
  if (typeof address !== "string" || address === "") return "pool address is missing";

  const name = raw.attributes?.name;
  if (typeof name !== "string" || name === "") return `pool ${address} has no name`;

  return { poolAddress: address, poolName: name };
}

/** Both counterparty mints, or the reason they cannot be read. */
function readMints(
  relationships: RawTokenPoolRow["relationships"],
  poolAddress: string,
): { readonly baseMint: string; readonly quoteMint: string } | string {
  const baseMint = stripResourcePrefix(readRelationshipId(relationships?.base_token));
  const quoteMint = stripResourcePrefix(readRelationshipId(relationships?.quote_token));
  if (baseMint === null || quoteMint === null) {
    return `pool ${poolAddress} is missing a base or quote token relationship`;
  }

  return { baseMint, quoteMint };
}

/**
 * The reserve, or the reason it cannot contribute.
 *
 * A non-finite or negative reserve is refused rather than zeroed: adding `0` for it
 * would silently shrink the denominator and inflate every other pool's share.
 */
function readReserve(value: unknown, poolAddress: string): number | string {
  const reserveUsd = Number(value);
  if (!Number.isFinite(reserveUsd) || reserveUsd < 0) {
    return `pool ${poolAddress} has no usable reserve_in_usd`;
  }

  return reserveUsd;
}

function readRelationshipId(
  relationship: { readonly data?: { readonly id?: unknown } | null } | null | undefined,
): string | null {
  const id = relationship?.data?.id;
  return typeof id === "string" && id !== "" ? id : null;
}

/** `solana_EPjF…` -> `EPjF…`. The prefix is Coingecko's resource id, not an address. */
export function stripResourcePrefix(id: string | null): string | null {
  if (id === null) return null;
  const prefix = "solana_";
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

/**
 * Builds the mint→symbol map from the response's `included` array.
 *
 * Symbols are display-only: they label a row in the panel and never decide a route's
 * class. A token with no `included` entry gets `null`, and the panel renders its mint
 * instead of inventing a ticker.
 */
export function symbolsFromIncluded(included: readonly unknown[]): ReadonlyMap<string, string> {
  const byMint = new Map<string, string>();

  for (const item of included) {
    const entry = item as {
      readonly type?: unknown;
      readonly attributes?: { readonly address?: unknown; readonly symbol?: unknown };
    };
    if (entry.type !== "token") continue;

    const address = entry.attributes?.address;
    const symbol = entry.attributes?.symbol;
    if (typeof address === "string" && typeof symbol === "string" && symbol !== "") {
      byMint.set(address, symbol);
    }
  }

  return byMint;
}
