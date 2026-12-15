/**
 * What the one live panel renders once it has a request or a response.
 *
 * ## Why one component for four rankings
 *
 * The four readings — top by volume, filtered by liquidity, newest, trending — all settle
 * into the same record type and are all rendered as the same table. They differ only in
 * the words describing what was asked and what the provider says the list covers, so the
 * differences are values passed in rather than four output branches that could drift.
 *
 * ## Why the KPI row is no longer here
 *
 * The design sheet puts the page's four headline figures *above* the filter bar and the table,
 * beside the shortlist and the distribution — three bands over one set of rows. This component
 * used to draw the same four cards at the top of the table panel, which put the summary below
 * the filters and left the page with no band between the search row and the rows themselves.
 * The row now lives in `LiveSummary`, once, above both. Its arithmetic did not move: both
 * placements read `overviewCards`, and the `LiveView` this component is handed is the same
 * value `LiveSummary` summarised, so the cards and the table cannot describe different rows.
 *
 * ## Why an empty page, an empty lane and an unknown lane are three sentences
 *
 * They are three different facts:
 *
 *   - `view.shown` empty with `view.fetched` zero means the provider returned nothing for
 *     this filter.
 *   - A page with rows where the lane excluded all of them means the provider did return
 *     pools and none was in the lane — a real answer, computed against a catalogue in hand.
 *   - A chosen lane with no catalogue yet means the lane is *not known*, so no row is
 *     excluded and the surface says it is still reading. Presenting that as "none here is a
 *     stock" would turn a failed request into a claim about the market.
 *
 * One sentence for all three would let a reader conclude "there are no tokenized stocks on
 * Solana" from a page that simply did not include one, or from a request that never arrived.
 *
 * ## Why the count is worded per source
 *
 * A discovery list is ranked by a sort the reader chose, so its count line names that
 * sort. A feed is a provider ranking with no sort at all, so its count line says how many
 * rows arrived and whether the endpoint could call that the whole list. Printing a
 * "Ranked by …" sentence for a feed would describe a request that was never sent.
 */
import { LivePoolTable, LivePoolTableSkeleton } from "./LivePoolTable.js";
import { filterLine, readLabel, tableCaption } from "./discovery-controls.js";
import { completenessLabel } from "./live-figures.js";
import { asSentence } from "./search-messages.js";
import { isFeedKind } from "./usePoolRead.js";
import type { AssetLane } from "./AssetControl.js";
import type { LiveView } from "./live-view.js";
import type { PoolRead, ReadRequest, ReadState } from "./usePoolRead.js";

export function ReadOutput({
  read,
  view,
}: {
  readonly read: PoolRead;
  /** The rows the page is about, resolved once by `liveViewOf`. `null` until the read settles. */
  readonly view: LiveView | null;
}) {
  const { state } = read;

  if (state.status === "idle") return null;
  if (state.status === "loading") return <ReadingRows request={state.request} />;
  if (state.status === "failed") return <FailedRead state={state} />;
  // Unreachable: a ready read always resolves to a view. The guard is what lets the type
  // system hold both facts at once instead of a non-null assertion.
  if (view === null) return null;

  return <ReadResults view={view} />;
}

/**
 * The wait, drawn at the size of the table it will become.
 *
 * This panel resolved from a 22px sentence into a 400px table, so the page below it jumped on
 * arrival and a reader who had started on the next panel lost their place. `LivePoolTableSkeleton`
 * owns the row and column counts, so the reserved frame cannot drift from the head it mirrors.
 */
function ReadingRows({ request }: { readonly request: ReadRequest }) {
  return <LivePoolTableSkeleton label={`${readLabel(request)} — reading the live ranking…`} />;
}

/**
 * A failed read, as unavailable rather than as an empty list.
 *
 * The sentence names which list failed, because four rankings share this panel and
 * "unavailable" alone would not say which one the reader lost.
 */
function FailedRead({
  state,
}: {
  readonly state: Extract<ReadState, { readonly status: "failed" }>;
}) {
  return (
    <p className="ui-hint ui-hint--warning" role="status">
      {readLabel(state.request)} unavailable: {asSentence(state.error)} Nothing is shown rather
      than an empty list that would read as &ldquo;no such pool&rdquo;.
    </p>
  );
}

/**
 * The settled page: what was asked, what came back, and the rows.
 *
 * The order is the reading order the design sheet uses for this band — what this list is, how
 * complete it is, then the rows — with the lane's own state stated above the table because the
 * table may hold every row unfiltered.
 */
