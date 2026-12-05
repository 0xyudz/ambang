/**
 * The domain type for configuration. The values live in `config/config.json`;
 * this file only declares the shape they must have.
 *
 * Nothing here is optional. A missing tunable is a bug, not a default: silently
 * falling back to a number hidden in code is how "no hardcoded values" quietly
 * stops being true.
 */

export type Clamp = {
  readonly min: number;
  readonly max: number;
};

export type FeeTierConfig = {
  /**
   * One commonly-used tier per DEX id, as a **starting point** for the user, never
   * a claim about a specific pool.
   *
   * It cannot be a claim about a pool, and that is a documented fact rather than a
   * limitation of this table: Raydium CLMM publishes four tiers (0.01%, 0.05%,
   * 0.25%, 1%) bound to an `AmmConfig` chosen at pool creation, Orca publishes
   * tiers from 0.01% to 2% and states that each tier for a pair is a *separate
   * pool*, and PancakeSwap v3 on Solana lists seventeen. So "the DEX default" does
   * not exist, and the UI says "a typical tier for this venue, not your pool's
   * tier" instead. See `core/format/fee-source.ts` and `docs/methodology.md`.
   *
   * Keys are Coingecko DEX ids, which are not the same namespace as a venue's
   * brand name: `raydium` is the constant-product venue and `raydium-clmm` the
   * concentrated one, so both need an entry.
   */
  readonly dexDefaults: Readonly<Record<string, number>>;
  readonly min: number;
  readonly max: number;
};

export type CostsConfig = {
  readonly swapFee: number;
  readonly gasUsd: number;
  readonly slippageCoefficient: number;
  readonly slippageCap: number;
};

export type ClampsConfig = {
  readonly widthPct: Clamp;
  readonly size: Clamp;
  readonly lookbackDays: Clamp;
  readonly feeTier: Clamp;
  readonly slippage: Clamp;
  readonly gasUsd: Clamp;
};

export type ScoreWeights = {
  readonly timeInRange: number;
  readonly feeCoversCost: number;
  readonly drawdown: number;
  readonly costRatio: number;
};

export type ScoreBands = {
  readonly safe: number;
  readonly borderline: number;
};

export type ScoreConfig = {
  readonly weights: ScoreWeights;
  readonly bands: ScoreBands;
};

export type CurveConfig = {
  readonly minWidthPct: number;
  readonly maxWidthPct: number;
  readonly stepPct: number;
  readonly plateauTolerance: number;
};

export type RollingConfig = {
  readonly horizonDays: number;
  readonly minEntryDates: number;
};

/**
 * The window-stability grid: which widths to test, against which period lengths.
 *
 * These are configuration rather than constants because the grid's size is a
 * product decision with a cost attached — every cell runs one simulation per
 * starting point — and because a judge should be able to see the exact widths the
 * profile claims to have measured without reading a component.
 *
 * `widthsPct` is a hand-picked list, not a range with a step. The interesting
 * widths are not evenly spaced: the difference between ±1% and ±2% changes the
 * answer more than the difference between ±50% and ±99%, so a uniform step would
 * spend most of its budget on the flat right-hand side.
 *
 * There is deliberately **no sampling budget**. Every starting point in the
 * snapshot is measured. An earlier version sampled with an even stride, and the
 * published width moved with the budget (Raydium ±30% at 20 windows, ±15% at 60),
 * which made the number a property of the sampler rather than of the pool.
 */
export type StabilityConfig = {
  readonly widthsPct: readonly number[];
  readonly windowDays: readonly number[];
  readonly minWindowsPerCell: number;
  /**
   * The survival share at which a width is called stable. A share rather than a
   * count, because the cells have different sample sizes and a count would make
   * long windows look worse purely for having fewer of them.
   */
  readonly survivalTarget: number;
};

