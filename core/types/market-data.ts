/**
 * The normalized market-data contract.
 *
 * This is the shape every CoinGecko-derived record must have before any product
 * surface may read it. It exists as one type rather than per-screen shapes
 * because the product's honesty rule is a property of the *record*, not of the
 * screen: a value is either measured, or it is absent with a reason, and the
 * record says which. A screen that had to reconstruct that from raw JSON would
 * eventually render a missing figure as a zero.
 *
 * ## Why `Observed<T>` instead of `T | null`
 *
 * `null` is not self-explaining. A reader of `reserveUsd: null` cannot tell
 * whether the API omitted the field, reported it as null, or whether Ambang
 * failed to parse it — and those are three different findings. `Observed`
 * forces the producer to name which one, and `absent()` in
 * `adapters/coingecko/mappers/market-fields.ts` refuses an empty reason.
 *
 * ## Why decimals stay strings
 *
 * `reserve_in_usd` arrives as a decimal string with more precision than a
 * double holds. Parsing it here would mean every consumer inherited whatever
 * rounding this layer chose, and the engine is the layer that is allowed to
 * decide when precision is lost. Same rule as `PoolMeta.reserveInUsd`.
 *
 * ## Why the four origins are a closed union
 *
 * "Live" is a claim about *when* the bytes were read, and it is the claim most
 * easily inflated: a cached response is still real CoinGecko data, so calling it
 * live feels harmless. It is not harmless — a reader who is told a price is live
 * will act on a stale number. `core/market/origin.ts` owns the labels, and
 * `mayClaimLive` is the single predicate that says which origin may print the
 * word.
 */
import type { Candle } from "./candle.js";

/** CoinGecko's network slug. Only Solana is in scope for this build. */
export type MarketNetwork = "solana";

/**
 * Where a record came from.
 *
 * `committed-snapshot` is the existing `data/*.json` path, not a CoinGecko
 * response: it is a file a judge can read, and it must never be described as a
 * live reading. `derived` is anything Ambang computed from the other three.
 */
export type DataOrigin = "live" | "cached-live" | "committed-snapshot" | "derived";

export type FreshnessStatus = "fresh" | "stale" | "unknown";

export type CompletenessStatus = "complete" | "incomplete";

/**
 * A value that is present, or absent with a reason that names why.
 *
 * The absent branch carries a machine-stable-ish sentence rather than an enum so
 * a new reason can be added without widening a union every consumer must match.
 * `formatMissing` renders it as an em dash; the reason is the component's job.
 */
export type Observed<T> =
  | { readonly present: true; readonly value: T }
  | { readonly present: false; readonly reason: string };

/** One side of a pool's pair, as the API identifies it. */
export type TokenRef = {
  readonly address: string;
  /** `null` when the token resource was not requested; never invented from the pair name. */
  readonly symbol: string | null;
  readonly name: string | null;
};

/**
 * How long ago the bytes were read, and whether that is inside the caller's window.
 *
 * Deliberately measured from `retrievedAt` and not from `sourceTimestamp`. The
 * question "is this live?" is about our read, not about the observation: a pool
 * whose last trade was an hour ago is still a live reading of that pool.
 * `sourceTimestamp` travels on the record separately, so a consumer that needs
 * the observation instant can read it without conflating the two.
 */
export type Freshness = {
  readonly status: FreshnessStatus;
  /** Milliseconds since retrieval. `null` when the status is `unknown`, never `0`. */
  readonly ageMs: number | null;
  /** Why the status is what it is. `null` only when `fresh`. */
  readonly reason: string | null;
};

/**
 * Whether the caller has seen the whole result set.
 *
 * The API has no "last page" signal on search — measured live: page 20 still
 * returns 20 fresh rows — so a page cap hit is `incomplete` with a reason, not a
 * silent claim of exhaustiveness. See `core/market/completeness.ts`.
 */
export type Completeness = {
  readonly status: CompletenessStatus;
  /** Why the result is partial. `null` only when `complete`. */
  readonly reason: string | null;
  readonly pages: number;
};

/**
 * One request that contributed to a record.
 *
 * The API key is not here and cannot be: it travels in a header the recorder
 * never sees. `params` are the values actually sent, so a provenance list cannot
 * drift from the request that produced it.
 */
export type MarketProvenance = {
  /** Stable id of the upstream, e.g. `coingecko-onchain`. */
  readonly sourceId: string;
  readonly path: string;
  readonly params: Readonly<Record<string, string | number | boolean>>;
  /** ISO8601 UTC, when the response arrived. */
  readonly retrievedAt: string;
  /** The upstream's own timestamp for the observation, when it supplies one. */
  readonly sourceTimestamp: string | null;
  readonly status: number;
};

/** 24h trade counts, per side. Absent rather than zero when the API omits them. */
export type TradeActivity = {
  readonly buys: Observed<number>;
  readonly sells: Observed<number>;
  readonly uniqueTraders: Observed<number>;
};

/** One executed trade, reduced to the fields a liquidity observation reads. */
export type MarketTrade = {
  readonly blockTimestamp: string;
  readonly kind: string;
  /** Decimal string, kept as a string for the same reason as `liquidityUsd`. */
  readonly volumeUsd: Observed<string>;
  readonly priceFromUsd: Observed<string>;
  /** The API's own flag. Passed through, never recomputed. */
  readonly isAnomalous: boolean;
};

/**
 * One pool's market data, normalized.
 *
 * Every field is `Observed` except the identity fields, the metadata, and the
 * `origin`. Identity is not optional: a record without a pool address is not a
 * record, and the mapper throws rather than emitting one.
 */
export type MarketPoolRecord = {
  readonly origin: DataOrigin;
  readonly network: MarketNetwork;
  /** Raw on-chain address — the form the detail endpoint accepts. */
  readonly poolAddress: string;
  /** The API's `solana_`-prefixed id, kept only because it is what search returns. */
  readonly poolId: string | null;
  readonly name: Observed<string>;
  readonly dex: Observed<string>;
  readonly baseToken: Observed<TokenRef>;
  readonly quoteToken: Observed<TokenRef>;
  /** Base token price in USD, as the API's decimal string. */
  readonly priceUsd: Observed<string>;
  readonly liquidityUsd: Observed<string>;
  readonly volumeUsd24h: Observed<string>;
  readonly fdvUsd: Observed<string>;
  readonly marketCapUsd: Observed<string>;
  readonly poolCreatedAt: Observed<string>;
  /** `null` upstream for every Solana pool measured. See docs/gates.md (G2). */
  readonly poolFeePercentage: Observed<string>;
  readonly tradeActivity: Observed<TradeActivity>;
  readonly ohlcv: Observed<readonly Candle[]>;
  readonly trades: Observed<readonly MarketTrade[]>;
  readonly freshness: Freshness;
  readonly completeness: Completeness;
  readonly provenance: readonly MarketProvenance[];
};