function ReadResults({ view }: { readonly view: LiveView }) {
  return (
    <>
      <p className="feed-panel__scope">{view.scope}</p>
      <p className="discover__count" role="status">
        {countLine(view.request, view.fetched, view.completeness.status === "complete")}
      </p>
      <p className="ui-hint ui-hint--muted">
        {completenessLabel(view.completeness)} Each pool opens on its live detail page.
      </p>
      <LaneNote lane={view.lane} addresses={view.addresses} fetched={view.fetched} />
      <Rows view={view} />
    </>
  );
}

/**
 * The lane's own state, when it is a state a reader has to know about.
 *
 * A chosen lane with no catalogue is the case this exists for: the rows below are *not*
 * filtered, so a reader who does not see this sentence would believe the list is the
 * answer to their filter. It is stated above the table rather than inside it because the
 * table may hold every row.
 */
function LaneNote({
  lane,
  addresses,
  fetched,
}: {
  readonly lane: AssetLane;
  readonly addresses: ReadonlySet<string>;
  readonly fetched: number;
}) {
  if (lane === "" || fetched === 0) return null;

  if (addresses.size > 0) return null;

  return (
    <p className="ui-hint ui-hint--warning" role="status">
      The tokenized-stock catalogue has not been read, so these {String(fetched)} rows are not
      classified and none was excluded. Choose the lane again once it has loaded.
    </p>
  );
}

/**
 * The count, worded so neither a full page nor a chosen sort is misreported.
 *
 * A feed has no sort and no total, so "20 pools shown — the feed may hold more" is the
 * honest form: a full page is not evidence of the end. A discovery list was ranked by a
 * sort the reader chose, so the line names that sort and leaves the completeness verdict
 * to the sentence under it.
 */
function countLine(request: ReadRequest, count: number, complete: boolean): string {
  if (!isFeedKind(request.kind)) return filterLine(request);

  const noun = count === 1 ? "pool" : "pools";
  if (complete) return `${String(count)} ${noun}, and that is the whole list.`;
  return `${String(count)} ${noun} shown — the feed may hold more.`;
}

/**
 * The rows, or the sentence that explains why there are none.
 *
 * The scroll region's name is composed from the request that produced the rows, so a
 * reader who reaches the region from a screen reader's region list is told which ranking
 * they are in rather than "scrollable region".
 */
function Rows({ view }: { readonly view: LiveView }) {
  if (view.shown.length > 0) {
    return <LivePoolTable records={view.shown} label={tableCaption(view.request)} />;
  }

  if (view.fetched > 0) return <LaneEmpty fetched={view.fetched} lane={view.lane} />;

  return <NoRows request={view.request} />;
}

/**
 * An empty page, said differently for a chosen filter and for a provider ranking.
 *
 * A filter the reader set is theirs to change, and the provider applies it before paging —
 * so an empty page means this filter matched nothing on this page, not that no such pool
 * exists. A feed with no rows is a fact about the feed at this moment.
 */
function NoRows({ request }: { readonly request: ReadRequest }) {
  if (isFeedKind(request.kind)) {
    return (
      <p className="ui-hint ui-hint--muted">
        The feed returned no rows. That is a fact about the feed at this moment, not a statement
        that no such pool exists.
      </p>
    );
  }

  return (
    <p className="ui-hint ui-hint--muted">
      No pool matched this filter. That is a fact about the filter at this moment, not a
      statement that no such pool exists — and the provider applies the filter before paging,
      so an empty page means this filter matched nothing on this page.
    </p>
  );
}

/**
 * No row survived the asset lane, out of a page that did return rows.
 *
 * The count is printed because it is the difference between "the ranking is empty" and "the
 * ranking had rows and none was in the lane". The last sentence repeats that the lane filters a
 * page rather than the network, which is the limit a reader would otherwise not know. The lane
 * is a match against CoinGecko's own RWA list, not an Ambang opinion, so the sentence names that
 * list: saying "committed lane" would describe a source the filter no longer reads.
 */
function LaneEmpty({ fetched, lane }: { readonly fetched: number; readonly lane: AssetLane }) {
  if (lane === "") return null;

  const noun = fetched === 1 ? "The one pool returned is" : `All ${String(fetched)} pools returned are`;
  const laneName =
    lane === "stock"
      ? "CoinGecko's tokenized-stock catalogue"
      : "the tokenized-stock catalogue";

  return (
    <p className="ui-hint ui-hint--muted">
      {noun} outside {laneName}. The filter narrows the rows already fetched, so a pool the
      ranking did not return cannot appear here.
    </p>
  );
}
