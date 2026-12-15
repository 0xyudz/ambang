/**
 * Everything the assumption lines need, assembled from a `SimulateOutput`.
 *
 * ## Why this is not just a type cast
 *
 * `core/format/assumptions.ts` takes an `AssumptionInput` with eight fields. The
 * result page has a `SimulateOutput` and a `Snapshot`. Most come straight across;
 * two do not exist anywhere in the output and have to be derived:
 *
 * | Field | Where it comes from |
 * |---|---|
 * | `feeBand` | `summary.fee.low/mid/high` — the fee band, **not** `tvlAssumed` |
 * | `entryPrice` | `output.entryPrice`, the price the range was centred on |
 * | `model` | `output.model.model` |
 * | `isConservative` | `output.model.isConservative` |
 * | `entryCost` / `exitCost` / `rebalanceCount` | `summary`, verbatim |
 * | `feeTier` | **not in the output** — it is a `SimParams` field, and the output does not echo it |
 * | `slippagePct` | **not in the output** — it is an intermediate of the cost model |
 *
 * ## Why the fee band is not `summary.fee.tvlAssumed`
 *
 * They have the same shape and are ordered in opposite directions: a larger TVL
 * means a smaller share of the fee stream, so `tvlAssumed.low` is the *high*-TVL
 * assumption. Feeding one to a formatter that expects the other printed
 * `band $11,173,055–$2,793,264`, and the ordering guard in `assumptions.ts`
 * rejected it. `tvlAssumed` belongs on the methodology page, where its inversion
 * is the thing being explained.
 *
 * ## Why the two missing fields are re-derived rather than dropped
 *
 * `feeAssumption` prints the fee tier as a percentage next to the fee figure. A
 * result page that could not name the tier it used would be showing a fee with no
 * assumption line, which is the one rule the brief states twice. So the tier is
 * taken from the params the run was asked for — the same params the receipt
 * carries — and the provenance is taken from the snapshot, because that is where
 * the fee's origin was recorded.
 *
 * `slippagePct` is re-derived by calling the same `estimateSlippage` the engine
 * called, with the same config. Copying the arithmetic would be a second
 * implementation that could drift; calling the function means the line and the
 * cost figure cannot disagree.
 *
 * Both are `null` when they cannot be established, and the caller renders a
 * missing value with its reason rather than a number.
 */
import { estimateSlippage } from "../engine/costs/slippage-estimate.js";
import { parseReserve } from "../engine/window.js";
import { typicalTier } from "../fee/typical-tier.js";
import type { AssumptionInput } from "../format/assumptions.js";
import type { AmbangConfig } from "../types/config.js";
import type { FeeTier } from "../types/pool-meta.js";
import type { SimParams } from "../types/sim-params.js";
import type { SimulateOutput } from "../types/simulate-io.js";
import type { Snapshot } from "../types/snapshot.js";

export type AssumptionLineInput = {
  readonly output: SimulateOutput;
  readonly params: SimParams;
  readonly snapshot: Snapshot;
  readonly config: AmbangConfig;
};

/**
 * The provenance of the fee the run actually used.
 *
 * The snapshot records where its own fee came from. When the user edited the
 * field, the number in `params` is theirs, not the snapshot's — and the page must
 * say so, because a fee the user typed must never read as one Coingecko measured.
 *
 * The comparison is on the value rather than on a "was edited" flag: the page
 * receives params through a URL, so it has no memory of an edit. A value that
 * differs from the recorded one is a value the snapshot did not supply. A value
 * that matches could be either, and the snapshot's provenance is the stronger
 * claim of the two, so it is used.
 *
 * ## Why the venue-typical tier is checked before falling back to `user`
 *
 * This is the same three-step chain the configurator uses to pre-fill the field
 * (`app/src/state/fee-prefill.ts`): recorded value, then the venue's typical tier,
 * then `null`. Without the middle step the result page reported the pre-filled
 * Raydium tier — a number the app put in the box itself — as `from your input`.
 * That is a provenance claim about the wrong party: nobody typed it, and the
 * wording invites the reader to distrust a figure the config table supplied.
 *
 * The value comparison is what makes this safe. A user who overwrites the pre-fill
 * with a different tier still gets `user`, because the number no longer matches
 * anything the product could have supplied.
 */
