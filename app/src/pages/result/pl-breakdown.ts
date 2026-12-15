/**
 * The P&L breakdown the mockup draws as a ring, as real shares of a real total.
 *
 * ## Why this is a decomposition and not a second calculation
 *
 * `assembleSummary` already computed every term: `netUsd = fee.mid − |ilUsd| − costs`, and
 * `costs = entryCost + exitCost + rebalanceCost`. Rearranged, that is an **identity**:
 *
 *     fee.mid = |ilUsd| + costs + netUsd
 *
 * So the ring divides fee income into what the loss consumed, what the costs consumed, and what
 * was left. Nothing here recomputes a figure — the slices are the summary's own numbers, and the
 * test asserts that they add back up to `fee.mid`, which is the property that makes the drawing
 * a statement rather than decoration.
 *
 * ## Why the ring is withheld when net is negative
 *
 * A share of a whole has to be a share of something positive. When `netUsd < 0` the fee income
 * did not cover the loss, so the identity's "retained" term is negative and no ring can hold it:
 * a `−$40` slice is not 0% of anything. The honest answer is the reason, and the card says it in
 * words instead of drawing a ring whose arcs would silently omit the loss. The figures above are
 * unaffected — a negative net is a result, and the card still prints it.
 *
 * ## Why `costsIncluded` changes the set rather than the arithmetic
 *
 * When the reader unticked "include costs", `netUsd` excludes them by design, so the identity
 * becomes `fee.mid = |ilUsd| + netUsd` and the costs are *reported but not charged*. Adding a
 * costs slice to the ring in that case would draw them as if they had been subtracted twice. So
 * the slice is omitted and the disclosure says so — the same distinction `Summary.costsIncluded`
 * exists to make.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatUsd } from "../../../../core/format/usd.js";
import type { DonutSlice } from "../../components/charts/Donut.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

export type PlBreakdown =
  | {
      readonly kind: "measured";
      readonly slices: readonly DonutSlice[];
      /** The ring's centre: the net, and what it is net of. */
      readonly centreValue: string;
      readonly centreLabel: string;
      /** The sentence under the ring, naming the total it divides. */
      readonly caption: string;
    }
  | { readonly kind: "unavailable"; readonly reason: string };

/**
 * The three (or two) terms of the P&L, as shares of the fee income.
 *
 * `fee.mid` is the denominator, so a reader who distrusts the mid can still read the ring: every
 * share is a fraction of the number printed in the centre's own caption.
 */
export function plBreakdown(summary: Summary): PlBreakdown {
  const costs = summary.entryCost + summary.exitCost + summary.rebalanceCost;
  const charged = summary.costsIncluded ? costs : 0;
  const parts = plParts(summary, charged);

  if (!(summary.fee.mid > 0)) {
    return {
      kind: "unavailable",
      reason:
        "This window earned no modelled fee, so there is no fee income to divide into its parts. " +
        "The figures above still state what the position lost.",
    };
  }

  if (parts.some((part) => part.amount < 0)) {
    return {
      kind: "unavailable",
      reason:
        "The fee income did not cover the impermanent loss and the costs in this window, so the " +
        "remaining term is negative. A ring divides a positive whole, and drawing one here would " +
        "leave the loss out of its own breakdown — the net figure above states it instead.",
    };
  }

  return {
    kind: "measured",
    slices: parts.map((part) => ({
      key: part.key,
      label: part.label,
      value: formatUsd(part.amount),
      share: formatPct(part.amount / summary.fee.mid, 1),
      fraction: part.amount / summary.fee.mid,
    })),
    centreValue: formatUsd(summary.netUsd),
    centreLabel: summary.costsIncluded ? "net of IL and costs" : "net of IL, before costs",
    caption: caption(summary, charged),
  };
}

/** One term of the identity, before formatting. */
type PlPart = { readonly key: string; readonly label: string; readonly amount: number };

/**
 * The terms, in the order a reader reads them.
 *
 * IL first because it is the cost of providing liquidity rather than a mistake; costs second
 * because they are what the venue and the chain charged; the remainder last, because it is what
 * survived both.
 */
function plParts(summary: Summary, chargedCosts: number): readonly PlPart[] {
  const parts: PlPart[] = [
    { key: "il", label: "Impermanent loss", amount: Math.abs(summary.ilUsd) },
  ];

  if (chargedCosts > 0) {
    parts.push({ key: "costs", label: "Entry, exit and rebalances", amount: chargedCosts });
  }

  parts.push({ key: "net", label: "Kept by the position", amount: summary.netUsd });
  return parts;
}

/**
 * What the ring divides, said in words.
 *
 * The fee is a **band**, not a point, so the caption names the mid it used and the two edges it
 * came from. A ring drawn from a single number while the card above prints three would be the
 * one place on the screen where the fee's uncertainty disappeared.
 */
function caption(summary: Summary, chargedCosts: number): string {
  const band = `${formatUsd(summary.fee.low)} – ${formatUsd(summary.fee.high)}`;
  const basis =
    `Shares of the modelled fee income, ${formatUsd(summary.fee.mid)} — the mid of the ` +
    `${band} band the card prints above.`;

  if (chargedCosts > 0) return `${basis} Entry, exit and rebalances are charged in this run.`;

  return `${basis} Costs were excluded from this run, so they are not a slice of it.`;
}