/**
 * The exit-dependency scan: which mints count as a stable exit, and how deep to page.
 *
 * ## Why the stable list is configuration and not a literal in the engine
 *
 * "Stable" is an external fact about a token, not a property of this codebase, and
 * it changes. The list is by **mint address**, never by symbol: a symbol is a string
 * anyone can reuse, so classifying by symbol would let a token call itself `USDC`
 * and be counted as an exit. The address is the identity.
 *
 * ## Why `maxPages` is bounded and disclosed
 *
 * The token→pools endpoint pages 20 rows at a time and publishes no last page. A
 * bounded scan is affordable and its omission is measurable: every pool it misses
 * is smaller than the smallest it saw, so the share it reports is an upper bound.
 * `core/engine/exit/exit-dependency.ts` carries that flag through, and the copy
 * says "at most", never "exactly".
 */
export type ExitDependencyConfig = {
  /** Mints that count as a stable exit route. Keys are base58 mint addresses. */
  readonly stableMints: Readonly<Record<string, string>>;
  /** Pages of 20 pools to read per token. */
  readonly maxPages: number;
};

export type TvlBandConfig = {
  readonly lowFactor: number;
  readonly highFactor: number;
};

/**
 * The wrapper-basis scan: how liquid a wrapper must be before it is allowed to
 * anchor the comparison.
 *
 * ## Why a floor exists at all
 *
 * One wrapper of the tracked assets reported a zero 24-hour volume, and another
 * reported an eight-digit one. A price printed by a market nobody traded is not
 * evidence of what the asset is worth, so a thin wrapper's quote is excluded
 * rather than averaged in. Without the floor, the widest spread the feature could
 * report would be produced by the least meaningful row in the table.
 *
 * ## Why it is configuration
 *
 * The floor is a judgement about market quality, not a fact about the codebase, and
 * a reader is entitled to see the exact number that decided which venues counted.
 * It is copied into every recorded scan so an old scan is never re-interpreted
 * under a new floor.
 */
export type WrapperBasisConfig = {
  /** Minimum 24-hour volume, in USD, for a wrapper's price to be counted. */
  readonly minLiquidityUsd: number;
};

/**
 * Which DEX ids are concentrated-liquidity venues and which are
 * constant-product venues.
 *
 * This is configuration rather than code because it is an external fact that
 * changes when Coingecko adds a DEX. A list compiled into a mapper would be a
 * fact frozen at build time with no way to correct it.
 *
 * A DEX in neither list maps to `"unknown"`, which the product renders with a
 * conservative label. That is deliberate: a wrong `"clmm"` silently changes every
 * IL number, while an `"unknown"` is visible and honest.
 *
 * Only DEX ids whose model is stated by the name or is unambiguous are listed.
 * `meteora` is deliberately absent: the id does not say whether it is the DLMM or
 * the legacy AMM, and guessing would mislabel the model.
 */
export type PoolTypeByDexConfig = {
  readonly clmm: readonly string[];
  readonly cp: readonly string[];
};

export type QuotaConfig = {
  readonly maxCallsPerRun: number;
  readonly requestsPerSecond: number;
};

/**
 * How long the memo transaction waits before the writer stops waiting for a
 * confirmation. The value is the RPC commitment level, not a timeout: a timed
 * out confirmation is still a sent transaction, and `writeMemo` says so.
 */
export type SolanaCommitment = "processed" | "confirmed" | "finalized";

/**
 * The on-chain receipt settings.
 *
 * `memoPrefix` lives here rather than in `memo.ts` so the writer and the reader
 * cannot drift: both are handed the same string, and changing the on-chain
 * format is a config edit with one obvious place. `minBalanceSol` is a refusal
 * threshold, not a target — running out of SOL mid-demo is worse than not
 * stamping at all.
 */
export type SolanaConfig = {
  readonly memoPrefix: string;
  readonly commitment: SolanaCommitment;
  readonly minBalanceSol: number;
};

export type AmbangConfig = {
  readonly version: string;
  readonly feeTier: FeeTierConfig;
  readonly costs: CostsConfig;
  readonly clamps: ClampsConfig;
  readonly score: ScoreConfig;
  readonly curve: CurveConfig;
  readonly rolling: RollingConfig;
  readonly stability: StabilityConfig;
  readonly exitDependency: ExitDependencyConfig;
  readonly wrapperBasis: WrapperBasisConfig;
  readonly tvlBand: TvlBandConfig;
  readonly poolTypeByDex: PoolTypeByDexConfig;
  readonly quota: QuotaConfig;
  readonly solana: SolanaConfig;
};
