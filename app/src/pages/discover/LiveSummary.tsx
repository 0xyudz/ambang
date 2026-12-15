/**
 * The two bands the design sheet puts between the search row and the table.
 *
 * ## Why the summary is a page band and not the table's own header
 *
 * The sheet draws four KPI cards, then a split of three named pools against one overview chart,
 * and only then the filter chips and the table. That order is the reading order: what is on this
 * page, which pools carry it, and only then the rows. A summary rendered inside the table's own
 * panel would sit *below* the filter bar, so a reader would meet twenty rows before learning what
 * they add up to — and the four cards would be summarising rows the reader had already scrolled
 * past.
 *
 * ## Why every figure here comes from one `LiveView`
 *
 * The cards, the shortlist and the distribution are three views of one page of rows, and the
 * asset lane decides which rows those are. `liveViewOf` resolves that once; this component reads
 * it and computes nothing about scope for itself. See `live-view.ts`.
 *
 * ## Why nothing renders while the read is not settled
 *
 * Four cards that each say "nothing yet" above a table that is still loading is four frames of
 * noise around a fact the table's skeleton already states. And after a failure the panel's own
 * sentence is the answer; a summary band would be a second place to read the same absence.
 */
import { KpiRow } from "../../components/Kpi.js";
import { ShareCards } from "./ShareCards.js";
import { VolumeShareCard } from "./VolumeShareCard.js";
import { kpiRow } from "./kpi-row.js";
import { overviewCards, volumeSum } from "./page-aggregates.js";
import { rankedShares } from "./page-shares.js";
import type { LiveView } from "./live-view.js";

export function LiveSummary({ view }: { readonly view: LiveView | null }) {
  // Nothing to summarise: the read is idle, loading or failed, and the panel below says which.
  if (view === null || view.shown.length === 0) return null;

  const cards = overviewCards(view.shown);
  const shares = rankedShares(view.shown, volumeSum(view.shown));

  return (
    <div className="discover__summary">
      <KpiRow items={kpiRow(cards)} />

      <div className="ui-split ui-split--even">
        <Shortlist shares={shares} total={view.shown.length} />
        <VolumeShareCard
          card={cards.find((entry) => entry.id === "volume")}
          shares={shares}
          total={view.shown.length}
        />
      </div>
    </div>
  );
}

/**
 * The sheet's "Trending Pools" band, headed for what it actually is.
 *
 * The three cards are the first three rows of the same ranking the distribution draws, so the
 * band and the chart beside it cannot disagree about which pool is largest. When no row reported
 * a volume the band still renders its frame and says why: a vanished panel would leave the reader
 * unable to tell "no volume was reported" from "this build has no such panel".
 */
function Shortlist({
  shares,
  total,
}: {
  readonly shares: ReturnType<typeof rankedShares>;
  readonly total: number;
}) {
  return (
    <section className="ui-card share-band" aria-labelledby="share-band-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="share-band-heading">
          Largest by volume
        </h2>
        <span className="ui-tag">{`${String(total)} pools shown`}</span>
      </div>

      {shares.length === 0 ? (
        <p className="ui-hint ui-hint--muted">
          No pool on this page reported a 24h volume, so there is no ranking to draw. The card
          above says how many of how many rows were missing it.
        </p>
      ) : (
        <>
          <ShareCards shares={shares} />
          <p className="ui-hint ui-hint--muted">
            The three largest 24h volumes among the pools on this page, in the order the
            distribution beside them uses. Not a provider trend ranking: the pool resource
            carries no change over time, so this band ranks size now and says nothing about
            direction.
          </p>
        </>
      )}
    </section>
  );
}
