/**
 * Raw pool JSON to a normalized `MarketPoolRecord`.
 *
 * ## The identity rule, which is the reason this file exists
 *
 * The API identifies a pool two ways and they are not interchangeable:
 *
 *   - `data.id` is `solana_<address>` — what the *search* endpoint returns.
 *   - `attributes.address` is the raw address — what the *detail* endpoint
 *     accepts. Passing the prefixed id to the detail endpoint returns 404.
 *
 * Measured live on both endpoints. So the mapper keeps both, names which is
 * which, and never derives one from the other by string surgery on a value that
 * might not have the prefix. `splitPoolId` does the split once, in one place.
 *
 * ## Why the pair comes from `relationships` and not from the pool name
 *
 * `name` is `"SOL / USDC"`, which is display text: a token can be renamed, and a
 * name can contain a slash. The relationships carry the actual token ids, and
 * the `included` array carries their symbols. When `included` was not requested,
 * the symbol is `null` — not the substring of the name, which would be a guess
 * dressed as an observation.
 *
 * ## Why a missing pool address throws
 *
 * A record without a pool address cannot be attributed to a pool, so it cannot
 * be verified, linked, or acted on. Emitting one would put a plausible-looking
 * row on a screen with nothing behind it. Every other field may be absent; this
 * one may not.
 */
import type {
  MarketNetwork,
  MarketPoolRecord,
  Observed,
  TokenRef,
} from "../../../core/types/market-data.js";
import { absent, present } from "../../../core/market/observed.js";
import { readDecimal, readText, readTradeActivity, readVolume24h } from "./market-fields.js";
import type { RawPoolFields } from "./market-fields.js";

/** The raw resource shape, as far as this mapper reads it. */
export type RawPoolResource = {
  readonly id?: unknown;
  readonly attributes?: unknown;
  readonly relationships?: unknown;
};

/** One entry of the `included` array. */
export type RawIncluded = {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly attributes?: unknown;
};

export type MapPoolRecordInput = {
  readonly network: MarketNetwork;
  readonly resource: RawPoolResource;
  /** The `included` array from the same response, when it was requested. */
  readonly included?: readonly RawIncluded[];
  /** ISO8601 UTC, injected so the mapper reads no clock. */
  readonly retrievedAt: string;
};

/**
 * Splits a `solana_<address>` id, or reports that there is nothing to split.
 *
 * A plain `split("_")` is wrong here: it would truncate any address containing
 * an underscore, and it would silently accept a `raydium_` id as a Solana pool.
 * The prefix must be the network we asked for and the remainder must be non-empty.
 */
export function splitPoolId(
  id: unknown,
  network: MarketNetwork,
): { readonly poolId: string | null; readonly address: string | null } {
  if (typeof id !== "string") return { poolId: null, address: null };

  const prefix = `${network}_`;
  if (!id.startsWith(prefix)) return { poolId: null, address: null };

  const address = id.slice(prefix.length);
  return address === "" ? { poolId: null, address: null } : { poolId: id, address };
}

/**
 * Builds the normalized record. Freshness and completeness are supplied by the
 * caller because they depend on the request that produced this resource, not on
 * the resource itself.
 */
export function mapPoolRecord(
  input: MapPoolRecordInput,
  observed: {
    readonly freshness: MarketPoolRecord["freshness"];
    readonly completeness: MarketPoolRecord["completeness"];
    readonly provenance: MarketPoolRecord["provenance"];
    readonly origin: MarketPoolRecord["origin"];
  },
): MarketPoolRecord {
  const fields = readFields(input.resource);
  const address = requireAddress(fields, input.resource, input.network);
  const included = input.included ?? [];

  return {
    origin: observed.origin,
    network: input.network,
    poolAddress: address,
    poolId: splitPoolId(input.resource.id, input.network).poolId,
    name: readName(fields),
    dex: readDexName(input.resource, included),
    baseToken: readToken(input.resource, included, "base_token"),
    quoteToken: readToken(input.resource, included, "quote_token"),
    priceUsd: readDecimal(fields.base_token_price_usd, "base_token_price_usd"),
    liquidityUsd: readDecimal(fields.reserve_in_usd, "reserve_in_usd"),
    volumeUsd24h: readVolume24h(fields),
    fdvUsd: readDecimal(fields.fdv_usd, "fdv_usd"),
    marketCapUsd: readDecimal(fields.market_cap_usd, "market_cap_usd"),
    poolCreatedAt: readText(fields.pool_created_at, "pool_created_at"),
    poolFeePercentage: readDecimal(fields.pool_fee_percentage, "pool_fee_percentage"),
    tradeActivity: readTradeActivity(fields),
    ohlcv: absent("this record was mapped from a pool resource, which carries no candles"),
    trades: absent("this record was mapped from a pool resource, which carries no trades"),
    freshness: observed.freshness,
    completeness: observed.completeness,
    provenance: observed.provenance,
  };
}

