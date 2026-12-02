/**
 * Raw pool JSON to `PoolMeta`.
 *
 * The mapper's job is to change shape, not to interpret. Two rules follow from
 * that and both are load-bearing:
 *
 *   1. `reserve_in_usd` stays a string. It arrives as a decimal string with more
 *      precision than a double holds, and parsing it here would mean every
 *      consumer inherited whatever rounding this file chose. The engine decides
 *      when precision is lost.
 *   2. A missing value stays missing. `null` is not `0`, and `unknown` is not a
 *      guess. The product renders `—` with a reason rather than a number nobody
 *      measured.
 */
import type { PoolMeta, PoolType } from "../../../core/types/pool-meta.js";
import type { PoolTypeByDexConfig } from "../../../core/types/config.js";
import type { FeeTier } from "../../../core/types/pool-meta.js";

/** The subset of the pool resource this mapper reads. Extra fields are ignored. */
export type RawPoolAttributes = {
  readonly address?: unknown;
  readonly name?: unknown;
  readonly pool_name?: unknown;
  readonly reserve_in_usd?: unknown;
  readonly pool_created_at?: unknown;
  readonly pool_fee_percentage?: unknown;
};

export type RawPoolRelationships = {
  readonly dex?: { readonly data?: { readonly id?: unknown } | null } | null;
};

export type RawPoolResource = {
  readonly id?: unknown;
  readonly attributes?: RawPoolAttributes;
  readonly relationships?: RawPoolRelationships;
};

export type MapPoolOptions = {
  /** Fallback fee tier when the API does not supply one. */
  readonly feeTier: FeeTier | null;
  readonly poolTypeByDex: PoolTypeByDexConfig;
};

/**
 * Converts one raw resource. Throws when the address or name is unusable: those
 * two fields identify the pool, and a pool without them cannot be displayed or
 * snapshotted, so degrading would only move the failure later.
 */
export function mapPool(raw: RawPoolResource, options: MapPoolOptions): PoolMeta {
  const attributes = raw.attributes ?? {};
  const address = requireString(attributes.address, "pool.attributes.address");
  const name = requireString(attributes.name, "pool.attributes.name");
  const dex = readPoolDex(raw);

  return {
    address,
    name,
    dex,
    type: inferPoolType(dex, options.poolTypeByDex),
    reserveInUsd: readReserve(attributes.reserve_in_usd),
    poolCreatedAt: readOptionalString(attributes.pool_created_at),
    feeTier: options.feeTier,
  };
}

function requireString(value: unknown, where: string): string {
  if (typeof value !== "string" || value === "") {
    throw new Error(`mapPool: ${where} must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value;
}

function readOptionalString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * `reserve_in_usd` is a string in every response measured. A number would be a
 * change in the API contract, so it is reported rather than coerced.
 */
function readReserve(value: unknown): string {
  if (typeof value === "string" && value !== "") return value;
  throw new Error(
    `mapPool: reserve_in_usd must be a non-empty string, got ${JSON.stringify(value)}. ` +
      "It is kept as a string so no precision is lost before the engine asks for it.",
  );
}

/**
 * The DEX id from `relationships.dex.data.id`, or `null`.
 *
 * Exported because the fee chain needs it **before** `mapPool` can run: the
 * resolved fee tier is an input to the mapper. Exporting the reader keeps one
 * definition of where the DEX comes from, instead of a second copy inside the
 * snapshot builder that could drift.
 */
export function readPoolDex(raw: RawPoolResource): string | null {
  const id = raw.relationships?.dex?.data?.id;
  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * A DEX in neither list maps to `"unknown"`.
 *
 * `"unknown"` is not a failure — it is a statement that the venue's curve is not
 * known to this build, which the UI renders conservatively. Guessing `"clmm"`
 * would silently change every IL figure; guessing `"cp"` would do the same in the
 * other direction.
 */
export function inferPoolType(dex: string | null, byDex: PoolTypeByDexConfig): PoolType {
  if (dex === null) return "unknown";
  if (byDex.clmm.includes(dex)) return "clmm";
  if (byDex.cp.includes(dex)) return "cp";
  return "unknown";
}
