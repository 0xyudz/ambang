/**
 * The five numbers the rolling screen leads with, as KPI cards.
 *
 * ## Why this now renders through `KpiRow`
 *
 * The five figures were a `<dl>` with a private `.rolling-stats` block. That shape said
 * "these five numbers are one object with five columns", which is the `.ui-stats` reading —
 * and it is the wrong one. Win rate, median, p5, p95 and worst are five *independent*
 * readings of the same distribution, and the mockups draw that kind of row as separate
 * bordered cards with an icon each.
 *
 * So the figures go through `KpiRow`, which is the component the rest of the product uses
 * for independent readings. Nothing about the arithmetic changed: `rollingStats` still
 * decides every label, every formatted string and every absent reason, and this module
 * still decides nothing.
 *
 * ## Why an absent figure keeps its own sentence
 *
 * `RollingStat.missingReason` is not the same sentence for every statistic — "no entry date
 * could be simulated" is a fact about the run, and a percentile that exists but is undefined
 * would be a different fact. `Kpi.value` is `string | null` plus an `absent` reason, so the
 * reason travels across unchanged and the card prints it in place of the figure. The em dash
 * that used to be the value is gone from the card: a dash in a headline slot reads as a
 * figure that happens to be blank, where the sentence says what is missing.
 *
 * ## Why the note is passed through rather than rewritten
 *
 * Each note is one clause naming what the number measures ("the bad case: one entry in
 * twenty did worse than this"). A second wording here would be a second claim about the same
 * statistic, and the two would drift.
 */
import { KpiRow } from "../../components/Kpi.js";
import { Icon } from "../../components/Icon.js";
import type { Kpi } from "../../components/Kpi.js";
import type { RollingStat } from "./rolling-stats.js";

/**
 * The icon per statistic.
 *
 * Chosen by `key` rather than added to `RollingStat`, for the same reason the Discover KPI
 * adapter does it: `rolling-stats.ts` is pure data with no knowledge of the view, and giving
 * it an icon field would make it import a component and stop being testable as arithmetic.
 */
const ICONS: Readonly<Record<string, "percent" | "chart" | "alert" | "check" | "layers">> = {
  winRate: "percent",
  median: "chart",
  p5: "alert",
  p95: "check",
  worst: "layers",
};

function kpiOf(stat: RollingStat): Kpi {
  const icon = ICONS[stat.key] ?? "chart";

  return {
    icon: <Icon name={icon} />,
    label: stat.label,
    value: stat.missingReason === null ? stat.text : null,
    absent: stat.missingReason ?? undefined,
    note: stat.note,
  };
}

export function RollingStats({ stats }: { readonly stats: readonly RollingStat[] }) {
  return <KpiRow items={stats.map(kpiOf)} />;
}
