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
 *
 * ## `feeBand` is the fee band, and it is not the TVL band
 *
 * This input used to be called `tvlBand` and was fed `Summary.fee.tvlAssumed`.
 * That is a different thing with the same shape, and the two are ordered in
 * **opposite directions**: `tvlAssumed.low` is the high-TVL assumption, because a
 * larger TVL means a smaller share and therefore a smaller fee. Handing one to a
 * function that expects the other produced
 * `[11173054.66, 5586527.33, 2793263.66]`, which the ordering guard rejected — a
 * guard that only fired once real simulation output was wired in, because the
 * unit tests had used three hand-typed ascending numbers.
 *
 * So the parameter is the **fee band in USD**: `Summary.fee.low/mid/high`, which
 * `computeFeeBandSeries` sorts ascending by construction. `FeeBand.tvlAssumed`
 * stays where it belongs, in the methodology page, where its inversion is the
 * point being explained.
 */
import type { FeeTier } from "../types/pool-meta.js";
import { FEE_SOURCE_CLAIM } from "./fee-source.js";
import { labelledLine } from "./labelled-line.js";
import { formatPct, formatPctPoints } from "./pct.js";
import { assertPrice } from "./price-bounds.js";
import { formatUsd, formatUsdWhole } from "./usd.js";

/** Three fee values in USD, ordered low to high. Never one number. */
export type FeeBandInput = {
  readonly low: number;
  readonly mid: number;
  readonly high: number;
};

export type AssumptionInput = {
  readonly feeTier: FeeTier;
  readonly feeBand: FeeBandInput;
  /**
   * The price the position was entered at.
   *
   * The IL line needs it, because an IL figure without the price it was measured
   * from is not checkable: the same `-$180` means different things from an entry
   * of $72 and an entry of $104.
   */
  readonly entryPrice: number;
  readonly model: "cp" | "clmm";
  /**
   * Whether the chosen model is likely to **understate** the IL.
   *
   * The name is historical and is hashed into `resultHash` via `ModelChoice`, so
   * it is not renamed. What it means is narrow and worth stating: the constant
   * product curve is being applied to a pool that may be concentrated, so the
   * figure shown is plausibly smaller than the truth. It is not a safety margin —
   * see `ilAssumption`.
   */
  readonly isConservative: boolean;
  readonly slippagePct: number;
  /**
   * Whether the cost terms were folded into `netUsd`.
   *
   * The net figure changes meaning with this flag and the assumption line is the
   * only place that can say so. A cost-free net presented as a real one is the
   * single most misleading number this product could print, so the flag is part
   * of the input rather than something the caller is trusted to remember.
   */
  readonly costsIncluded: boolean;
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
  assertFeeBand(input.feeBand);

  const fee = formatPct(input.feeTier.value);
  const source = SOURCE_LABEL[input.feeTier.source];
  const band = `band ${formatUsdWhole(input.feeBand.low)}\u2013${formatUsdWhole(input.feeBand.high)}`;

  const parts = [`fee tier ${fee} \u2014 ${source}`, "TVL assumed constant", band];
  if (input.feeTier.source === "user") {
    parts.push("estimate, not from the API");
  }

  return labelledLine("Fee", parts.join(" \u00b7 "));
}

/**
 * States the model and the entry price, because an IL figure without either is not a figure.
 *
 * ## Why the caveat says "may understate IL" and not "conservative estimate"
 *
 * It said "conservative estimate", and that word is wrong in the direction that
 * matters. "Conservative" reads as *erring on the safe side* — the reader infers
 * that the real loss is at most the number shown. For the two cases that raise
 * this flag it is the other way round:
 *
 *   - a pool of **unknown** type is modelled as constant product, and a
 *     constant-product curve on a concentrated pool reports **less** IL than the
 *     concentrated curve does. Measured in this repo at `k = 2` over a `±1%` band:
 *     CP `−5.72%` against CLMM `−33.06%`. So the shown figure is not an upper
 *     bound, it is the smallest of the two;
 *   - a **concentrated** pool asked for the `cp` model is the same error, chosen
 *     deliberately.
 *
 * "May understate IL" says exactly what is known and nothing more. It does not
 * claim a bound in either direction, because for an unknown pool nobody can.
 *
 * The flag's *name* still says `isConservative`, and that name is inside
 * `resultHash` through `ModelChoice`, so it is not renamed here: renaming a hashed
 * field would invalidate every stored receipt to fix a word. The copy is the part
 * a reader sees, and the copy is what changes.
 */
export function ilAssumption(input: AssumptionInput): string {
  assertFeeBand(input.feeBand);
  assertPrice(input.entryPrice, "entry price");

  const parts = [MODEL_LABEL[input.model], `entry ${formatUsd(input.entryPrice)}`];
  if (input.isConservative) parts.push(UNDERSTATEMENT_CAVEAT);

  return labelledLine("IL", parts.join(" \u00b7 "));
}

/**
 * The caveat, as a constant so the one place that prints it is the one place that
 * defines it.
 *
 * It names the direction of the likely error. It deliberately does not say
 * "conservative", "safe", "worst case" or "upper bound": all four would tell the
 * reader the figure is a ceiling, and for both cases that raise the flag the
 * figure is plausibly a floor.
 */
export const UNDERSTATEMENT_CAVEAT = "may understate IL";

/**
 * The cost line.
 *
 * Costs are always named, even when they are excluded from the net figure. A net
 * with costs silently removed is the single most misleading number this product
 * could show, so the line says what was charged and how many rebalances it
 * assumes.
 *
 * When `costsIncluded` is false the line must **not** say "including": the costs
 * were computed and are reported beside the figure, but `netUsd` does not contain
 * them. Saying otherwise would describe a different number than the one on
 * screen, and the difference is the whole reason the toggle exists.
 */
export function netAssumption(input: AssumptionInput): string {
  assertFeeBand(input.feeBand);

  const total = input.entryCost + input.exitCost;
  const costs = input.costsIncluded
    ? `including entry/exit cost ${formatUsd(total)}`
    : `excluding entry/exit cost ${formatUsd(total)}`;
  const rebalances = `${input.rebalanceCount} rebalance`;
  const slippage = `slippage ${formatPctPoints(input.slippagePct)}`;

  return labelledLine("Net", [costs, rebalances, slippage].join(" \u00b7 "));
}

/**
 * A fee figure without its band is a single number presented as if it were
 * exact. The band is the whole point of the fee line, so its absence is a bug to
 * surface, not a case to degrade gracefully.
 *
 * The ordering check is not decoration. It is what caught `tvlAssumed` being
 * passed in as a fee band: the values were finite, plausible and in the wrong
 * order, and no rendering test would have noticed until a user saw
 * `band $11,173,055–$2,793,264`.
 */
function assertFeeBand(band: FeeBandInput): void {
  const values = [band.low, band.mid, band.high];
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError(
      "assumption: the fee band must be three finite numbers. " +
        "A fee shown without its band claims a precision the data does not have.",
    );
  }
  if (band.low > band.mid || band.mid > band.high) {
    throw new RangeError(
      `assumption: the fee band must be ordered low <= mid <= high, got ` +
        `[${band.low}, ${band.mid}, ${band.high}].`,
    );
  }
}
