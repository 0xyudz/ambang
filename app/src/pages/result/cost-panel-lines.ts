/**
 * The cost panel's content, as data.
 *
 * ## Why the panel is assembled here rather than in the component
 *
 * The same reason `resolution-lines.ts` exists: the panel makes a **claim about
 * arithmetic**, and a claim that is written as JSX is a claim whose parts can go
 * missing one at a time. Here the claim is "these three terms add up to the entry
 * cost the card showed", and it is a property of a list, so the test can assert
 * it over the list.
 *
 * ## Why the pool's tier is resolved without consulting `params`
 *
 * `feeTierUsed` answers "where did the number the run used come from", and it
 * falls back to `user` so the page can always name a provenance. This panel asks
 * a different question: **what tier does this pool actually charge** — because
 * that is what the charged rate is being compared against.
 *
 * Answering the second question with the first function would echo the user's own
 * input back as if the pool had been measured. So the chain here is recorded tier,
 * then the venue-typical tier, then `unknown` — and the result is classified so
 * that a venue-typical number can never be rendered with the wording reserved for
 * a measurement.
 */
import { costBreakdown } from "../../../../core/format/cost-breakdown.js";
import {
  conversionDisclosure,
  entryExitDisclosure,
  rebalanceDisclosure,
  selfRebateDisclosure,
} from "../../../../core/format/cost-disclosure.js";
import { typicalTier } from "../../../../core/fee/typical-tier.js";
import { slippageUsed } from "../../../../core/format/assumption-lines.js";
import type { CostComponent, PoolTierReference } from "../../../../core/format/cost-breakdown.js";
import type { CostDisclosure } from "../../../../core/format/cost-disclosure.js";
import type { AssumptionLineInput } from "../../../../core/format/assumption-lines.js";

export type CostPanel = {
  readonly components: readonly CostComponent[];
  /** One leg: what the rows below add up to. */
  readonly totalUsd: number;
  /** Both legs: the figure the card itself prints. */
  readonly combinedUsd: number;
  /** False when the rows do not add up to the entry cost; the panel says so. */
  readonly sums: boolean;
  /** The model's assumptions, as opposed to its amounts. */
  readonly disclosures: readonly CostDisclosure[];
};

/**
 * The pool's own tier, classified by what the product can actually claim.
 *
 * The chain is recorded tier, then the venue-typical table, then `unknown`. The
 * two live cases are **not** interchangeable and are returned as different kinds:
 *
 *   - `measured` — the snapshot recorded `source: "api"`, i.e. Coingecko returned
 *     `pool_fee_percentage`. This is the only case that may be called measured.
 *   - `venue-typical` — `config.feeTier.dexDefaults[dex]`. A reference point for
 *     the venue, never a fact about this pool, and the wording says so.
 *
 * A snapshot cannot record `source: "user"`: `build-snapshot.ts` passes
 * `override: null` on purpose, because an override is a receipt parameter and not
 * a measurement. So a `user` source reaching here would be a bug in that
 * invariant, and it is classified `unknown` rather than trusted — the reader's
 * own number must never be printed as the pool's tier.
 *
 * Deliberately not `feeTierUsed`: that function falls back to `user` so the page
 * can always name a provenance, which is a different question and the exact
 * substitution `fee-source.ts` forbids.
 */
export function poolTierOf(input: AssumptionLineInput): PoolTierReference {
  const recorded = input.snapshot.pool.feeTier;
  if (recorded !== null && recorded.source === "api") {
    return { kind: "measured", value: recorded.value };
  }

  // A recorded `dex-default` is the same table value the next step would return,
  // so both land in `venue-typical`. Anything else (an impossible `user`) is not
  // treated as a pool fact.
  if (recorded !== null && recorded.source !== "dex-default") return { kind: "unknown" };

  const typical = typicalTier(input.snapshot.pool.dex, input.config.feeTier);
  if (typical === null) return { kind: "unknown" };

  return { kind: "venue-typical", value: typical.value };
}

/** Assembles the breakdown and the four disclosures from one resolved input. */
export function costPanel(input: AssumptionLineInput): CostPanel {
  const { params, config, output } = input;

  const breakdown = costBreakdown({
    sizeUsd: params.size,
    swappedFraction: params.swappedFraction,
    chargedRate: config.costs.swapFee,
    poolTier: poolTierOf(input),
    slippagePct: slippageUsed(input),
    gasUsd: params.gasUsd,
    entryCostUsd: output.summary.entryCost,
    exitCostUsd: output.summary.exitCost,
  });

  return {
    components: breakdown.components,
    totalUsd: breakdown.totalUsd,
    combinedUsd: breakdown.combinedUsd,
    sums: breakdown.sums,
    disclosures: disclosureLines(input),
  };
}

/**
 * The four sentences, in the order a reader needs them.
 *
 * Conversion first because it reframes the pool-fee row they just read. Symmetry
 * second because the card prints one combined `entry/exit` figure. Rebalance
 * third because it is the largest term at the fixture's exit count. Self-rebate
 * last because it is the only one that could make the total look worse than it is.
 */
function disclosureLines(input: AssumptionLineInput): readonly CostDisclosure[] {
  const { params, output } = input;

  return [
    conversionDisclosure(),
    entryExitDisclosure(params.swappedFraction, output.summary.entryCost),
    rebalanceDisclosure(output.summary.rebalanceCount, params.swappedFraction),
    selfRebateDisclosure(),
  ];
}
