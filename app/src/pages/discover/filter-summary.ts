/**
 * What the filter bar is currently doing, in words.
 *
 * ## Why this is its own module and not part of the bar
 *
 * The bar renders; this decides. Every sentence a reader sees about the filter *state* —
 * which filters are set, what "nothing is set" means, and what the one clear control
 * resets — is a pure function of the query and the live half, so it can be asserted
 * without a DOM and the bar does not carry a branch per scope.
 *
 * ## Why the count is derived from the same keys the filters read
 *
 * `catalogueLabels` reads the same `DiscoverQuery` keys `filterRows` reads, through the
 * same option labels the selects render. A filter set to a value the rows no longer offer
 * still counts and still prints, because the reader set it and the list is being narrowed
 * by it.
 *
 * ## Why the ranking is not counted as a live filter
 *
 * It is the button the reader already pressed, and the count line under the table names it
 * ("Ranked by …"). Counting it would make every megafilter view look filtered when the
 * reader had only chosen which list to read. The liquidity floor *is* counted, because it
 * is a bound the reader set and it removes rows.
 */
import { ASSET_LABELS } from "./stock-lane.js";
import { RESERVE_FLOORS } from "./discovery-controls.js";
import type { LiveFilters } from "./DiscoverControls.js";
import type { DiscoverQuery, FilterOptions, Option } from "./discover-filters.js";

/** One catalogue filter: the query key it reads, its label, and its options. */
export type Group = {
  readonly key: keyof DiscoverQuery;
  readonly label: string;
  readonly options: readonly Option[];
};

/** The groups that have options, in a fixed order. */
export function groupsOf(options: FilterOptions): readonly Group[] {
  const groups: readonly Group[] = [
    { key: "dex", label: "Venue", options: options.dex },
    { key: "mechanism", label: "Mechanism", options: options.mechanism },
    { key: "capability", label: "Ambang capability", options: options.capability },
    { key: "coverage", label: "Recording", options: options.coverage },
  ];

  return groups.filter((group) => group.options.length > 0);
}

/** One label per set catalogue filter, in the order the selects are rendered. */
export function catalogueLabels(query: DiscoverQuery, groups: readonly Group[]): readonly string[] {
  return groups
    .filter((group) => query[group.key] !== "")
    .map((group) => {
      const value = query[group.key];
      const option = group.options.find((candidate) => candidate.value === value);
      return `${group.label}: ${option?.label ?? String(value)}`;
    });
}

/** One label per set live filter. See the note above about the ranking. */
export function liveLabels(live: LiveFilters | undefined): readonly string[] {
  if (live === undefined) return [];

  const labels: string[] = [];
  if (live.lane !== "") labels.push(`Asset: ${ASSET_LABELS[live.lane]}`);

  const floor = live.current?.minReserveUsd;
  if (live.current?.kind === "megafilter" && floor !== undefined) {
    labels.push(`Minimum liquidity: ${floorLabel(floor)}`);
  }

  return labels;
}

/** The wording the floor select uses for a bound, so the summary cannot invent one. */
function floorLabel(floor: number): string {
  const known = RESERVE_FLOORS.find((candidate) => candidate.value === floor);
  return known?.label ?? `$${floor.toLocaleString("en-US")}`;
}

/**
 * What "nothing is set" means, in the scope the bar actually has.
 *
 * A bar with live controls that said "all pools in the catalogue are shown" would be
 * describing one of its two scopes, so the sentence names both.
 */
export function idleLine(live: LiveFilters | undefined): string {
  if (live === undefined) return "All pools in the catalogue are shown.";
  return "No filter is set: every live row and the whole committed catalogue are shown.";
}

/** The query with every catalogue filter cleared, and the search text untouched. */
export function cleared(query: DiscoverQuery): DiscoverQuery {
  return { ...query, dex: "", mechanism: "", capability: "", coverage: "" };
}