export function feeTierUsed(input: AssumptionLineInput): FeeTier {
  const recorded = input.snapshot.pool.feeTier;
  if (recorded !== null && recorded.value === input.params.feeTier) return recorded;

  const typical = typicalTier(input.snapshot.pool.dex, input.config.feeTier);
  if (typical !== null && typical.value === input.params.feeTier) return typical;

  return { value: input.params.feeTier, source: "user" };
}

/**
 * The slippage estimate the engine used, or `null` when it cannot be reproduced.
 *
 * The engine calls `estimateSlippage` with the reserve parsed from the snapshot.
 * `parseReserve` returns `0` for an unparseable reserve, and `estimateSlippage`
 * refuses a zero reserve — correctly, because a pool with no measured depth
 * cannot support a depth-based estimate. So this returns `null` with the reason
 * instead of a `0` the cost line would then print as `slippage 0.00%`.
 */
export function slippageUsed(input: AssumptionLineInput): number | null {
  return slippageForReserve(
    input.params,
    input.snapshot.pool.reserveInUsd,
    input.config,
  );
}

/**
 * The same estimate from a reserve string and params, with no snapshot in hand.
 *
 * The live estimate has a market record rather than a committed file, and it runs the same
 * engine with the same cost model. Sharing this function means the live card and the
 * receipted card cannot disagree about how slippage was derived.
 */
export function slippageForReserve(
  params: SimParams,
  reserveInUsd: string,
  config: AmbangConfig,
): number | null {
  const reserveUsd = parseReserve(reserveInUsd);
  if (reserveUsd <= 0) return null;

  return estimateSlippage({
    sizeUsd: params.size,
    reserveInUsd: reserveUsd,
    coefficient: config.costs.slippageCoefficient,
    cap: config.costs.slippageCap,
  });
}

/**
 * The three assumption lines, or the reason one of them cannot be built.
 *
 * Returns a discriminated union rather than throwing. This is a render path: a
 * missing reserve is a legitimate state (the API returns `null` for some pools)
 * and a page that unmounted over it would be worse than one that says why the
 * slippage figure is absent.
 */
export type AssumptionLines =
  | { readonly ok: true; readonly input: AssumptionInput }
  | { readonly ok: false; readonly reason: string };

export function assumptionLines(input: AssumptionLineInput): AssumptionLines {
  const slippagePct = slippageUsed(input);
  if (slippagePct === null) {
    return {
      ok: false,
      reason:
        "This snapshot records no usable reserve, so the slippage estimate the cost " +
        "line would name cannot be reproduced.",
    };
  }

  return assembled({
    output: input.output,
    params: input.params,
    feeTier: feeTierUsed(input),
    slippagePct,
  });
}

/**
 * The fields both assembly paths share: the output, the params and the facts the output
 * does not echo. `slippagePct` is a fraction here, converted to points once below.
 */
type AssembledInput = {
  readonly output: SimulateOutput;
  readonly params: SimParams;
  readonly feeTier: FeeTier;
  readonly slippagePct: number;
};

/** The live-estimate counterpart: a market record instead of a committed snapshot. */
export type LiveAssumptionFacts = {
  readonly output: SimulateOutput;
  readonly params: SimParams;
  readonly feeTier: FeeTier;
  /** The reserve the engine read, as the source published it. */
  readonly reserveInUsd: string;
  readonly config: AmbangConfig;
};

export function assumptionLinesOf(facts: LiveAssumptionFacts): AssumptionLines {
  const slippagePct = slippageForReserve(facts.params, facts.reserveInUsd, facts.config);
  if (slippagePct === null) {
    return {
      ok: false,
      reason:
        "This live reading carries no usable reserve, so the slippage estimate the cost " +
        "line would name cannot be reproduced.",
    };
  }

  return assembled({
    output: facts.output,
    params: facts.params,
    feeTier: facts.feeTier,
    slippagePct,
  });
}

/** The `AssumptionInput` both callers return, built in one place so they cannot drift. */
function assembled(input: AssembledInput): AssumptionLines {
  return {
    ok: true,
    input: {
      feeTier: input.feeTier,
      feeBand: {
        low: input.output.summary.fee.low,
        mid: input.output.summary.fee.mid,
        high: input.output.summary.fee.high,
      },
      entryPrice: input.output.entryPrice,
      model: input.output.model.model,
      isConservative: input.output.model.isConservative,
      slippagePct: input.slippagePct * 100,
      costsIncluded: input.output.summary.costsIncluded,
      entryCost: input.output.summary.entryCost,
      exitCost: input.output.summary.exitCost,
      rebalanceCount: input.output.summary.rebalanceCount,
    },
  };
}
