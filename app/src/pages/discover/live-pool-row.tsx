/**
 * One live CoinGecko pool, as a table row.
 *
 * ## Why a row and not the card
 *
 * `LivePoolCard` prints five figures as a block, a source note of four sentences and
 * two footers, so twenty of them are ~2000px of scrolling before a reader can compare
 * the first pool's volume with the twentieth's. A table puts the same fields in named
 * columns, which is the one layout in which a column can be scanned. Nothing is
 * dropped to get there: every figure the card printed is a cell here, and the sentences
 * the card printed in full become the `title` of the cell they qualify.
 *
 * ## Why the Reading column comes before the figures
 *
 * The card states origin, freshness and completeness *above* its numbers, because a
 * reader who scans figures first will assume they are live. A table has a fixed column
 * order, so the same rule is kept by placing provenance second — after the pool's
 * identity and before the first figure. A cached reading says "Cached live data" in the
 * same position a live one says "Live".
 *
 * ## Why the completeness sentence is printed only when it is not the common case
 *
 * `recordCompleteness` words a whole record as "One response, not paginated: this record
 * arrived whole". That sentence is true of every row of a normal page, and printing it
 * twenty times would bury the one row where it is false. So a whole record prints
 * nothing and an incomplete one prints the classifier's own wording in its cell — the
 * limitation survives, and only where there is a limitation to report.
 *
 * ## Why the pair's addresses are shortened
 *
 * The volume ranking can hold several pools pairing the same two tickers. A row that
 * named only "SOL / USDC" would be indistinguishable from its neighbours, so the venue
 * line carries the shortened address. It is shortened rather than printed whole because
 * 44 characters of base58 would set the column's width on every row; the full address
 * remains in the row's link, which is where a reader who wants it is going.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { liveCapability } from "./LivePoolCard.js";
import { LivePoolLogos } from "./LivePoolLogos.js";
import { truncateMiddle } from "./CopyableAddress.js";
import { dexLabel, poolHref } from "./card-links.js";
import { formatMissing } from "./figures.js";
import {
  activityFigure,
  freshnessDetail,
  freshnessLabel,
  liveFeeFigure,
  originDetail,
  originHeading,
  priceFigure,
  recordCompleteness,
  usdFigure,
} from "./live-figures.js";
import type { Figure } from "./figures.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export function LivePoolRow({ record }: { readonly record: MarketPoolRecord }) {
  const capability = liveCapability();

  return (
    <tr>
      <PoolCell record={record} />
      <ReadingCell record={record} />
      <td className="ui-table__num">
        <FigureCell figure={priceFigure(record.priceUsd)} />
      </td>
      <td className="ui-table__num">
        <FigureCell figure={usdFigure(record.liquidityUsd, "liquidity")} />
      </td>
      <td className="ui-table__num">
        <FigureCell figure={usdFigure(record.volumeUsd24h, "volume")} />
      </td>
      <td className="ui-table__num">
        <FigureCell figure={activityFigure(record)} />
      </td>
      <td className="ui-table__num">
        <FigureCell figure={liveFeeFigure(record.poolFeePercentage)} />
      </td>
      <td>
        <CapabilityStatus state={capability.state} hint={capability.reason} />
      </td>
    </tr>
  );
}

/**
 * The row's own name, its pair's discs, and the venue and address that tell it apart.
 *
 * ## Why the discs and the venue are inside the link
 *
 * The name is the row's one interactive target and the repository's floor for a target
 * is 40px. Two lines stacked *below* a 40px link would make every row 82px tall — which
 * is the card again, one row at a time. One 40px link holding both lines gives the same
 * target at 65px.
 *
 * It also fixes a naming problem: the volume ranking holds several pools pairing the same
 * two tickers, so "SOL / USDC" alone names four different rows. With the venue and the
 * shortened address inside the link, a screen reader's link list distinguishes them, and
 * a sighted reader scanning the column does too.
 */
function PoolCell({ record }: { readonly record: MarketPoolRecord }) {
  const name = record.name.present ? record.name.value : record.poolAddress;
  const venue = record.dex.present ? dexLabel(record.dex.value) : "Venue not reported";

  return (
    <th scope="row" className="pool-table__pool">
      <a
        className="pool-table__name"
        href={poolHref(record.poolAddress)}
        title={record.poolAddress}
      >
        <span className="pool-table__label">
          <LivePoolLogos record={record} />
          {name}
        </span>
        <span className="pool-table__venue">
          {venue} · {record.network} ·{" "}
          <span className="pool-table__address">{shortAddress(record.poolAddress)}</span>
        </span>
      </a>
    </th>
  );
}

/**
 * When the record was read and how old it is.
 *
 * Both words carry their sentence in a `title` rather than beside them: the sentences are
 * full clauses, and a column of them would be the card again. An incomplete record adds its
 * limitation as visible text, because a limitation a reader has to hover to find is a
 * limitation the surface has hidden.
 *
 * The cell stays a table cell — the two lines are block spans inside it. `display: flex`
 * on a `<td>` takes the cell out of the table's column model, which is what produced a
 * stray vertical rule where the column boundary should have been.
 */
function ReadingCell({ record }: { readonly record: MarketPoolRecord }) {
  const limitation =
    record.completeness.status === "complete" ? null : recordCompleteness(record.completeness);

  return (
    <td className="pool-table__reading">
      <span title={originDetail(record.origin)}>{originHeading(record.origin)}</span>
      <span title={freshnessDetail(record.freshness)}>{freshnessLabel(record.freshness)}</span>
      {limitation === null ? null : (
        <span className="pool-table__limitation">{limitation}</span>
      )}
    </td>
  );
}

/** A figure, or the em dash with its reason — never `0`, which is a measurement. */
function FigureCell({ figure }: { readonly figure: Figure }) {
  if (typeof figure === "string") return <>{figure}</>;

  return (
    <span className="pool-table__missing" title={figure.reason}>
      {formatMissing(figure)}
    </span>
  );
}

/**
 * The address, shortened by the product's one rule.
 *
 * `truncateMiddle` is the same function the copy control uses, so a shortened address in this
 * row and a shortened address on the pool page are cut at the same place. They were two copies
 * of "six and four" before, which is the kind of pair that stays equal until one of them is
 * changed.
 */
function shortAddress(address: string): string {
  return truncateMiddle(address);
}
