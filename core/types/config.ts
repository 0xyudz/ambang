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
  /** Documented DEX defaults, not live values. See docs/methodology.md. */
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

export type TvlBandConfig = {
  readonly lowFactor: number;
  readonly highFactor: number;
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
  readonly tvlBand: TvlBandConfig;
  readonly poolTypeByDex: PoolTypeByDexConfig;
  readonly quota: QuotaConfig;
  readonly solana: SolanaConfig;
};
