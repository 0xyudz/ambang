/**
 * Wrapper basis: whether the price this pool quotes is the asset's price, or one
 * wrapper's price.
 *
 * ## The question
 *
 * A tokenized stock does not trade as one token. Micron's tokenized form exists as
 * eleven separate wrappers across ten issuers, and the tracked pool holds exactly
 * one of them. Each wrapper is priced by its own market. So "what is this position
 * worth" has a denominator the price series cannot supply, and a range drawn around
 * one wrapper's price is not a range around the asset.
 *
 * The feature answers one question about the **venue**: is the wrapper this pool
 * holds trading away from the same asset's other wrappers, and by how much.
 *
 * ## Why the subject is the venue and not the token
 *
 * The product's one-question contract forbids scoring a token. Nothing here does:
 * a wide basis is not "this asset is mispriced", it is "this pool's unit of account
 * is priced differently from the other units of the same asset". A position in the
 * most expensive wrapper and a position in the cheapest are different positions
 * even though the underlying is identical.
 *
 * ## Why every figure is a spread and never a premium to "the real price"
 *
 * Coingecko states that RWA values reflect the **aggregated onchain tokenized
 * market, not the underlying asset's spot market**. So there is no "true" share price
 * in this data to compare against. The only defensible figure is the dispersion
 * *between wrappers*, and the copy must never call the gap a premium over the stock.
 *
 * ## Why the spread is a floor and not a point
 *
 * Two bounds compose, and both point the same way:
 *
 *   1. The wrapper catalogue pages, so the cheapest wrapper may not have been read.
 *   2. The price snapshot is bounded by `minLiquidityUsd`, so the cheapest
 *      *liquid* wrapper may not be the cheapest wrapper.
 *
 * Excluding a cheaper wrapper can only raise the low price and therefore shrink the
 * measured spread. So the published figure is a **lower bound** on the true
 * dispersion, and every sentence says "at least".
 */

/** One wrapper of the same asset, as observed at one instant. */
export type WrapperQuote = {
  /** Coingecko coin id, which is also the RWA `tokens[].id`. */
  readonly coinId: string;
  readonly symbol: string;
  readonly name: string;
  /** The issuer's id, e.g. `backpack-securities-ecosystem`. */
  readonly issuerId: string | null;
  readonly issuerName: string | null;
  /** Price in USD, or `null` when the API published none. */
  readonly priceUsd: number | null;
  /** 24-hour volume in USD, or `null` when the API published none. */
  readonly volumeUsd: number | null;
  /** The mint on this network, or `null` when the wrapper does not exist here. */
  readonly mint: string | null;
  /** `true` when `mint` equals the mint this pool holds. */
  readonly isThisPool: boolean;
  /**
   * `true` when the wrapper cleared `minLiquidityUsd` **and** carried a price.
   *
   * Kept as a field rather than recomputed at render time because the floor that
   * produced it is recorded in the scan: a reader must be able to see which rule
   * decided a row counted.
   */
  readonly counted: boolean;
};

/**
 * Why a basis could not be stated.
 *
 * Each is a different sentence and none is a zero. `no-sibling-wrapper` is the
 * ordinary case for a pair whose token is issued once on this network, so there is
 * nothing to compare and the panel says so instead of implying the basis is zero.
 *
 * `this-pool-not-counted` is the interesting one: the reader's own wrapper exists in
 * the catalogue but its market was too thin to price, so a spread computed from the
 * other wrappers would not describe the position the reader is actually in.
 */
export type WrapperBasisUnavailable =
  | "not-a-tokenized-asset"
  | "no-sibling-wrapper"
  | "this-pool-not-counted"
  | "too-few-quotes";

export type WrapperBasis = {
  /** The RWA the pool's token belongs to, or `null` when it is not a tokenized asset. */
  readonly rwaId: string | null;
  readonly rwaName: string | null;
  readonly rwaAssetType: string | null;
  /** The coin id the pool's mint resolved to. */
  readonly coinId: string | null;
  readonly coinSymbol: string | null;
  /** The wrapper this pool holds, or `null` when it was not in the catalogue. */
  readonly thisWrapper: WrapperQuote | null;
  /**
   * `thisWrapper.priceUsd / cheapestCounted.priceUsd - 1`, as a percentage.
   *
   * Positive means this pool's wrapper is the dearer unit of account. **A lower
   * bound** on the true dispersion, for the reason in this file's header. `null`
   * when it cannot be stated.
   */
  readonly spreadPct: number | null;
  /** The cheapest wrapper that cleared the floor, or `null` when none did. */
  readonly cheapest: WrapperQuote | null;
  /** The dearest wrapper that cleared the floor, or `null` when none did. */
  readonly dearest: WrapperQuote | null;
  /** Every wrapper of the asset, counted or not, cheapest first, unpriced last. */
  readonly quotes: readonly WrapperQuote[];
  /** How many wrappers cleared the floor. */
  readonly countedCount: number;
  /** The floor in force when this scan was taken. */
  readonly minLiquidityUsd: number;
  /** `true` when the wrapper catalogue hit its page limit. */
  readonly truncated: boolean;
  /** `null` when a spread was stated. */
  readonly unavailable: WrapperBasisUnavailable | null;
};

/**
 * A recorded basis scan, as committed to `data/basis/{rwaId}.json`.
 *
 * ## Why the wrapper catalogue is stored, not just the spread
 *
 * The spread is arithmetic on two prices, so storing only the answer would make it
 * unverifiable: a reader could not check which wrappers were in the set, nor which
 * one was excluded for thin trading. The committed file is the evidence, and the
 * published figure is derived from it in the browser by the same engine function
 * the tests exercise.
 *
 * ## Why `minLiquidityUsd` is copied into the file
 *
 * The countability rule depends on the floor in force at record time. If the config
 * changed, an old scan would silently be re-interpreted under the new floor and its
 * spread would move without anything on disk changing.
 *
 * ## Why there is no `thisPool` here
 *
 * The scan is a property of the **asset's wrapper market**: every wrapper of the
 * same underlying. Two positions in two wrappers of the same asset read the same
 * file. Which wrapper is under test is a read-time parameter, exactly as the exit
 * scan treats the pool.
 */
export type WrapperBasisScan = {
  readonly schemaVersion: 1;
  readonly network: string;
  readonly rwaId: string;
  readonly rwaName: string;
  readonly rwaAssetType: string;
  readonly fetchedAt: string;
  /** The floor that was in force when this scan was taken. */
  readonly minLiquidityUsd: number;
  /** `true` when the catalogue fetch hit its page limit. */
  readonly truncated: boolean;
  readonly quotes: readonly {
    readonly coinId: string;
    readonly symbol: string;
    readonly name: string;
    readonly issuerId: string | null;
    readonly issuerName: string | null;
    readonly priceUsd: number | null;
    readonly volumeUsd: number | null;
    readonly mint: string | null;
  }[];
  /** Wrappers that could not be mapped, with the reason. Never silently dropped. */
  readonly skipped: readonly string[];
};

/**
 * One pool's entry in the basis catalogue, `data/basis/index.json`.
 *
 * Records which asset a recorded pool belongs to, so a reader holding a pool address
 * can find the scan without parsing the pool's display name.
 */
export type WrapperBasisIndexEntry = {
  readonly pool: string;
  /** The pool's non-stable mint, which is the side the wrapper identity lives on. */
  readonly tokenMint: string;
  readonly coinId: string;
  readonly rwaId: string;
  readonly fetchedAt: string;
};
