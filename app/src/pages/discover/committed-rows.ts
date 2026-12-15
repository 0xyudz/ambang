/**
 * The committed half of Discover: which recorded pools to show, and what each one cannot say.
 *
 * ## Why this band exists again
 *
 * Discover leads with live CoinGecko data, and when CoinGecko cannot be reached the live panel
 * says so and draws no rows — correctly, because an empty table would read as "no such pool".
 * But this deployment does hold six recorded pools, and a reader who opened Discover to look at a
 * pool met a page with no pool on it at all. The record is not the market, so it does not lead;
 * it is still the only thing here that can be simulated, so it is still a browsable band.
 *
 * ## Why the reasons are a list under the table
 *
 * A dash is not a zero, and the reason a figure is a dash is a sentence rather than a tooltip. In
 * a dense table that sentence does not fit inside its column, so the cells carry the dash and the
 * sentences are printed in full beneath the table — every absent figure, and every withheld
 * simulation, named once. A tooltip is a second place to read a reason; it can never be the only
 * one.
 *
 * ## Why the rows are filtered by the same query the selects write
 *
 * `DiscoverControls` renders a group labelled "Narrows the committed catalogue". A band that
 * ignored those selects would make that group a control that does nothing, which is the defect
 * `filter-summary.ts` exists to prevent. So the band reads `filterRows`, the same function the
 * search half reads, and reports its own count.
 */
import { CAPABILITY_LABEL } from "../../state/capability.js";
import { stripRule } from "../../components/RuleLine.js";
import { sortRows } from "./DiscoverList.js";
import { dexLabel } from "./card-links.js";
import { filterRows } from "./discover-filters.js";
import { feeParts, tvlFigure, volumeFigure } from "./figures.js";
import type { DiscoverQuery } from "./discover-filters.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { Figure } from "./figures.js";

/** One figure cell: the value or the dash, and the caption that qualifies it. */
export type CommittedCell = {
  readonly key: "tvl" | "volume" | "fee" | "history";
  readonly label: string;
  readonly figure: Figure;
  /** A caption under the value. Never a second reason beside a dash — see `FigureItem`. */
  readonly note: string | null;
};

/**
 * The four figures a committed row prints.
 *
 * The same functions the card prints, so a pool cannot show one TVL on the card and another in
 * the table. `History` comes from the index rather than from the snapshot because the index is
 * where the candle count is recorded, and a snapshot that failed to load still has an index row.
 *
 * ## Why the card's fifth figure — pool age — is not a column here
 *
 * Because beside `History` it reads as the same measurement twice. Both are "how long has this
 * pool existed" as far as a scanning reader can tell: on this deployment's six rows they differ
 * by zero days on four of them, and the two that differ differ by one. A table that puts two
 * nearly identical numbers in adjacent columns teaches a reader that the columns are noise. The
 * card keeps the age, where the five figures are read one at a time rather than compared.
 */
export function committedCells(row: DiscoverRow): readonly CommittedCell[] {
  const fee = feeParts(row.snapshot);

  return [
    { key: "tvl", label: "TVL", figure: tvlFigure(row.snapshot), note: null },
    { key: "volume", label: "24h volume", figure: volumeFigure(row.snapshot), note: null },
    { key: "fee", label: "Fee tier", figure: fee.figure, note: fee.note },
    {
      key: "history",
      label: "History",
      figure: `${String(row.entry.candles)} days`,
      note: `recorded ${row.entry.date}`,
    },
  ];
}

/**
 * One sentence about the rows the filters left, with both numbers.
 *
 * A count of the visible rows alone cannot tell a reader whether a filter shortened the list, so
 * the denominator is the whole committed set. The wording deliberately does not call the committed
 * pools a catalogue of the market: they are this deployment's record.
 *
 * The singular is its own branch rather than a `pool`/`pools` noun swap, because "All 1 committed
 * pool are shown" is not English and this line is printed on every load of the page.
 */
export function committedCount(shown: number, total: number): string {
  if (shown !== total) {
    return `${String(shown)} of ${String(total)} committed ${total === 1 ? "pool" : "pools"} match the filters above.`;
  }
  if (total === 1) return "The one committed pool is shown, with its snapshot on disk.";

  return `All ${String(total)} committed pools are shown, each with a snapshot on disk.`;
}

