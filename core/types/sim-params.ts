import type { AmbangConfig } from "./config.js";

/**
 * What the user asked for. Everything here is a choice, not a measurement.
 *
 * `feeTier` is a number rather than a `FeeTier` because by the time parameters
 * reach the engine, the provenance question has already been answered by the
 * adapter and recorded in the snapshot. The engine computes; it does not decide
 * where a number came from.
 */
export type SimParams = {
  /** Position size in USD. */
  readonly size: number;
  /** Half-width around spot, in percent: 1..100. */
  readonly widthPct: number;
  readonly lookbackDays: number;
  readonly model: "cp" | "clmm";
  /**
   * When false, cost terms are still computed and reported in the summary, but
   * excluded from `netUsd`. The UI must say so rather than show a cost-free net
   * as if it were the real one.
   */
  readonly includeCosts: boolean;
  readonly gasUsd: number;
  /**
   * The share of the position the cost model charges the pool fee on.
   *
   * An **internal assumed conversion fraction**, not a measurement and not a
   * description of what a deposit does. `0.5` is a fixed model constant; no screen
   * offers a zap. Deposits pay no pool trading fee on Orca, Raydium CLMM or
   * PancakeSwap V3, because the fee is charged in the swap instruction — so this
   * number stands in for a quantity that really depends on the position's token
   * composition and the pool's ratio. See
   * `docs/decision-package-lp-entry-exit-validity.md`.
   */
  readonly swappedFraction: number;
  /** Fraction, not points. 0.003 means 0.30%. */
  readonly feeTier: number;
};

/** The configuration the engine is allowed to read. Never mutated. */
export type EngineConfig = AmbangConfig;
