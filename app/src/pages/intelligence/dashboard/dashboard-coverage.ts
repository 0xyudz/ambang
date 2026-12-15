/**
 * The Data Coverage section: which committed files exist, as four indicators.
 *
 * ## Why the count is stated and then immediately refused as a score
 *
 * "4 of 4 recordings exist" is the sentence, and the four indicators are the evidence for it. A
 * reader who read that count as a quality measure would conclude a pool with four recordings is
 * better than one with two, which is a claim about coverage being a claim about the pool. So the
 * section's lede and every card's availability line say the same thing the panel's disclosure
 * says: a recording that exists is not a claim that it is complete.
 *
 * ## Why an absent recording keeps a card
 *
 * A missing recording that is silently dropped makes the set look complete. Each card renders in
 * both states — present or not — with the note that says which, and the absent ones name the
 * command that would create the file. The card is never removed and never rendered as a zero.
 *
 * ## Why these four are not the four recorded panels
 *
 * The four recorded panels *read* these files; this section *inventories* them. Exit dependency,
 * wrapper basis and trading hours each say what they measured, and this section is the list that
 * explains why one of them may be missing. That is the same division the panel group makes, kept
 * here so the dashboard cannot imply that a missing scan means a missing market.
 *
 * ## Why these cards are `status` and not `figure`
 *
 * Every other card in the dashboard prints a measurement, and the display size is what makes the
 * section scannable. These four print a *state* — `Recorded`, `Not recorded`, or a phrase naming
 * the depth — and set at display size that reads as shouting rather than as scanning: measured at
 * 1440px, `163 days of daily candles` occupied three 40px lines in a 279px card, and three cards
 * reading `Recorded` at 40px dominated the section. The value kind says which of the two a card is
 * so the renderer can set a phrase at reading size, and the honest state word survives.
 */
import type { DashboardCard } from "./dashboard-types.js";
import type { CoveragePanel } from "../coverage-lines.js";

export function dataCoverageCards(panel: CoveragePanel): readonly DashboardCard[] {
  return panel.rows.map((row) => coverageCard(row, panel));
}

/**
 * One recording, as an indicator.
 *
 * The value is the row's own state word (`Recorded` / `Not recorded`) or the depth phrase, never a
 * count: `0` would claim a file was read and was empty, which is the distinction
 * `coverage-lines.ts` exists to make.
 *
 * ## Why there is no unit note
 *
 * The first version printed `present` under a value of `Recorded`, which is the same word twice in
 * two sizes — `Recorded / present` is not a figure with a unit, it is a stutter. The state word
 * already says the file exists, and the row's own note says what that means, so the note slot is
 * left empty rather than filled with a synonym.
 */
function coverageCard(
  row: CoveragePanel["rows"][number],
  panel: CoveragePanel,
): DashboardCard {
  return {
    key: `coverage-${row.key}`,
    title: row.label,
    value: row.value,
    valueKind: "status",
    valueNote: null,
    interpretation: row.note,
    availability: `${String(panel.recordedCount)} of ${String(panel.totalCount)} recordings exist for this pool. ${panel.disclosure}`,
    available: row.present,
    bars: [],
    detailId: "coverage",
  };
}