/** The rows to draw: the query's selects applied, then the one ordering rule. */
export function committedRows(
  rows: readonly DiscoverRow[],
  query: DiscoverQuery,
): readonly DiscoverRow[] {
  return sortRows(filterRows(rows, query));
}

/**
 * One reason a reader must not have to hover for.
 *
 * `label` names the column the note is about — or, for a withheld run, the capability state it
 * explains. `rule` is the classification rule that decided it, when one did. `names` is every
 * pool the reason applies to, because one cause on six rows is one item rather than six.
 */
export type RowNote = {
  readonly key: string;
  readonly label: string;
  readonly text: string;
  readonly rule: string | null;
  readonly names: readonly string[];
};

/**
 * Every reason under the table, grouped by cause.
 *
 * ## Why the grouping is across rows and not within one
 *
 * This deployment answers `research-only / R49` for all six committed pools, because the trust
 * anchor is empty. Six list items carrying one identical sentence read as six separate problems
 * and bury the one line an operator has to act on. Grouped, the same six rows produce one item
 * that names all six pools — which is both shorter and truer: it is one missing configuration.
 *
 * The grouping key is the label, the sentence and the rule id together. Two rows that share a
 * sentence but differ in which column is missing are two items, because the reader's next step
 * differs.
 */
export function rowNotes(rows: readonly DiscoverRow[]): readonly RowNote[] {
  const grouped = new Map<string, { label: string; text: string; rule: string | null; names: string[] }>();

  for (const row of rows) {
    for (const note of [...figureNotes(row), ...capabilityNote(row)]) {
      const key = `${note.label}|${note.text}|${note.rule ?? ""}`;
      const seen = grouped.get(key);
      if (seen === undefined) grouped.set(key, { ...note, names: [rowLabel(row)] });
      else seen.names.push(rowLabel(row));
    }
  }

  return [...grouped.entries()].map(([key, note]) => ({ key, ...note }));
}

/**
 * How a note names the pool it is about.
 *
 * The ticker pair alone is not enough: this deployment records three pools pairing `SOL / USDC`
 * on three different venues, so a list of names would read `SOL / USDC, SOL / USDC, SOL / USDC`
 * and tell a reader nothing about which rows a sentence applies to. The venue is what separates
 * them, and it is already the second line of every row in the table.
 *
 * It is parenthesised rather than joined with the separator the table's venue line uses, because
 * this string is itself joined into a comma-separated list: `SOL / USDC · Orca, SOL / USDC ·
 * Raydium CLMM` gives a reader two candidate boundaries and no way to choose. `SOL / USDC (Orca)`
 * has one.
 */
export function rowLabel(row: DiscoverRow): string {
  return `${row.entry.name} (${dexLabel(row.entry.dex)})`;
}

/** One row's absent figures, grouped by reason so four dashes with one cause are one item. */
function figureNotes(row: DiscoverRow): readonly Omit<RowNote, "names">[] {
  const grouped = new Map<string, string[]>();

  for (const cell of committedCells(row)) {
    if (typeof cell.figure === "string") continue;
    const labels = grouped.get(cell.figure.reason);
    if (labels === undefined) grouped.set(cell.figure.reason, [cell.label]);
    else labels.push(cell.label);
  }

  return [...grouped.entries()].map(([text, labels]) => ({
    key: `${row.entry.pool}:${labels.join()}`,
    label: labels.join(", "),
    text,
    rule: null,
  }));
}

/**
 * Why this pool cannot be simulated, when it cannot.
 *
 * Only a granted capability is silent: a row with no note beneath the table is one Ambang holds
 * verified evidence for. The reason is the classifier's own sentence, with the rule id lifted out
 * of the parenthetical so the id is printed once and in its own monospace element.
 */
function capabilityNote(row: DiscoverRow): readonly Omit<RowNote, "names">[] {
  const { capability } = row;
  if (capability.state === "simulation-available") return [];

  return [
    {
      key: `${row.entry.pool}:capability`,
      label: CAPABILITY_LABEL[capability.state],
      text: capability.rule === null ? capability.reason : stripRule(capability.reason, capability.rule),
      rule: capability.rule,
    },
  ];
}
