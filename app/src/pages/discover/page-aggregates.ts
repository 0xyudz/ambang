/**
 * What one page of live pools adds up to — and nothing beyond that page.
 *
 * ## Why every figure here is scoped to the rows in hand
 *
 * The mockup that drives this layout shows a market-overview row: total volume, total
 * liquidity, pool count. The provider does not publish those totals. `top` returns a
 * ranked page and `megafilter` filters *before* paging, so the rows in hand are a sample
 * of the network, not the network. Summing them and printing "Solana 24h volume: $412M"
 * would be a fabricated market statistic — the exact claim this product refuses to make.
 *
 * So the row is computed from the records the table is about to render, and every card
 * says so in its own note. A reader is told "summed across the 20 pools shown", which is
 * true, checkable, and still answers the question they arrived with: *how big are the
 * pools I am looking at*.
 *
 * ## Why an absence is never a zero
 *
 * `sumField` skips a field the API did not report and counts it as absent. The card then
 * says how many of how many contributed. A pool whose volume is missing is *not* a pool
 * with no volume, and adding `0` for it would silently understate the total by an unknown
 * amount — a wrong number that looks precise.
 *
 * ## Why the fee card is a count and not an average
 *
 * `pool_fee_percentage` is `null` upstream for every Solana pool measured (docs/gates.md
 * G2). An "average fee tier" over the handful that do report would be an Ambang number
 * dressed as a provider number. A count of how many reported is the honest summary of a
 * field that is mostly unknown, and it tells the reader exactly how much of the column
 * below they can trust.
 */
import { formatUsdCompact, missing } from "../../../../core/format/usd.js";
import type { Figure } from "./figures.js";
import type { MarketPoolRecord, Observed } from "../../../../core/types/market-data.js";

/** A sum over the rows that actually reported a value, plus how many did. */
export type Summed = {
  readonly total: number;
  readonly counted: number;
  readonly absent: number;
};

/** One headline figure, with the sentence that keeps it from being over-read. */
export type OverviewCard = {
  readonly id: string;
  readonly label: string;
  readonly figure: Figure;
  readonly note: string | null;
};

/**
 * Adds up one decimal field, treating an absence as *absent* rather than as zero.
 *
 * A value the API sent that is not a number is counted as absent too: `Number("abc")` is
 * `NaN`, and letting that into the running total would turn the whole card into `NaN`.
 */
export function sumField(
  records: readonly MarketPoolRecord[],
  pick: (record: MarketPoolRecord) => Observed<string>,
): Summed {
  let total = 0;
  let counted = 0;

  for (const record of records) {
    const field = pick(record);
    if (!field.present) continue;
    const parsed = Number(field.value);
    if (!Number.isFinite(parsed)) continue;
    total += parsed;
    counted += 1;
  }

  return { total, counted, absent: records.length - counted };
}

/**
 * The volume total, named once so the page's bands cannot each compute their own.
 *
 * The KPI card and the distribution beside it are two presentations of one sum: the card prints
 * the total and the bars divide it into shares. If each called `sumField` with its own closure,
 * the page would hold two definitions of "the volume here" that happen to agree today — and the
 * visible symptom of their disagreeing is a set of shares that do not add up to the total printed
 * above them.
 */
export function volumeSum(records: readonly MarketPoolRecord[]): Summed {
  return sumField(records, (record) => record.volumeUsd24h);
}

/** The four cards, in the order a reader asks the questions. */
export function overviewCards(records: readonly MarketPoolRecord[]): readonly OverviewCard[] {
  const total = records.length;

  return [
    poolsCard(total),
    sumCard("volume", "24h volume", volumeSum(records), total),
    sumCard("liquidity", "Liquidity", sumField(records, (record) => record.liquidityUsd), total),
    feeCard(records),
  ];
}

function poolsCard(total: number): OverviewCard {
  return {
    id: "pools",
    label: "Pools shown",
    figure: String(total),
    note:
      total === 0
        ? "The ranking returned no rows for the current filters."
        : "Rows the provider returned for this ranking, after the filters above. A full page is not evidence of the whole market.",
  };
}

/**
 * A summed dollar figure, or the reason there is no sum to show.
 *
 * The three cases are three different facts and none of them may print `$0`: nothing
 * reported (no total exists), some reported (a partial total, said so), all reported (a
 * total for these rows, said so).
 */
function sumCard(id: string, label: string, summed: Summed, total: number): OverviewCard {
  if (summed.counted === 0) {
    return {
      id,
      label,
      figure: missing(
        `The API reported ${label.toLowerCase()} for none of the ${String(total)} pools shown, ` +
          "so there is no total to show.",
      ),
      // The reason travels as the visible note as well: `FigureStrip` prints it, so the
      // dash is never bare even for a caller that reads only the markup.
      note: `No pool shown reported ${label.toLowerCase()}, so nothing can be summed.`,
    };
  }

  return {
    id,
    label,
    figure: formatUsdCompact(summed.total),
    note:
      summed.absent === 0
        ? `Summed across all ${String(total)} pools shown.`
        : `Summed across the ${String(summed.counted)} of ${String(total)} pools shown that reported it. ` +
          "The rest did not, and are not counted as zero.",
  };
}

/**
 * How many pools on this page carried a fee tier.
 *
 * Never an average, and never a `0%`: a missing tier is unknown, which is the fact the
 * count reports.
 */
function feeCard(records: readonly MarketPoolRecord[]): OverviewCard {
  const reported = records.filter((record) => record.poolFeePercentage.present).length;

  return {
    id: "fee",
    label: "Fee tier reported",
    figure: `${String(reported)} of ${String(records.length)}`,
    note:
      reported === 0
        ? "The API reported no fee tier for any pool here. That is a gap in the provider's data, not a zero fee."
        : "The rest have no reported tier. Unknown, not zero — the fee column says so row by row.",
  };
}
