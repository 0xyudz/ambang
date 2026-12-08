/**
 * Filter controls for the committed catalogue.
 *
 * These dropdowns appear below the unified search when viewing results,
 * allowing users to narrow the committed pools by venue, mechanism,
 * capability, and recording coverage.
 *
 * ## Why the controls are data
 *
 * The four groups differ only in which field they read and how a value is labelled, so
 * they are one component over a list rather than four near-identical renders. A fifth
 * group later is an entry in `filterOptions`, not a fourth copy of the same markup.
 *
 * ## Why a group can be empty
 *
 * `filterOptions` drops a group that cannot discriminate. Rendering an empty `<select>`
 * would offer a control that does nothing, and the brief is explicit that a filter which
 * cannot work must not be shown at all. A group with no options simply is not here.
 *
 * ## Why the field classes come from the system
 *
 * `.ui-field`, `.ui-input` and `.ui-select` are the shared input shapes. Discover is the
 * screen the rest of the product's controls will be matched against, so it uses them
 * rather than its own - that is what makes "an input looks like this" true everywhere.
 */
import type { DiscoverQuery, FilterOptions, Option } from "./discover-filters.js";

type Group = { readonly key: keyof DiscoverQuery; readonly label: string; readonly options: readonly Option[] };

export function DiscoverControls({
  query,
  options,
  onChange,
}: {
  readonly query: DiscoverQuery;
  readonly options: FilterOptions;
  readonly onChange: (next: DiscoverQuery) => void;
}) {
  const groups = groupsOf(options);

  return (
    <div className="discover__controls">
      {groups.length === 0 ? null : (
        <div className="discover__filters" role="group" aria-label="Filters">
          {groups.map((group) => (
            <SelectGroup key={group.key} group={group} query={query} onChange={onChange} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The groups that have options, in a fixed order. */
function groupsOf(options: FilterOptions): readonly Group[] {
  const groups: readonly Group[] = [
    { key: "dex", label: "Venue", options: options.dex },
    { key: "mechanism", label: "Mechanism", options: options.mechanism },
    { key: "capability", label: "Ambang capability", options: options.capability },
    { key: "coverage", label: "Recording", options: options.coverage },
  ];

  return groups.filter((group) => group.options.length > 0);
}

function SelectGroup({
  group,
  query,
  onChange,
}: {
  readonly group: Group;
  readonly query: DiscoverQuery;
  readonly onChange: (next: DiscoverQuery) => void;
}) {
  return (
    <label className="ui-field">
      <span>{group.label}</span>
      <select
        className="ui-select"
        value={query[group.key]}
        onChange={(event) => onChange({ ...query, [group.key]: event.target.value })}
      >
        <option value="">All</option>
        {group.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
