/**
 * The entry cost, taken apart into the three things it is actually made of.
 *
 * ```
 * entryCost = size · chargedRate · swappedFraction   ← pool-fee term
 *           + size · slippagePct                     ← slippage term
 *           + gasUsd                                 ← gas term
 * ```
 *
 * Those three terms sum to `Summary.entryCost` exactly, which is the property
 * that makes this a breakdown rather than a second opinion. A presentation that
 * did not add up to the figure above it would be a different number wearing the
 * same name.
 *
 * ## Why the rate is `chargedRate` and not the pool's tier
 *
 * This is the finding of `docs/decision-package-lp-entry-exit-validity.md`, and
 * getting it wrong here would undo the whole point of the panel.
 *
 * The engine charges `config.costs.swapFee` — a configured constant — while the
 * revenue line credits `params.feeTier`, the pool's tier. A24b would make those
 * one number, and A24b is **not implemented**. So the rate this breakdown
 * reports as charged is the constant, and the pool's tier is reported beside it
 * as a separate fact, including the case where the two disagree.
 *
 * Printing the pool's tier as the charged rate would make the panel describe a
 * run that did not happen. That is precisely the conflation A24a exists to
 * remove, so the two are never merged here.
 *
 * ## Why the row is not called "Pool fee"
 *
 * "Pool fee" read as a fee the pool charged this position. On three of the four
 * tracked venues a deposit pays no pool fee at all, and on the fourth (Meteora)
 * the fee is a composition fee on an imbalanced active-bin delta that this model
 * cannot express. The row is therefore labelled `POOL_FEE_LABEL` —
 * "Configured conversion cost" — and its detail is worded as a **configured
 * conversion-rate assumption**. Both are constants here rather than typed into a
 * component, so the label and the sentence cannot drift apart.
 */
import { formatPct } from "./pct.js";
import { formatUsd } from "./usd.js";

/**
 * The row's label.
 *
 * **Not "Pool fee".** The amount is `config.costs.swapFee` applied to an assumed
 * fraction — a configured model assumption. "Pool fee" read as a fee the pool
 * charged the position, and on three of the four tracked venues a deposit pays no
 * pool fee at all; on the fourth (Meteora) the fee is a composition fee on an
 * imbalanced active-bin delta this model cannot express. The label therefore names
 * what the number is: a conversion cost the model configured.
 *
 * Exported so the rendering tests can pin the exact string rather than a substring
 * that a later edit could satisfy accidentally.
 */
export const POOL_FEE_LABEL = "Configured conversion cost";

/**
 * The sentence the pool-fee component must carry.
 *
 * Required verbatim by the owner's authorization. It names the term as a
 * **configured assumption**, because that is exactly what it is: the percentage
 * is `config.costs.swapFee`, a constant `computeSwapCost` applies, and it is not
 * a verified pool-specific fee tier.
 *
 * ## Why "at the pool's rate" had to go
 *
 * The wording it replaces was "Assumed conversion at the pool's rate." That read
 * as though the rate had been read off the pool. It had not — and the sentence
 * could not be repaired by adding a parenthetical, because the assertion was in
 * the main clause.
 *
 * ## The two keys that coincide here
 *
 * Two different configuration keys are involved and they are not the same fact:
 *
 *   - `config.costs.swapFee` — the rate `computeSwapCost` charges. This is the
 *     number printed above the row.
 *   - `config.feeTier.dexDefaults[dex]` — the venue-typical reference the rate is
 *     compared against. Separate information, shown only in the trailing clause.
 *
 * On the committed fixture both hold `0.0025`, so the row prints `0.25%` twice
 * and a reader will assume one was derived from the other. Nothing was: the
 * agreement is a coincidence of configuration. The wording below has to survive
 * both keys changing independently, which is why the tests move them separately.
 */
export const POOL_FEE_CLAIM = "Configured conversion-rate assumption.";

/**
 * Where the printed percentage comes from.
 *
 * Requirement 1 of the authorization: the displayed rate is the configured cost
 * assumption used by `computeSwapCost`, not a value read from the pool. Stated
 * separately from the claim because the claim names the *kind* of quantity and
 * this names its *source*; a reader who sees only one of them would still be
 * guessing about the other.
 */
export const POOL_FEE_SOURCE =
  "The percentage is a configured model input, not read from this pool.";

/**
 * What the term is not.
 *
 * Requirement 5: the model does not claim this is a measured deposit fee, a
 * withdrawal fee, or an actual swap execution cost. The three forbidden framings
 * are spelled as one negated clause so a later edit has to delete the whole
 * sentence rather than mistype one word. It is appended to every pool-fee row, in
 * every provenance branch.
 */
export const POOL_FEE_DISCLAIMER =
  "not a measured deposit fee, withdrawal fee or swap execution cost";

/** What the slippage term is, and the one thing it must never be called. */
export const SLIPPAGE_CLAIM = "depth-based estimate, not a quote";

