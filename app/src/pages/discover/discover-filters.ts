/**
 * Discover's search and filters, as pure functions over rows.
 *
 * ## Why the options are computed from the rows
 *
 * A filter that offers a value no pool has is a filter that empties the list, and a
 * filter whose every option returns every pool is decoration. Both teach a reader that
 * the controls do not mean anything. So the option lists come from the data, and a
 * group is only rendered when it actually discriminates — see `discriminating`.
 *
 * ## Why search reads four fields
 *
 * A reader arrives holding one of four things: a pool address from a tweet, a ticker,
 * a pair like `SOL / USDC`, or a venue name. All four are recorded, so all four match.
 * The tickers come from `data/tokens.json` rather than from splitting the display name,
 * because splitting `SOL / USDC` is parsing a string the API composed.
 *
 * ## Why a blank query keeps everything
 *
 * The search input starts empty. An empty list on arrival would read as a failure of
 * the page rather than as the absence of a query.
 */
import { CAPABILITY_LABEL } from "../../state/capability.js";
import { dexLabel } from "./card-links.js";
import type { CapabilityState } from "../../state/capability.js";
import type { DiscoverRow, Coverage } from "./discover-rows.js";

export type CoverageKey = keyof Coverage;

export type DiscoverQuery = {
  readonly text: string;
  readonly dex: string;
  readonly mechanism: string;
  readonly capability: string;
  readonly coverage: CoverageKey | "";
};

export const EMPTY_QUERY: DiscoverQuery = {
  text: "",
  dex: "",
  mechanism: "",
  capability: "",
  coverage: "",
};

/** One option in a filter group. `value` is what the query carries. */
export type Option = { readonly value: string; readonly label: string };

export type FilterOptions = {
  readonly dex: readonly Option[];
  readonly mechanism: readonly Option[];
  readonly capability: readonly Option[];
  readonly coverage: readonly Option[];
};

/**
 * A sentinel for "this pool recorded nothing here".
 *
 * Not the empty string: that is the `<select>`'s own "All" value, and a group whose
 * absent case shared it would render an unlabelled option that meant everything.
 */
const ABSENT = "none";

const MECHANISM_LABEL: Readonly<Record<string, string>> = {
  clmm: "Concentrated liquidity",
  cp: "Constant product",
  unknown: "Mechanism not recorded",
  [ABSENT]: "Mechanism unknown",
};

const COVERAGE_LABEL: Readonly<Record<CoverageKey, string>> = {
  hourly: "Hourly series recorded",
  basis: "Wrapper basis recorded",
  exit: "Exit scan recorded",
};

/**
 * The option lists, restricted to groups that discriminate.
 *
 * A group with one option would return the same list for every choice, so it is
 * dropped. A group with every option returning the whole catalogue would be the same
 * failure with more markup, and the coverage groups are where that happens: five of the
 * six committed pools have an exit scan, so the filter still discriminates, while a
 * hypothetical field every pool shared would not.
 *
 * ## Why each column is read through an accessor
 *
 * The value a filter offers and the value it compares against must be the same string,
 * or the option selects nothing. `dexValue` and `mechanismValue` are used by both sides
 * for that reason, and they exist because the naive `?? ""` was wrong in a way no test
 * caught until one was written: a pool with no recorded venue produced the empty string,
 * which is also what `<option value="">All</option>` carries. The group then rendered a
 * blank first option that selected everything, and a reader could not tell it apart from
 * "All". `ABSENT` is a value no venue id can collide with.
 */
export function filterOptions(rows: readonly DiscoverRow[]): FilterOptions {
  return {
    dex: optionsOf(rows, dexValue, dexOptionLabel, rows.length),
    mechanism: optionsOf(rows, mechanismValue, (value) => MECHANISM_LABEL[value] ?? value, rows.length),
    capability: optionsOf(
      rows,
      (row) => row.capability.state,
      (value) => CAPABILITY_LABEL[value as CapabilityState] ?? value,
      rows.length,
    ),
    coverage: coverageOptions(rows),
  };
}

