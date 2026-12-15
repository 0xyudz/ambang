import { useMemo, useState } from "react";

import { Loading } from "../../components/Loading.js";
import { CommittedBand } from "./CommittedBand.js";
import { DiscoverControls } from "./DiscoverControls.js";
import { DiscoverHeader } from "./DiscoverHeader.js";
import { LivePoolsPanel } from "./LivePoolsPanel.js";
import { LiveSummary } from "./LiveSummary.js";
import { UnifiedSearchPanel } from "./UnifiedSearchPanel.js";
import { EMPTY_QUERY, filterOptions } from "./discover-filters.js";
import { defaultSortOf } from "./discovery-controls.js";
import { liveViewOf } from "./live-view.js";
import { useDiscover } from "./useDiscover.js";
import { DEFAULT_DISCOVERY, usePoolRead } from "./usePoolRead.js";
import { useStockCatalogue } from "./useStockCatalogue.js";
import { useUnifiedSearch } from "./useUnifiedSearch.js";
import type { AssetLane } from "./AssetControl.js";
import type { DiscoverQuery } from "./discover-filters.js";
import type { LiveFilters } from "./DiscoverControls.js";

/**
 * Discover: live CoinGecko data first, with the committed catalogue behind the search box.
 *
 * ## Why the page is these six bands and in this order
 *
 * The design sheet reads top to bottom as a series of narrowing questions: what can I search,
 * how big is what I am looking at, which pools carry it, how do I narrow it, and what are the
 * rows. The bands are those questions:
 *
 *   1. `DiscoverHeader` — what the screen is.
 *   2. `UnifiedSearchPanel` — one box over both sources.
 *   3. `LiveSummary` — the four figures, then the shortlist beside the distribution.
 *   4. `DiscoverControls` — every control, in the group naming what it narrows.
 *   5. `LivePoolsPanel` — the ranking buttons and the table.
 *   6. `CommittedBand` — this deployment's six recorded pools, under the live ones.
 *
 * The summary sits *above* the filter bar because that is where the sheet puts it, and because
 * the figures are the page's answer rather than a table footer. That ordering is why the KPI
 * notes name the filters as "on this page" rather than "above": a control below a figure it
 * changes is still a control that changed it, and a sentence that said "above" would be
 * describing the layout instead of the measurement.
 *
 * ## Why the committed catalogue is the band after the live table, not the page's body
 *
 * This page used to lead with a browsable list of the pools that happen to have a
 * committed snapshot — six rows on this deployment — and the live panels were buttons
 * underneath it. A reader arriving to find out what is happening on Solana was shown
 * the six pools Ambang had recorded, which is a fact about this deployment rather than
 * about the market. The live lists lead, and the committed catalogue keeps the job it is
 * actually good at: being what the search box compares against, what decides whether a
 * verified run may be recorded for a pool, and — when CoinGecko cannot be reached — the
 * only pools on this page that exist at all.
 *
 * That last case is why the band is still here. With the live read down the page used to
 * render its head, a search box and a failure sentence, and no pool anywhere on it. So the
 * record follows the live table as `CommittedBand`: labelled as this deployment's record
 * rather than the market, narrowed by the same filter bar, and printing every reason a
 * cell is a dash. Removing it entirely was the over-correction; the ordering was the
 * actual defect.
 *
 * ## Why the notices about the catalogue do not gate anything
 *
 * Discovery is registry-independent by design: the live search and the live panels need
 * no committed snapshot. So a catalogue that is loading, empty or unreadable is reported
 * as a sentence above the live half — never as a reason to withhold it. Gating the live
 * panels on `status === "ready"` was the exact coupling this page exists to remove: a
 * reader could not research a pool because a file about *other* pools was broken.
 *
 * ## Why the filter query and the search text are separate values
 *
 * So that neither can clear the other. `query` here holds only the four select
 * filters; the search text lives in the unified search's own state. Clearing the
 * search leaves the filters standing, and changing a filter leaves the submitted
 * query intact.
 *
 * ## Why there is one filter bar above both halves
 *
 * The page has two row sources — the live ranking and the committed catalogue — and each
 * has controls that only it understands. Rendering them in two places made a reader work
 * out which select affected which rows. So they are one `DiscoverControls` block whose
 * three scopes are stated as sub-labels: what is sent to CoinGecko, what narrows the live
 * rows, and what narrows the committed catalogue. It sits above both halves because it
 * narrows both.
 *
 * ## Why the volume ranking is read on arrival
 *
 * "Which pools are moving the most money" is the question a reader arrives with, and
 * CoinGecko answers it across the whole network through its own top-pools ranking. So
 * the page spends its one automatic read on that, and the other three rankings stay
 * buttons: a second automatic read would spend a metered call on a narrower question
 * before it was asked.
 *
 * ## Why the stock catalogue is not read on arrival
 *
 * The default view is "All assets", which needs no catalogue: every row is shown and none
 * is classified. So the page spends nothing on arrival, and the 35 upstream reads behind
 * the catalogue are paid only when a reader chooses a lane.
 *
 * ## Why one hook serves all four rankings
 *
 * The four readings render the same record type through the same table, so they are one
 * panel with one state. Two hooks would mean two in-flight reads that could both be
 * loading, and the panel would have to decide which of them the table belonged to.
 *
 * ## Why the rows are resolved once, here
 *
 * `liveViewOf` is called once and its result goes to both bands. The summary and the table
 * are two presentations of one page of rows, so they have to be narrowed by the same lane
 * against the same catalogue. Resolving it here is what makes that a fact rather than a
 * convention two components happen to follow.
 */