/** What the gas term is: a configured number, not an observed network cost. */
export const GAS_CLAIM = "configured constant, not a measured network cost";

export type CostComponentId = "pool-fee" | "slippage" | "gas";

/**
 * What the panel is allowed to claim about the pool's own tier.
 *
 * This is a discriminated union rather than a `FeeTier | null` because the three
 * cases must never be renderable by the same branch. A venue-typical tier and a
 * measured tier are different kinds of fact, and the defect this replaces was
 * exactly that: one sentence said "the pool tier" and then admitted in a
 * parenthetical that it was not the pool's tier. Modelling the distinction here
 * means the "measured" wording is unreachable from a venue-typical value.
 *
 * `user` is deliberately absent. A number the reader typed is a fact about the
 * input, not about the pool, so it classifies as `unknown` — the substitution
 * `fee-source.ts` forbids.
 */
export type PoolTierReference =
  | { readonly kind: "measured"; readonly value: number }
  | { readonly kind: "venue-typical"; readonly value: number }
  | { readonly kind: "unknown" };

/**
 * One row of the breakdown.
 *
 * The amount and the reason are a **discriminated pair**: a term either has a
 * number or has a reason it does not, and never both and never neither. Modelling
 * it as `amount: number | null` plus `reason: string | null` would let a caller
 * produce a dash with no explanation, and the renderer would then have to invent
 * one — which is the fallback this product forbids.
 *
 * `detail` is the claim printed beside the amount and is always present, because
 * a row whose provenance is missing is still a row making an assumption. It is
 * the **bare** claim: the row's label is rendered by the view from `label`, so a
 * padded `labelledLine` here would print the label twice.
 */
export type CostComponent = {
  readonly id: CostComponentId;
  readonly label: string;
  readonly detail: string;
} & (
  | { readonly amountUsd: number; readonly missingReason: null }
  | { readonly amountUsd: null; readonly missingReason: string }
);

export type CostBreakdownInput = {
  readonly sizeUsd: number;
  readonly swappedFraction: number;
  /** `config.costs.swapFee` — the rate the engine actually charged. */
  readonly chargedRate: number;
  /**
   * The pool's own tier, classified by what the product can actually claim. `unknown`
   * when neither the snapshot nor the venue table provides one.
   */
  readonly poolTier: PoolTierReference;
  /** The engine's slippage estimate as a fraction, or `null` when unreproducible. */
  readonly slippagePct: number | null;
  readonly gasUsd: number;
  /** `Summary.entryCost` — the one leg this breakdown takes apart. */
  readonly entryCostUsd: number;
  /** `Summary.exitCost` — the second leg, so the panel can relate itself to the card. */
  readonly exitCostUsd: number;
};

export type CostBreakdown = {
  readonly components: readonly CostComponent[];
  /** One leg. The card's own `entry/exit` figure is two of these. */
  readonly totalUsd: number;
  /** `entryCost + exitCost`, which is the number the card actually prints. */
  readonly combinedUsd: number;
  /** Whether the components sum to `totalUsd` within float tolerance. */
  readonly sums: boolean;
};

/** Terms within this much of the total are treated as adding up. */
const SUM_TOLERANCE = 1e-9;

/**
 * Builds the three rows and checks that they add up.
 *
 * The check is not decoration. If a future edit changed one term without the
 * other, this panel would quietly print three plausible numbers beside a fourth
 * that was not their sum — the exact failure mode a breakdown is supposed to
 * make impossible.
 *
 * ## Why the combined figure is carried rather than left to the reader
 *
 * The card prints `including entry/exit cost $2.72`, which is **two** legs. This
 * panel breaks down one leg, because entry and exit are the same expression. If
 * the panel showed only `$1.36` and said nothing, a reader comparing the two
 * numbers would reasonably conclude one of them was wrong. Carrying both lets the
 * panel state the relationship instead of leaving it to be guessed.
 */
export function costBreakdown(input: CostBreakdownInput): CostBreakdown {
  const components = [poolFeeComponent(input), slippageComponent(input), gasComponent(input)];
  const sum = components.reduce((total, part) => total + (part.amountUsd ?? 0), 0);

  return {
    components,
    totalUsd: input.entryCostUsd,
    combinedUsd: input.entryCostUsd + input.exitCostUsd,
    sums: Math.abs(sum - input.entryCostUsd) <= SUM_TOLERANCE * Math.max(1, input.entryCostUsd),
  };
}

