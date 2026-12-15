/**
 * The committed catalogue, as a browsable band under the live ranking.
 *
 * ## Why this band exists
 *
 * Discover leads with CoinGecko, and when the upstream cannot be reached the live panel says so
 * and draws no rows. That is right for the live half — an empty table would read as "no such
 * pool" — but this deployment still holds six recorded pools, and a reader who opened Discover
 * to look at a pool met a page with no pool on it at all.
 *
 * So the record follows the live half rather than replacing it. It is second because six pools
 * with a snapshot is a fact about this build, not a picture of the market; it is *present*
 * because it is the only half of this page that can be opened and simulated at all.
 *
 * ## Why a table and not the card list
 *
 * `DiscoverList` is a stack of cards, and the page's own design draws the rows as a table. Two
 * card surfaces on one screen — a live table and a committed card stack — would read as two
 * different products, and a reader comparing the six recorded pools would have to hunt for the
 * fee tier of the fifth 600px below the fee tier of the first. The card's five figures are all
 * here as columns, through the same `figures.ts` functions, so neither surface can disagree
 * about a number.
 *
 * ## Why every reason is printed under the table
 *
 * A dash is not a zero, and the sentence behind a dash is not a tooltip. In a dense table that
 * sentence does not fit in its column, so the cells carry the dash and `rowNotes` prints every
 * reason in full beneath the table — grouped by cause, so six rows that all answer `R49` produce
 * one line naming all six pools rather than six copies of one sentence.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Icon } from "../../components/Icon.js";
import { PoolLogos } from "../../components/PoolLogos.js";
import { ScrollableTable } from "../../components/ScrollableTable.js";
import { NoteList } from "./CommittedNotes.js";
import { truncateMiddle } from "./CopyableAddress.js";
import { dexLabel, mechanismWord, poolHref } from "./card-links.js";
import { committedCells, committedCount, committedRows, rowNotes } from "./committed-rows.js";
import { formatMissing } from "./figures.js";
import type { CommittedCell } from "./committed-rows.js";
import type { DiscoverQuery } from "./discover-filters.js";
import type { DiscoverRow } from "./discover-rows.js";

/**
 * What a dash means here, stated once so the markup and the tests agree.
 *
 * Not `LivePoolTable`'s legend: that one names CoinGecko, and these figures were read from the
 * committed snapshot on disk. Copying its wording would attribute a gap in the record to a
 * provider that was never asked.
 */
export const COMMITTED_LEGEND =
  "One row per committed pool. A dash means the snapshot on disk does not carry that figure, " +
  "and the reason is listed under the table. These are recorded readings, not live ones.";

export function CommittedBand({
  rows,
  query,
}: {
  /** Every committed row the page loaded. */
  readonly rows: readonly DiscoverRow[];
  /** The four selects, which are labelled as narrowing this half. */
  readonly query: DiscoverQuery;
}) {
  const shown = committedRows(rows, query);
  const notes = rowNotes(shown);

  return (
    <section className="feed-panel" aria-labelledby="committed-pools-title">
      <header className="ui-block-head">
        <h2 className="ui-block-head__title" id="committed-pools-title">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          Committed pools
        </h2>
        <p className="feed-panel__count">{committedCount(shown.length, rows.length)}</p>
      </header>
      <p className="ui-hint ui-hint--muted">
        What this deployment has captured on disk, not a picture of the market. The live lists
        above are the market read; these rows are what Ambang can open and classify.
      </p>
      {shown.length === 0 ? <NoMatch /> : <CommittedTable rows={shown} />}
      {notes.length === 0 ? null : <NoteList notes={notes} />}
    </section>
  );
}

/**
 * A filter that excluded every committed pool.
 *
 * Worded as a fact about the filter rather than about the catalogue: the reader set these
 * controls, and the rows exist. Naming the control they came from is what makes the way out
 * visible without adding a button the page does not need.
 */
function NoMatch() {
  return (
    <p className="ui-hint ui-hint--muted">
      No committed pool matches the filters above. That is a fact about the filters, not about the
      record: clear them in the filter bar and all of these rows return.
    </p>
  );
}

function CommittedTable({ rows }: { readonly rows: readonly DiscoverRow[] }) {
  return (
    <ScrollableTable label="Committed pools" className="pool-table-wrap">
      <table className="ui-table pool-table committed-table">
        <caption className="pool-table__caption">{COMMITTED_LEGEND}</caption>
        <CommittedHead />
        <tbody>
          {rows.map((row) => (
            <CommittedRow key={row.entry.pool} row={row} />
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/** Six columns: the pool, its four recorded figures, and what Ambang may do with it. */
function CommittedHead() {
  return (
    <thead>
      <tr>
        <th scope="col">Pool</th>
        <th scope="col" className="ui-table__num">
          TVL
        </th>
        <th scope="col" className="ui-table__num">
          24h volume
        </th>
        <th scope="col" className="ui-table__num">
          Fee tier
        </th>
        <th scope="col" className="ui-table__num">
          History
        </th>
        <th scope="col">Capability</th>
      </tr>
    </thead>
  );
}

function CommittedRow({ row }: { readonly row: DiscoverRow }) {
  return (
    <tr>
      <PoolCell row={row} />
      {committedCells(row).map((cell) => (
        <FigureCell key={cell.key} cell={cell} />
      ))}
      <td>
        <CapabilityStatus state={row.capability.state} />
      </td>
    </tr>
  );
}

/**
 * The pool's identity: the pair, the venue and mechanism, and the shortened address.
 *
 * The address is shortened for the same reason `LivePoolRow` shortens it — two pools on one
 * venue can pair the same tickers — and the full value stays in the link's `title` and href.
 */
function PoolCell({ row }: { readonly row: DiscoverRow }) {
  const { entry, snapshot } = row;

  return (
    <th scope="row" className="pool-table__pool">
      <a className="pool-table__name" href={poolHref(entry.pool)} title={entry.pool}>
        <span className="pool-table__label">
          <PoolLogos pool={entry.pool} />
          {entry.name}
        </span>
        <span className="pool-table__venue">
          {dexLabel(entry.dex)} · {mechanismWord(snapshot?.pool.type ?? null)} ·{" "}
          <span className="pool-table__address">{truncateMiddle(entry.pool)}</span>
        </span>
      </a>
    </th>
  );
}

/**
 * One figure: the number, its caption, or the dash with its reason as a `title`.
 *
 * The caption is the fee tier's provenance — `(a typical tier for this venue)` — which qualifies
 * a figure that exists. A dash takes no caption: its reason is already in the list under the
 * table, and two explanations for one absence read as two problems.
 */
function FigureCell({ cell }: { readonly cell: CommittedCell }) {
  return (
    <td className="ui-table__num">
      {typeof cell.figure === "string" ? (
        <Value text={cell.figure} note={cell.note} />
      ) : (
        <span className="pool-table__missing" title={cell.figure.reason}>
          {formatMissing(cell.figure)}
        </span>
      )}
    </td>
  );
}

function Value({ text, note }: { readonly text: string; readonly note: string | null }) {
  return (
    <>
      <span className="committed-table__value">{text}</span>
      {note === null ? null : <span className="committed-table__note">{note}</span>}
    </>
  );
}
