/**
 * What a live market record can observe.
 *
 * ## Why a live record supplies the market figures and a snapshot does not
 *
 * The committed snapshot is a recording of candles and pool metadata. The bridge returns
 * a price, a liquidity figure, a 24h volume, trade counts and a recent OHLCV window. Only
 * the second can answer "what is this pool doing now", so the market metrics are read from
 * it alone and the committed side reports them absent — with the reason that the file does
 * not carry them, which is a different finding from an API that omitted them.
 *
 * ## Why trade counts are shown as counts and never as a rate
 *
 * The bridge reports 24h buys and sells as integers. Turning them into a per-hour rate
 * would be arithmetic on a window this module did not choose, so the window is carried
 * with the value and the figure is printed as it arrived.
 *
 * ## Why price, liquidity and fee declare "no window"
 *
 * They are figures, not measurements over a period: a current price, a current liquidity
 * snapshot, and a fee rate. None of them has a window that could agree or disagree with
 * another pool's, so each declares the window dimension not applicable rather than passing
 * a null the comparison would have to interpret. That declaration excludes one dimension
 * and nothing else — unit and coverage are still checked, so it cannot make a row
 * comparable on its own.
 */
import {
  absentMetric,
  formatUsd,
  overWindow,
  presentMetric,
  WINDOW_NOT_APPLICABLE,
} from "./cross-venue-metric-shape.js";
import type { MetricSet, ObservedMetric, WindowObservation } from "./cross-venue-metric-shape.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** Read one `Observed<string>` field into an `ObservedMetric`. */
function fromObserved(
  field: { readonly present: true; readonly value: string } | { readonly present: false; readonly reason: string },
  format: (value: string) => string,
  unit: string,
  window: WindowObservation,
): ObservedMetric {
  return field.present ? presentMetric(format(field.value), unit, window) : absentMetric(field.reason);
}

/** Trade counts, as the record reports them. Never invented from the other side. */
function readTradeActivity(record: MarketPoolRecord): ObservedMetric {
  if (!record.tradeActivity.present) return absentMetric(record.tradeActivity.reason);

  const { buys, sells } = record.tradeActivity.value;
  if (!buys.present && !sells.present) {
    return absentMetric("The source reported trade activity but neither buy nor sell counts.");
  }

  const buyText = buys.present ? String(buys.value) : "—";
  const sellText = sells.present ? String(sells.value) : "—";

  return presentMetric(`${buyText} buys / ${sellText} sells`, "count", overWindow("24h"));
}

/**
 * The candle count the bridge returned, as an observation about history.
 *
 * The window is described rather than named, because the bridge's window is its own
 * implementation detail and has changed before. Saying "the bridge's recent window" is
 * true whenever the bridge is asked; naming a duration here would be a claim this module
 * cannot check.
 */
function readHistorical(record: MarketPoolRecord): ObservedMetric {
  if (!record.ohlcv.present) return absentMetric(record.ohlcv.reason);
  return presentMetric(
    `${record.ohlcv.value.length} hourly candles`,
    "candles",
    overWindow("the bridge's recent window"),
  );
}

/** What a live market record can observe. */
export function marketMetrics(record: MarketPoolRecord): MetricSet {
  return {
    price: fromObserved(record.priceUsd, formatUsd, "USD", WINDOW_NOT_APPLICABLE),
    liquidity: fromObserved(record.liquidityUsd, formatUsd, "USD", WINDOW_NOT_APPLICABLE),
    volume24h: fromObserved(record.volumeUsd24h, formatUsd, "USD", overWindow("24h")),
    tradeActivity: readTradeActivity(record),
    fee: fromObserved(record.poolFeePercentage, (value) => `${value}%`, "percent", WINDOW_NOT_APPLICABLE),
    historical: readHistorical(record),
  };
}
