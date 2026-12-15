/**
 * The live page's closing section: there are no recorded days to list, and why.
 *
 * ## Why the card is kept rather than dropped
 *
 * A live pool has no snapshot file, so there is no day list to print. Dropping the section
 * would make the live page end at the coverage panels, and a reader comparing it against a
 * committed pool's page would find the last section simply missing — which reads as "the
 * page has not finished" rather than "this pool has no committed history". The card keeps
 * the committed page's heading, tag and classes, and states the reason.
 *
 * ## Why this is not `PoolDays`
 *
 * `PoolDays` takes a `usePoolHistory` read of the catalogue index and prints "a pool the
 * catalogue lists without one". A live pool is not in the catalogue at all, so that sentence
 * would be false about it. This card says what is actually true: the page is reading
 * CoinGecko, and a day list is a committed file this repository recorded.
 *
 * ## Why it also names what the reader *does* have
 *
 * The live response carries hourly candles, and the fact cards above print their count and
 * their edges. Saying so here answers "then what am I looking at" without repeating a figure.
 */
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

export function LiveDays({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <section className="ui-card pool-detail__days" aria-labelledby="recorded-days-heading">
      <header className="ui-section-head">
        <h2 className="ui-section-head__title" id="recorded-days-heading">
          Recorded days
        </h2>
        <span className="ui-tag">None</span>
      </header>
      <p className="ui-empty">
        No committed day for this pool. A day is a snapshot file this repository recorded, and
        this page is reading CoinGecko live instead — so there is no history here to re-run and
        no receipt that could name one. {candleNote(record)}
      </p>
    </section>
  );
}

/** What the live response holds instead, in one sentence. */
function candleNote(record: MarketPoolRecord): string {
  if (!record.ohlcv.present) {
    return "The live response carried no hourly candle either, so there is no series to plot.";
  }

  const count = record.ohlcv.value.length;
  if (count === 0) {
    return "The live response carried an empty candle list, so there is no series to plot.";
  }

  const noun = count === 1 ? "hourly candle" : "hourly candles";
  return `The live response carried ${String(count)} ${noun}, which the chart above draws.`;
}
