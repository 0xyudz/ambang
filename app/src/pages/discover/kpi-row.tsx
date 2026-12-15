/**
 * The Discover KPI row, built from the aggregates the page already computes.
 *
 * ## Why this is an adapter and not a second calculation
 *
 * `page-aggregates.ts` already decides what a page of live pools adds up to, and it already
 * carries the three-case rule that makes each figure honest: nothing reported (no total
 * exists), some reported (a partial total, said so), all reported (a total for these rows).
 * This module's whole job is to restate those four cards in the shape `KpiRow` takes.
 *
 * Writing a fresh sum here would create a second definition of "the volume on this page",
 * and the two would eventually disagree — the row at the top saying one thing and the strip
 * below another, about the same twenty rows.
 *
 * ## Why the icons are chosen by card id and not passed through
 *
 * `OverviewCard` is a data type with no knowledge of the view; giving it an `icon` field
 * would make `page-aggregates.ts` import a component and stop being testable as pure data.
 * The id is stable and already exists, so the mapping lives here, in the module that is
 * allowed to know about presentation.
 *
 * ## Why a missing figure becomes `null` and keeps its reason
 *
 * `Figure` is `string | MissingValue`, where the missing branch carries the sentence that
 * explains it. `Kpi.value` is `string | null` plus an `absent` string, so the reason travels
 * across unchanged — it is the same sentence, shown in the same place on the card.
 */
import { Icon } from "../../components/Icon.js";
import type { Kpi } from "../../components/Kpi.js";
import type { OverviewCard } from "./page-aggregates.js";

/** The icon per card id, so the row reads as four different measurements. */
const ICONS = {
  pools: "search",
  volume: "intelligence",
  liquidity: "research",
  fee: "planner",
} as const;

/**
 * One `OverviewCard` as a `Kpi`.
 *
 * The note is passed through verbatim, including the absent case — `page-aggregates.ts`
 * writes a different sentence when nothing could be summed, and that sentence is the whole
 * point of the card in that state.
 */
export function kpiOf(card: OverviewCard): Kpi {
  const iconName = ICONS[card.id as keyof typeof ICONS] ?? "intelligence";

  if (typeof card.figure === "string") {
    return {
      icon: <Icon name={iconName} />,
      label: card.label,
      value: card.figure,
      note: card.note ?? "",
    };
  }

  return {
    icon: <Icon name={iconName} />,
    label: card.label,
    value: null,
    absent: card.figure.reason,
    note: card.note ?? "",
  };
}

/** The whole row, in the order `overviewCards` already decided. */
export function kpiRow(cards: readonly OverviewCard[]): readonly Kpi[] {
  return cards.map(kpiOf);
}
