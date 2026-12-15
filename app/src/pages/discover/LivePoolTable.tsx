/**
 * A page of live CoinGecko pools, as a dense table.
 *
 * ## Why this replaces the card list rather than sitting beside it
 *
 * The card is the right shape for *one* pool: it has room for the capability sentence,
 * the provenance note and the "no simulation link" footer. It is the wrong shape for
 * twenty, because a reader comparing twenty pools wants the same field in the same place
 * on every row — and a stack of cards puts the fee tier of the fifth pool 900px below the
 * fee tier of the first. Both surfaces render the same record through the same formatters,
 * so the two cannot disagree about a number; only the layout differs.
 *
 * ## Why the columns are these eight and no others
 *
 * Each one is a field the market-data contract actually carries, and each has a formatter
 * in `live-figures.ts` that resolves an absence to an em dash with its reason. A column
 * with no such formatter would have to invent a number, so there is no column for a score,
 * a holder count, a risk rating, a price change or an "organic" flag: CoinGecko publishes
 * none of those for a pool, and a table is where an invented column would look most like a
 * measurement. The capability chip is the last column because it is a fact about Ambang,
 * not about the pool, and it belongs at the edge where the card also put it.
 *
 * ## Why the header is a real `<thead>` and the row label is a `<th scope="row">`
 *
 * The cells are comparable figures in named columns, which is what a table means. A
 * screen reader moving across a row then announces "24h volume, $17.9 M" rather than a
 * flat sequence of numbers, and the pool's name — the cell a reader orients by — is the
 * row's header rather than one more data cell.
 *
 * ## Why the caption is a legend and not a title
 *
 * A `<caption>` is normally the table's title, but this table's title is already stated
 * twice above it: the panel's heading names the list and the count line names the sort.
 * A caption that repeated them would be a third copy of one sentence in a row of three.
 * So the caption says the one thing a reader of a dense table needs and the page does not
 * otherwise say: that an em dash is an absence with a reason, not a zero.
 *
 * ## Why the scroll region's label is the request
 *
 * `ScrollableTable` requires a name because "scrollable region" is not one, and a screen
 * reader offers its regions as a list. The request that produced the rows — the list and
 * the sort — is what makes this region that region, so the caller passes it in rather
 * than this component inventing a name for a request it never saw.
 */
import { ScrollableTable } from "../../components/ScrollableTable.js";
import { TableSkeleton } from "../../components/TableSkeleton.js";
import { LivePoolRow } from "./live-pool-row.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/**
 * The caption, stated once so the markup and the tests agree on the wording.
 *
 * It is the table's legend rather than its title — see the module note above.
 */
export const TABLE_LEGEND =
  "One row per pool. A dash means CoinGecko did not report that figure, and the reason " +
  "travels as its tooltip. Every figure is a reading, not a measurement Ambang made.";

/**
 * How many columns the head writes.
 *
 * Exported because the loading skeleton has to reserve the table's width, and a second literal
 * there would drift the moment a column was added: the skeleton would hold open a narrower frame
 * than the table it resolves into, which is the jump the skeleton exists to prevent. The tests
 * assert this against the rendered `<thead>`, so the number cannot be right here and wrong there.
 */
export const LIVE_TABLE_COLUMNS = 8;

/**
 * The table's shape, held open while its rows are read.
 *
 * ## Why this lives beside `LivePoolTable`
 *
 * It reserves the exact frame that component will fill: a header row and ten body rows over
 * `LIVE_TABLE_COLUMNS` columns. Keeping the two in one module is what stops the reserved width
 * from drifting when a column is added — the skeleton would otherwise hold open a narrower frame
 * than the table it resolves into, which is the jump it exists to prevent.
 *
 * ## Why it replaces the loading line rather than sitting beside it
 *
 * The panel resolved from a 22px sentence into a table over 400px tall, so the page below it
 * jumped on arrival and a reader who had started on the next panel lost their place. Ten rows is
 * a full page of the ranking, and the blocks carry no text at all, so nothing here can be read as
 * a value, a zero or a failed read.
 */
export function LivePoolTableSkeleton({ label }: { readonly label: string }) {
  return <TableSkeleton rows={10} columns={LIVE_TABLE_COLUMNS} label={label} />;
}

export function LivePoolTable({
  records,
  label,
}: {
  readonly records: readonly MarketPoolRecord[];
  /** The accessible name of the scroll region. Required by `ScrollableTable`. */
  readonly label: string;
}) {
  // Seven headers over an empty `<tbody>` reads as "the ranking is empty" — a claim about
  // the market. Zero rows means nothing was read, and each caller has its own sentence for
  // that, so the table renders nothing rather than an empty frame.
  if (records.length === 0) return null;

  return (
    <ScrollableTable label={label} className="pool-table-wrap">
      <table className="ui-table pool-table">
        <caption className="pool-table__caption">{TABLE_LEGEND}</caption>
        <PoolTableHead />
        <tbody>
          {records.map((record) => (
            <LivePoolRow key={record.poolAddress} record={record} />
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}

/**
 * The eight columns, in the order a reader reads them.
 *
 * Split out only to keep the component inside the file's statement budget; it is one
 * `<tr>` and its content is the whole vocabulary of the table, so it is worth being able
 * to read on its own. The count is `LIVE_TABLE_COLUMNS`, which the loading skeleton also
 * reads, and a test compares the two so a ninth `<th>` cannot be added without the
 * skeleton's reserved width following it.
 */
function PoolTableHead() {
  return (
    <thead>
      <tr>
        <th scope="col">Pool</th>
        <th scope="col">Reading</th>
        <th scope="col" className="ui-table__num">
          Price
        </th>
        <th scope="col" className="ui-table__num">
          Liquidity
        </th>
        <th scope="col" className="ui-table__num">
          24h volume
        </th>
        <th scope="col" className="ui-table__num">
          24h trades
        </th>
        <th scope="col" className="ui-table__num">
          Fee tier
        </th>
        <th scope="col">Capability</th>
      </tr>
    </thead>
  );
}
