/**
 * The fee chain: three steps, and no fourth.
 *
 *   1. `attributes.pool_fee_percentage` as a non-null string  -> source "api"
 *   2. a caller-supplied override                             -> source "user"
 *   3. `config.feeTier.dexDefaults[dex]`                      -> source "dex-default"
 *
 * Step 3 is delegated to `core/fee/typical-tier.ts`, which the browser also calls
 * at read time to pre-fill the form. A snapshot records what the API said — `null`
 * for every Solana pool sampled — and that `null` is hashed evidence, so the
 * pre-fill cannot be baked into the file. One definition, used at both ends.
 *
 * ## Why the override comes before the DEX default
 *
 * The brief describes the chain as api -> dex-default -> override, and in the
 * same section requires two tests: "api beats override" and "override beats
 * dex-default". Both cannot hold in a first-match-wins chain that tries
 * dex-default before the override — if a known DEX always produced a value at
 * step 2, step 3 would be unreachable and "override beats dex-default" could
 * never be true.
 *
 * The ordering above resolves it and is the only one under which all three
 * sources are reachable. It is also the defensible order on the merits: a
 * measurement beats a user's stated value, and a user's stated value beats a
 * documented guess about the venue. A default that overrode an explicit input
 * would make the input useless.
 *
 * ## Why there is no "parse it from the pool name" step
 *
 * Phase 0 measured this and it is settled: `pool_fee_percentage` was `null` for
 * 12 of 12 Solana pools across 7 DEXes, and `pool_name` is a byte-identical copy
 * of `name` that never contains a `%`. A name-parsing branch would be dead code
 * that looks like it works. It was deleted, and `FeeTierSource` has exactly three
 * values so it cannot come back by accident. See `docs/gates.md` (G2).
 *
 * ## The unit conversion happens here, once
 *
 * The API expresses the fee as a **percentage** (`"0.25"` means 0.25%). The
 * engine wants a **fraction** (`0.0025`). Converting anywhere else means two
 * places know the unit, and one of them will eventually be wrong.
 */
import { typicalTier } from "../../../core/fee/typical-tier.js";
import type { FeeTier } from "../../../core/types/pool-meta.js";

export type FeeTierConfigLike = {
  readonly dexDefaults: Readonly<Record<string, number>>;
};

export type ResolveFeeTierInput = {
  readonly raw: unknown;
  readonly dex: string | null;
  readonly config: FeeTierConfigLike;
  readonly override: number | null;
};

/**
 * Returns the first step that produces a value, or `null` when all three fail.
 *
 * `null` is the honest answer. A default like `0.003` invented at this point
 * would be indistinguishable from a measured fee and would propagate into every
 * number on the screen.
 */
export function resolveFeeTier(input: ResolveFeeTierInput): FeeTier | null {
  const fromApi = readApiFee(input.raw);
  if (fromApi !== null) return { value: fromApi, source: "api" };

  const fromOverride = readOverride(input.override);
  if (fromOverride !== null) return { value: fromOverride, source: "user" };

  return typicalTier(input.dex, input.config);
}

/**
 * `"0.25"` -> `0.0025`.
 *
 * `"0"` is a real value: zero-fee pools exist, and treating `"0"` as missing
 * would replace a measured zero with an estimate. Only `null`, a non-string and
 * an unparseable string count as absent.
 */
function readApiFee(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  if (raw.trim() === "") return null;

  const percentage = Number(raw);
  if (!Number.isFinite(percentage)) return null;
  if (percentage < 0) return null;

  return percentage / 100;
}

/** The override is already a fraction, because it is a parameter the user typed. */
function readOverride(override: number | null): number | null {
  if (override === null) return null;
  if (!Number.isFinite(override) || override < 0) return null;
  return override;
}
