/**
 * The one live panel on Discover: four rankings, one table.
 *
 * ## Why the two panels became one
 *
 * This was `PoolDiscoveryPanel` and `PoolFeedPanel`: one for the top-pools and megafilter
 * lists, one for the newest and trending feeds. They rendered the same record type through
 * the same table, so the split showed the reader two control clusters and two tables with
 * identical columns, and made four buttons look like two unrelated pairs. Merging them
 * costs nothing and removes one heading, one hint, one set of controls and one table.
 *
 * ## Why the controls are no longer here
 *
 * They moved into the page's single filter bar (`DiscoverControls`), which states the three
 * scopes as sub-labels: what is sent to CoinGecko, what narrows the live rows, and what
 * narrows the committed catalogue. Two clusters of selects on one page made a reader work
 * out which control affected which rows; one bar says it once. So this panel is now the
 * ranking buttons and the table, and the lane arrives as a prop.
 *
 * ## Why the ranking buttons sit directly under the heading
 *
 * The design sheet draws the table's card as chips then rows — the chips *are* the card's
 * control strip, and a reader picks a ranking the way they pick a filter. A four-sentence
 * paragraph between the heading and the chips pushed the first row 130px further down for
 * prose that explains how the panel works rather than what it is showing. That prose is a
 * disclosure at the foot of the panel now: still there, one click away, and no longer between
 * the reader and the ranking they came to choose.
 *
 * ## Why one ranking is read on arrival
 *
 * "Which pools are moving the most money" is the question a reader arrives with, and
 * CoinGecko answers it across the whole network through its own top-pools ranking. So
 * the page spends its one automatic read on that, and the other three stay buttons: a second
 * automatic read would spend a metered call on a narrower question before it was asked.
 *
 * ## Why the scope sentence and verdict are printed verbatim
 *
 * `payload.scope` is composed beside the endpoint call that makes it true, and the
 * megafilter filters *before* paging — so a short page is not an exhausted set. A surface
 * that printed a count alone would be claiming an exhaustiveness the API never promised.
 * Those sentences stay above the table, because they are qualifications on the rows below
 * them rather than an explanation of the panel.
 */
import { Icon } from "../../components/Icon.js";
import { ReadOutput } from "./ReadOutput.js";
import { READ_ORDER, defaultSortOf, readLabel } from "./discovery-controls.js";
import { liveViewOf } from "./live-view.js";
import { isFeedKind } from "./usePoolRead.js";
import type { AssetLane } from "./AssetControl.js";
import type { DiscoveryKind, FeedKind } from "../../state/market-client.js";
import type { StockState } from "./useStockCatalogue.js";
import type { PoolRead } from "./usePoolRead.js";

export function LivePoolsPanel({
  read,
  lane,
  stock,
}: {
  readonly read: PoolRead;
  readonly lane: AssetLane;
  readonly stock: StockState;
}) {
  const busy = read.state.status === "loading";
  const current = read.state.status === "idle" ? undefined : read.state.request;

  return (
    <section className="feed-panel" aria-labelledby="live-pools-title">
      <header className="ui-block-head">
        <h2 className="ui-block-head__title" id="live-pools-title">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Live pools
        </h2>
        <p className="feed-panel__count">{READ_ORDER.length} live rankings</p>
      </header>
      <div className="feed-panel__actions">
        {READ_ORDER.map((kind) => (
          <ReadButton key={kind} kind={kind} read={read} busy={busy} active={current?.kind === kind} />
        ))}
      </div>
      <ReadOutput read={read} view={liveViewOf(read, lane, stock)} />
      <RankingsNote />
    </section>
  );
}

/**
 * How the four rankings work, one click away.
 *
 * Every claim here is load-bearing: that the other three cost an API request each, that none is
 * read until asked, and that a pool found this way opens on its detail page whether or not
 * Ambang has recorded it. The last one is the sentence that stops a reader assuming a live row
 * can be simulated. So they are kept — as a `<details>`, where they are available without
 * standing between the reader and the table.
 */
function RankingsNote() {
  return (
    <details className="feed-panel__note">
      <summary className="feed-panel__note-summary">How these four rankings work</summary>
      <p className="ui-hint">
        Four live rankings read from CoinGecko. The page opens on the volume ranking; the other
        three cost one API request each, so none is read until you ask. Any pool found here opens
        on its live detail page whether or not Ambang has recorded it.
      </p>
    </details>
  );
}

/**
 * One ranking, as a button.
 *
 * The sort resets when the ranking changes: a sort offered by the megafilter is a 400 on
 * the top-pools endpoint, and a feed takes no sort at all. Carrying the previous choice
 * across would send a value the endpoint does not accept.
 */
function ReadButton({
  kind,
  read,
  busy,
  active,
}: {
  readonly kind: DiscoveryKind | FeedKind;
  readonly read: PoolRead;
  readonly busy: boolean;
  readonly active: boolean;
}) {
  const request = isFeedKind(kind) ? { kind } : { kind, sort: defaultSortOf(kind) };

  return (
    <button
      type="button"
      className={active ? "ui-button ui-button--primary" : "ui-button ui-button--secondary"}
      disabled={busy}
      onClick={() => {
        read.load(request);
      }}
    >
      {busy && active ? "Reading…" : readLabel(request)}
    </button>
  );
}