/**
 * A venue option's label.
 *
 * The product-name table is `card-links.ts`, which the card also uses, so the filter and
 * the card cannot disagree about what a venue is called. `ABSENT` is the one value that
 * table has no opinion on — it is not a venue — so it is named here, where the sentinel
 * lives.
 */
function dexOptionLabel(value: string): string {
  return value === ABSENT ? "Venue not recorded" : dexLabel(value);
}

function dexValue(row: DiscoverRow): string {
  return row.entry.dex ?? ABSENT;
}

/**
 * The mechanism, keeping three cases apart.
 *
 * `clmm`/`cp` are identified, `unknown` is recorded-but-unidentified, and `ABSENT` means
 * there is no snapshot at all. The last two are different facts — one is the pool's own
 * record being incomplete, the other is Ambang holding no file — and collapsing them
 * would let a filter for "Mechanism not recorded" return a pool nothing was recorded for.
 */
function mechanismValue(row: DiscoverRow): string {
  return row.snapshot === null ? ABSENT : row.snapshot.pool.type;
}

/**
 * Distinct values in one column, as options, when there is more than one.
 *
 * `total` is the row count: a group is kept only when at least two distinct values
 * exist *and* at least one value does not cover every row. The second half matters
 * because a group of `["all"]` and `["clmm", "unknown"]` where every row is `clmm` is
 * still a group that cannot discriminate.
 */
function optionsOf(
  rows: readonly DiscoverRow[],
  read: (row: DiscoverRow) => string,
  label: (value: string) => string,
  total: number,
): readonly Option[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = read(row);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const discriminating = [...counts.values()].some((count) => count < total);
  if (counts.size < 2 || !discriminating) return [];

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "en"))
    .map(([value]) => ({ value, label: label(value) }));
}

/** The three coverage toggles, each kept only when some pool has it and some does not. */
function coverageOptions(rows: readonly DiscoverRow[]): readonly Option[] {
  const keys: readonly CoverageKey[] = ["hourly", "basis", "exit"];

  return keys
    .filter((key) => {
      const withIt = rows.filter((row) => row.coverage[key]).length;
      return withIt > 0 && withIt < rows.length;
    })
    .map((key) => ({ value: key, label: COVERAGE_LABEL[key] }));
}

/** Applies every part of the query. Each clause is independent and all must hold. */
export function filterRows(
  rows: readonly DiscoverRow[],
  query: DiscoverQuery,
): readonly DiscoverRow[] {
  const needle = query.text.trim().toLowerCase();

  return rows.filter(
    (row) =>
      matchesText(row, needle) &&
      matchesValue(query.dex, dexValue(row)) &&
      matchesValue(query.mechanism, mechanismValue(row)) &&
      matchesValue(query.capability, row.capability.state) &&
      matchesCoverage(row, query.coverage),
  );
}

/**
 * Search over the address, the display name, the recorded tickers and the venue.
 *
 * The address is matched on its full string as well as on any substring, because a
 * reader pasting half a base58 address from a screenshot is doing something reasonable.
 */
function matchesText(row: DiscoverRow, needle: string): boolean {
  if (needle === "") return true;

  const haystack = [row.entry.pool, row.entry.name, row.entry.dex ?? "", ...row.symbols];
  return haystack.some((value) => value.toLowerCase().includes(needle));
}

function matchesValue(selected: string, value: string): boolean {
  return selected === "" || selected === value;
}

function matchesCoverage(row: DiscoverRow, selected: string): boolean {
  if (selected === "") return true;
  return row.coverage[selected as CoverageKey] === true;
}

/** Whether any part of the query is set, so a screen can offer a way to clear it. */
export function isFiltered(query: DiscoverQuery): boolean {
  return (
    query.text.trim() !== "" ||
    query.dex !== "" ||
    query.mechanism !== "" ||
    query.capability !== "" ||
    query.coverage !== ""
  );
}
