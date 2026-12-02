/**
 * Pool identity and the one measurement the API does not provide.
 *
 * `FeeTierSource` has exactly three values. Phase 0 measured that
 * `pool_fee_percentage` is null for every Solana pool sampled (0 of 12, across
 * 7 DEXes) and that `pool_name` is a byte-identical duplicate of `name` with no
 * percentage in it. So there is no "parsed from name" source, and `api` will in
 * practice never appear on Solana. See docs/gates.md (G2).
 *
 * The consequence is deliberate: the fee is an input the user can see and edit,
 * and every rendering of it must name where the number came from.
 */

export type FeeTierSource = "api" | "dex-default" | "user";

export type PoolType = "clmm" | "cp" | "unknown";

export type FeeTier = {
  readonly value: number;
  readonly source: FeeTierSource;
};

export type PoolMeta = {
  readonly address: string;
  readonly name: string;
  readonly dex: string | null;
  readonly type: PoolType;
  /** Raw string from the API. Never coerced to a number at this boundary. */
  readonly reserveInUsd: string;
  readonly poolCreatedAt: string | null;
  /**
   * `null` when no step of the fee chain produced a value.
   *
   * Nullable on purpose. The alternative — a placeholder number — would be
   * indistinguishable from a measured fee, and the product's rule is that a
   * missing value renders as `—` with a reason, never as a number.
   */
  readonly feeTier: FeeTier | null;
};
