/**
 * The page's one filter section: every control, in the group that names what it narrows.
 *
 * ## Why this is one block and not two
 *
 * Discover used to render two filter clusters: four selects inside the search card, and a
 * liquidity floor plus an asset lane inside the live card. They looked like two unrelated
 * settings panels for one page, and a reader had to work out which controls affected which
 * rows. They are one bar now, with the three scopes stated as sub-labels:
 *
 *   - **Sent to CoinGecko** — the liquidity floor and the ranking. These change the
 *     request, so they answer "which pool on the network is deepest" rather than
 *     reordering the rows already fetched.
 *   - **Narrows the live rows** — the asset lane. The provider has no asset-class
 *     parameter, so this one can only narrow the page that arrived.
 *   - **Narrows the committed catalogue** — venue, mechanism, capability, recording.
 *     These read facts only a committed row carries.
 *
 * A reader must be able to tell a control that costs an API request from one that filters
 * what is already on screen, and one bar with three labelled scopes says that once instead
 * of twice in two places.
 *
 * ## Why a scope can be absent
 *
 * The floor and the ranking are megafilter parameters, so for the other three rankings that
 * scope is not rendered at all; and a catalogue group that cannot discriminate is dropped
 * for the same reason. An empty `<select>` offers a control that does nothing, and a filter
 * which cannot work must not be shown. The wording for every one of these decisions lives
 * in `filter-summary.ts`, so this file is markup and nothing else.
 */
import type { ReactNode } from "react";

import { AssetControl } from "./AssetControl.js";
import { ReserveControl } from "./ReserveControl.js";
import { catalogueLabels, cleared, groupsOf, idleLine, liveLabels } from "./filter-summary.js";
import type { AssetLane } from "./AssetControl.js";
import type { Group } from "./filter-summary.js";
import type { StockState } from "./useStockCatalogue.js";
import type { PoolRead, ReadRequest } from "./usePoolRead.js";
import type { DiscoverQuery, FilterOptions } from "./discover-filters.js";

/**
 * The live half of the bar: the controls that shape or narrow the live ranking.
 *
 * Passed as one value so the bar has a single prop for "the live scope is present" — a page
 * that renders only the committed catalogue (or a test of it) omits it and gets the
 * catalogue group alone.
 */
export type LiveFilters = {
  readonly read: PoolRead;
  readonly current: ReadRequest | undefined;
  readonly busy: boolean;
  readonly lane: AssetLane;
  readonly onLane: (next: AssetLane) => void;
  readonly stock: StockState;
  readonly onLoadStock: () => void;
  /** Clears the live narrowing: the asset lane, and the floor by re-reading. */
  readonly onClear: () => void;
};

export function DiscoverControls({
  query,
  options,
  onChange,
  live,
}: {
  readonly query: DiscoverQuery;
  readonly options: FilterOptions;
  readonly onChange: (next: DiscoverQuery) => void;
  readonly live?: LiveFilters;
}) {
  const groups = groupsOf(options);
  const active = [...catalogueLabels(query, groups), ...liveLabels(live)];

  return (
    <div className="discover__controls">
      <div className="discover__filters-head">
        <p className="discover__filters-label">Filters</p>
        <ActiveSummary active={active} query={query} onChange={onChange} live={live} />
      </div>
      <div className="discover__filters" role="group" aria-label="Filters">
        {live === undefined ? null : <LiveScopes live={live} />}
        {groups.length === 0 ? null : (
          <Scope label="Narrows the committed catalogue" wide>
            {groups.map((group) => (
              <SelectGroup key={group.key} group={group} query={query} onChange={onChange} />
            ))}
          </Scope>
        )}
      </div>
    </div>
  );
}

/**
 * The two live scopes, each rendered only when it holds a control.
 *
 * The floor and the ranking are megafilter parameters: the top-pools endpoint takes a sort
 * but no reserve bound, and the feeds take neither. So `current.kind === "megafilter"` is
 * the whole condition, and it is checked once here rather than in each control.
 */
function LiveScopes({ live }: { readonly live: LiveFilters }) {
  return (
    <>
      {live.current?.kind === "megafilter" ? (
        <Scope label="Sent to CoinGecko">
          <ReserveControl read={live.read} request={live.current} busy={live.busy} />
        </Scope>
      ) : null}
      <Scope label="Narrows the live rows">
        <AssetControl
          lane={live.lane}
          onChange={live.onLane}
          stock={live.stock}
          onLoadStock={live.onLoadStock}
        />
      </Scope>
    </>
  );
}

/** One scope: a visible sub-label and the controls that belong to it. */
function Scope({
  label,
  wide,
  children,
}: {
  readonly label: string;
  /** `true` for the three-select catalogue group, which needs three tracks on one row. */
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={
        wide === true ? "discover__filters-group discover__filters-group--wide" : "discover__filters-group"
      }
    >
      <p className="discover__filters-scope">{label}</p>
      {children}
    </div>
  );
}

/**
 * How many filters are set, which ones, and the one control that clears them.
 *
 * The labels are printed rather than summarised as a number alone: "2 filters" tells a
 * reader the list is narrowed but not by what, and the whole point of showing the state is
 * that the controls themselves are easy to lose track of on a narrow screen.
 *
 * ## Why this is a `<div>` and not a `<p>`
 *
 * It holds a `<button>`. A `<p>` may only contain phrasing content, so a button inside one
 * makes the browser close the paragraph early and React 19 reports `<button> cannot be a
 * descendant of <p>` on every render — the same fault `CapabilityStatus` documents.
 */
function ActiveSummary({
  active,
  query,
  onChange,
  live,
}: {
  readonly active: readonly string[];
  readonly query: DiscoverQuery;
  readonly onChange: (next: DiscoverQuery) => void;
  readonly live: LiveFilters | undefined;
}) {
  if (active.length === 0) return <p className="discover__filters-state">{idleLine(live)}</p>;

  return (
    <div className="discover__filters-state discover__filters-state--active">
      <span>
        {active.length === 1 ? "1 filter active" : `${String(active.length)} filters active`}:{" "}
        {active.join(" · ")}
      </span>
      <button
        type="button"
        className="ui-button ui-button--quiet discover__filters-clear"
        onClick={() => {
          onChange(cleared(query));
          live?.onClear();
        }}
      >
        Clear filters
      </button>
    </div>
  );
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