function readFields(resource: RawPoolResource): RawPoolFields {
  if (typeof resource.attributes !== "object" || resource.attributes === null) {
    throw new Error("mapPoolRecord: resource has no `attributes` object");
  }
  return resource.attributes as RawPoolFields;
}

/**
 * The address, from `attributes.address` or from the id suffix.
 *
 * `attributes.address` wins because it is the value the detail endpoint accepts.
 * The id suffix is a fallback only: it is the same string in every response
 * measured, and a response that carried only an id should still produce a usable
 * record rather than nothing.
 */
function requireAddress(
  fields: RawPoolFields,
  resource: RawPoolResource,
  network: MarketNetwork,
): string {
  if (typeof fields.address === "string" && fields.address.trim() !== "") return fields.address;

  const fromId = splitPoolId(resource.id, network).address;
  if (fromId !== null) return fromId;

  throw new Error("mapPoolRecord: neither attributes.address nor a prefixed id was present");
}

/** `name` is preferred; `pool_name` is a byte-identical duplicate on Solana. */
function readName(fields: RawPoolFields): Observed<string> {
  const name = readText(fields.name, "name");
  if (name.present) return name;
  return readText(fields.pool_name, "pool_name");
}

/**
 * The DEX id from `relationships.dex.data.id`.
 *
 * The relationship id is the *slug* (`raydium-clmm`), while the `included` dex
 * object's `attributes.name` is the display name. The slug is what the config's
 * `poolTypeByDex` lists are keyed on, so it is what this field carries.
 */
function readDexName(resource: RawPoolResource, included: readonly RawIncluded[]): Observed<string> {
  const relationshipId = readRelationshipId(resource, "dex");
  if (relationshipId !== null) return present(relationshipId);

  const dex = included.find((entry) => entry.type === "dex");
  if (dex !== undefined) {
    const attributes = dex.attributes as { readonly name?: unknown } | undefined;
    return readText(attributes?.name, "included dex name");
  }

  return absent("the response carried neither a dex relationship nor a dex resource");
}

/**
 * One side of the pair.
 *
 * The relationship gives the token id; `included` gives the symbol and name.
 * When `include` was not requested the symbol stays `null` rather than being
 * parsed out of the pool name — a name is display text, not an identity.
 */
function readToken(
  resource: RawPoolResource,
  included: readonly RawIncluded[],
  side: "base_token" | "quote_token",
): Observed<TokenRef> {
  const tokenId = readRelationshipId(resource, side);
  if (tokenId === null) return absent(`the response carried no ${side} relationship`);

  const match = included.find((entry) => entry.type === "token" && entry.id === tokenId);
  const attributes = match?.attributes as RawTokenAttributes | undefined;

  if (typeof attributes?.address !== "string" || attributes.address === "") {
    return absent(`${side} was referenced but its token resource was not included`);
  }

  return present({
    address: attributes.address,
    symbol: textOrNull(attributes.symbol),
    name: textOrNull(attributes.name),
    imageUrl: textOrNull(attributes.image_url),
  });
}

type RawTokenAttributes = {
  readonly address?: unknown;
  readonly symbol?: unknown;
  readonly name?: unknown;
  readonly image_url?: unknown;
};

/** `null` rather than `""` for a token whose symbol was not included. */
function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Reads `<side>.data.id`, tolerating a bare string or an absent relationship. */
function readRelationshipId(resource: RawPoolResource, side: string): string | null {
  const relationships = resource.relationships as Record<string, unknown> | undefined;
  const relationship = relationships?.[side] as { readonly data?: { readonly id?: unknown } } | undefined;
  const id = relationship?.data?.id;

  return typeof id === "string" && id !== "" ? id : null;
}