/**
 * The pool-fee term: a configured rate, applied to an assumed fraction.
 *
 * The sentence is assembled from five parts, in the order the authorization
 * requires them, because each answers a question the next would otherwise leave
 * open:
 *
 *   1. `POOL_FEE_CLAIM` — what kind of quantity this is: a configured assumption.
 *   2. `POOL_FEE_SOURCE` — where the percentage came from: the model, not the pool.
 *   3. the arithmetic — the rate applied to the conversion fraction and the size.
 *   4. `rateClause` — the venue-typical reference, and what it is not.
 *   5. `POOL_FEE_DISCLAIMER` — the three framings the term must never carry.
 *
 * Parts 1, 2 and 5 are constants spliced in unconditionally. Only the arithmetic
 * and the reference clause vary, so a provenance branch cannot drop a disclaimer
 * by forgetting to repeat it.
 */
function poolFeeComponent(input: CostBreakdownInput): CostComponent {
  const amount = input.sizeUsd * input.chargedRate * input.swappedFraction;
  const applied =
    `${formatPct(input.chargedRate)} applied to the configured ` +
    `${formatPct(input.swappedFraction)} conversion fraction on the ` +
    `${formatUsd(input.sizeUsd)} position size`;
  const detail =
    `${POOL_FEE_CLAIM} ${POOL_FEE_SOURCE} \u00b7 ${applied} \u00b7 ` +
    `${rateClause(input)} \u00b7 ${POOL_FEE_DISCLAIMER}`;

  return { id: "pool-fee", label: POOL_FEE_LABEL, amountUsd: amount, detail, missingReason: null };
}

/**
 * What the pool's own tier has to do with the charged rate — and what it does not.
 *
 * ## The two keys, stated separately
 *
 * Requirements 3 and 4 of the authorization: the venue-typical reference is
 * **separate information**, and it is **not confirmation** of this pool's actual
 * fee tier. Both live in this function's venue-typical branch, because that is the
 * only branch where the confusion is possible — a measured tier genuinely is a
 * fact about the pool.
 *
 * ## Why the branch cannot say "the pool tier"
 *
 * The wording this replaces read "the same rate as the pool tier (0.25%, a typical
 * tier for this venue, not your pool's tier)". That sentence asserts the pool's
 * tier and denies it in the same breath. The value comes from
 * `config.feeTier.dexDefaults[dex]` — a table entry for the venue, chosen because
 * no API reading exists. So the branch names it as a reference, marks it unverified
 * for this pool, and says outright that it is not confirmation of the pool's tier.
 *
 * The word "measured" appears only in the branch where the snapshot actually
 * recorded `source: "api"`.
 */
function rateClause(input: CostBreakdownInput): string {
  const tier = input.poolTier;

  if (tier.kind === "unknown") {
    return "this pool's fee tier is unknown, so the rate cannot be checked against it";
  }

  if (tier.kind === "measured") {
    if (tier.value === input.chargedRate) {
      return `the pool's fee tier is measured by the API at ${formatPct(tier.value)}, which matches the configured rate`;
    }

    return (
      `the pool's fee tier is measured by the API at ${formatPct(tier.value)}, so the ` +
      `configured ${formatPct(input.chargedRate)} is not the pool's own rate`
    );
  }

  // Venue-typical: a reference, not a fact about this pool. It is never called the
  // pool's tier, and it is never called measured.
  if (tier.value === input.chargedRate) {
    return (
      `the ${formatPct(tier.value)} venue-typical reference is separate information and ` +
      "matches this rate only because both are configured that way \u2014 it is not verified " +
      "for this pool, and it is not confirmation of this pool's actual fee tier"
    );
  }

  return (
    `the ${formatPct(tier.value)} venue-typical reference is separate information this term ` +
    "does not use \u2014 it is not verified for this pool, and it is not confirmation of " +
    "this pool's actual fee tier"
  );
}

/**
 * The slippage term, or the reason it is absent.
 *
 * `null` is a legitimate state: the engine refuses a zero reserve rather than
 * inventing an impact, and the card withholds its figures entirely in that case.
 * This row is written to say so instead of printing `$0.00`, which would read as
 * "no price impact" — the opposite claim.
 */
function slippageComponent(input: CostBreakdownInput): CostComponent {
  if (input.slippagePct === null) {
    return {
      id: "slippage",
      label: "Slippage",
      amountUsd: null,
      detail: `${SLIPPAGE_CLAIM} \u00b7 not reproducible from this snapshot`,
      missingReason: "This snapshot records no usable reserve, so no estimate can be made.",
    };
  }

  const amount = input.sizeUsd * input.slippagePct;
  const body = `${SLIPPAGE_CLAIM} \u00b7 ${formatPct(input.slippagePct)} of ${formatUsd(input.sizeUsd)}`;

  return {
    id: "slippage",
    label: "Slippage",
    amountUsd: amount,
    detail: body,
    missingReason: null,
  };
}

/** The gas term: the configured constant the engine added to each leg. */
function gasComponent(input: CostBreakdownInput): CostComponent {
  return {
    id: "gas",
    label: "Gas",
    amountUsd: input.gasUsd,
    detail: `${GAS_CLAIM} \u00b7 ${formatUsd(input.gasUsd)} per leg`,
    missingReason: null,
  };
}
