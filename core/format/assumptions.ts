/**
 * The sentence that must appear next to every figure.
 *
 * This is the product rule with the least room for interpretation: never show a
 * number without its assumption. That rule cannot be enforced by review, because
 * the natural way to break it is to add one more number to one more component.
 * It is enforced here instead — the strings are built in `core/`, and the UI has
 * nothing to invent.
 *
 * Labels belong to the UI; assumptions are domain knowledge and belong to the
 * domain. The line labels (`Fee`, `IL`, `Net`) are part of the figure's identity
 * rather than a translation, which is why they are built here.
 *
 * The fee wording carries the Phase 0 finding: `pool_fee_percentage` was null for
 * every Solana pool sampled (0 of 12 across 7 DEXes), and pool names never carry
 * a percentage. So `api` is a source the product supports and, in practice, will
 * almost never see. When the source is weaker, the line has to say so — a fee the
 * user typed must never read as if Coingecko measured it.
 */
import type { FeeTier } from "../types/pool-meta.js";
import { FEE_SOURCE_CLAIM } from "./fee-source.js";
import { formatPct, formatPctPoints } from "./pct.js";
import { formatUsd, formatUsdWhole } from "./usd.js";

export type AssumptionInput = {
  readonly feeTier: FeeTier;
  readonly tvlBand: { readonly low: number; readonly mid: number; readonly high: number };
  readonly model: "cp" | "clmm";
  readonly isConservative: boolean;
  readonly slippagePct: number;
  readonly entryCost: number;
  readonly exitCost: number;
  readonly rebalanceCount: number;
};

/**
 * How each provenance is described. There are exactly three sources, and the
 * wording lives in `fee-source.ts` so the three places that print it agree.
 */
const SOURCE_LABEL = FEE_SOURCE_CLAIM;

const MODEL_LABEL: Readonly<Record<AssumptionInput["model"], string>> = {
  cp: "CP model",
  clmm: "CLMM model",
};

/**
 * `feeTier.value` is a fraction (0.0025 means 0.25%), so it is formatted with
 * `formatPct`, not `formatPctPoints`. Passing a fraction to the points function
 * would print `0.00%` and nobody would notice.
 *
 * The source clause is joined with an em dash rather than a space, because the
 * `dex-default` clause is a full phrase ("a typical tier for this venue, not your
 * pool's tier") and a space would read as though the figure were part of it. The
 * trailing "estimate, not from the API" is added only when the clause does not
 * already say the number is unmeasured — otherwise the line says it twice.
 */
export function feeAssumption(input: AssumptionInput): string {
  assertTvlBand(input.tvlBand);

  const fee = formatPct(input.feeTier.value);
  const source = SOURCE_LABEL[input.feeTier.source];
  const band = `band ${formatUsdWhole(input.tvlBand.low)}\u2013${formatUsdWhole(input.tvlBand.high)}`;

  const parts = [`fee tier ${fee} \u2014 ${source}`, "TVL assumed constant", band];
  if (input.feeTier.source === "user") {
    parts.push("estimate, not from the API");
  }

  return `Fee      ${parts.join(" \u00b7 ")}`;
}

/** States the model, because an IL figure without a model is not a figure. */
export function ilAssumption(input: AssumptionInput): string {
  assertTvlBand(input.tvlBand);

  const entry = formatUsd(input.tvlBand.mid);
  const parts = [MODEL_LABEL[input.model], `entry ${entry}`];
  if (input.isConservative) parts.push("conservative estimate");

  return `IL       ${parts.join(" \u00b7 ")}`;
}

/**
 * The cost line.
 *
 * Costs are always named, even when they are excluded from the net figure. A net
 * with costs silently removed is the single most misleading number this product
 * could show, so the line says what was charged and how many rebalances it
 * assumes.
 */
export function netAssumption(input: AssumptionInput): string {
  assertTvlBand(input.tvlBand);

  const total = input.entryCost + input.exitCost;
  const costs = `including entry/exit cost ${formatUsd(total)}`;
  const rebalances = `${input.rebalanceCount} rebalance`;
  const slippage = `slippage ${formatPctPoints(input.slippagePct)}`;

  return `Net      ${[costs, rebalances, slippage].join(" \u00b7 ")}`;
}

/**
 * A fee assumption without a TVL band is a single number presented as if it were
 * exact. The band is the whole point of the fee line, so its absence is a bug to
 * surface, not a case to degrade gracefully.
 */
function assertTvlBand(band: AssumptionInput["tvlBand"]): void {
  const values = [band.low, band.mid, band.high];
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError(
      "assumption: the TVL band must be three finite numbers. " +
        "A fee shown without its band claims a precision the data does not have.",
    );
  }
  if (band.low > band.mid || band.mid > band.high) {
    throw new RangeError(
      `assumption: the TVL band must be ordered low <= mid <= high, got ` +
        `[${band.low}, ${band.mid}, ${band.high}].`,
    );
  }
}