export function DiscoverPage() {
  const { status, rows, error, warnings } = useDiscover();
  const [query, setQuery] = useState<DiscoverQuery>(EMPTY_QUERY);
  const [lane, setLane] = useState<AssetLane>("");
  const unified = useUnifiedSearch(rows, query);
  // One metered call on arrival, on the provider's own volume ranking. The other three
  // rankings read nothing until asked, because the page has already answered the first
  // question a reader arrives with.
  const read = usePoolRead(DEFAULT_DISCOVERY);
  const stock = useStockCatalogue();
  const view = liveViewOf(read, lane, stock.state);

  const options = useMemo(() => filterOptions(rows), [rows]);
  const current = read.state.status === "idle" ? undefined : read.state.request;
  const live: LiveFilters = {
    read,
    current,
    busy: read.state.status === "loading",
    lane,
    onLane: setLane,
    stock: stock.state,
    onLoadStock: stock.load,
    // Clearing the lane is local because it narrows rows already on screen. Clearing the
    // floor cannot be: the floor was sent to CoinGecko, so removing it means asking again.
    // The re-read only happens when a floor is actually set, so the button never spends a
    // call on a request that would be identical to the one already shown.
    onClear: () => {
      setLane("");
      if (current?.kind === "megafilter" && current.minReserveUsd !== undefined) {
        read.load({ kind: "megafilter", sort: current.sort ?? defaultSortOf("megafilter") });
      }
    },
  };

  return (
    <section className="discover">
      <DiscoverHeader />
      <CatalogueNotice status={status} error={error} />
      <UnifiedSearchPanel unified={unified} />
      <LiveSummary view={view} />
      <DiscoverControls query={query} options={options} onChange={setQuery} live={live} />
      <LivePoolsPanel read={read} lane={lane} stock={stock.state} />
      {status === "ready" && rows.length > 0 ? <CommittedBand rows={rows} query={query} /> : null}
      <Warnings warnings={warnings} />
    </section>
  );
}

/**
 * The state of the committed catalogue, as a sentence rather than as a gate.
 *
 * Only the three non-ready states say anything: a ready catalogue needs no notice,
 * because the search box is where it is used and the search reports its own counts.
 * `empty` is not a failure and must not read like one — a fresh clone has no snapshots
 * and still has a working live half.
 */
function CatalogueNotice({
  status,
  error,
}: {
  readonly status: "loading" | "ready" | "empty" | "error";
  readonly error: string | null;
}) {
  if (status === "loading") return <Loading>Reading the committed catalogue for search…</Loading>;

  if (status === "error") {
    return (
      <p className="ui-empty ui-empty--error" role="alert">
        Could not load the committed catalogue: {error} Live search and the live panels below are
        unaffected — they read CoinGecko directly and need no committed snapshot.
      </p>
    );
  }

  if (status === "empty") return <EmptyCatalogue />;
  return null;
}

function Warnings({ warnings }: { readonly warnings: readonly string[] }) {
  if (warnings.length === 0) return null;

  return (
    <ul className="discover__warnings">
      {warnings.map((warning) => (
        <li key={warning}>{warning}</li>
      ))}
    </ul>
  );
}

/**
 * No committed snapshots, said without closing the page.
 *
 * The search box is still worth using — it will find pools live — and the live panel
 * below works. What an empty catalogue costs is the *committed* half of a search, which
 * is what a verified run would need, so the sentence names that and not the page.
 */
function EmptyCatalogue() {
  return (
    <div className="ui-empty">
      <p>
        No snapshots are committed, so the search box has no committed catalogue to compare
        against. Run <code>npm run snapshot</code> to record one, then reload this page.
      </p>
      <p>
        Everything live below still works: the search reads CoinGecko, and the live pool panel
        reads it directly. A pool found that way can still be opened and researched — it simply
        has no committed snapshot, which is what a verified run would require.
      </p>
    </div>
  );
}
