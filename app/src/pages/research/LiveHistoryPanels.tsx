/**
 * The panels a live historical read renders once it has data.
 *
 * ## Why these are separate from `ReadyPanels`
 *
 * `ReadyPanels` renders a `MarketPoolRecord` read from the detail endpoint: a
 * fixed ~48h window, a completeness verdict about that read, and trades for a few
 * hours. This renders a `HistoryPayload` read from the history endpoint: a
 * caller-chosen window, a coverage object, and a trade tape clamped to the API's
 * 30-day limit.
 *
 * The two shapes share three panels — candles, volume, trades — and those panels
 * take plain arrays, so they are reused unchanged. What differs is the coverage
 * panel, which is why only that one is new here. Reusing the panels is deliberate:
 * two OHLCV renderers would be two places for the gap rule to drift.
 *
 * ## Why the trades panel gets a different reason
 *
 * On the detail path a missing trade list means the endpoint returned nothing for
 * the last few hours. Here it can also mean the plan does not include
 * `trades/range`, and the payload says which by carrying `tradesReason`. That
 * sentence is passed straight through: "the plan does not include this" and "the
 * pool did not trade" are different findings and only one is about the pool.
 */
import { HistoricalOhlcvPanel } from "./HistoricalOhlcvPanel.js";
import { HistoricalTradesPanel } from "./HistoricalTradesPanel.js";
import { HistoricalVolumePanel } from "./HistoricalVolumePanel.js";
import { LiveCoveragePanel } from "./LiveCoveragePanel.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { MarketTrade } from "../../../../core/types/market-data.js";
import type { HistoryPayload } from "../../state/market-client.js";

export function LiveHistoryPanels({
  payload,
  requestedDays,
}: {
  readonly payload: HistoryPayload;
  readonly requestedDays: number;
}) {
  const candles: readonly Candle[] | null = payload.ohlcv.present ? payload.ohlcv.value : null;
  const candleReason = payload.ohlcv.present ? null : payload.ohlcv.reason;
  const trades: readonly MarketTrade[] | null = payload.trades.present
    ? (payload.trades.value as readonly MarketTrade[])
    : null;
  const tradeReason = payload.trades.present ? null : tradeReasonOf(payload);

  return (
    <div className="research-analysis-grid">
      <LiveCoveragePanel coverage={payload.coverage} requestedDays={requestedDays} />
      <HistoricalOhlcvPanel ohlcv={candles} reason={candleReason} />
      <HistoricalVolumePanel ohlcv={candles} reason={candleReason} />
      <HistoricalTradesPanel trades={trades} reason={tradeReason} />
    </div>
  );
}

/**
 * Why the trade list is absent: the read failure, else the payload's own reason.
 *
 * `tradesReason` is the upstream failure text when the read failed. When the read
 * succeeded and returned nothing, `trades.reason` is the sentence explaining that
 * this is about the pool's activity — so both branches produce a sentence and
 * neither invents one.
 */
function tradeReasonOf(payload: HistoryPayload): string {
  const { trades } = payload;
  // The present branch is unreachable from the caller, which only asks when absent;
  // returning a sentence rather than asserting keeps this total.
  if (trades.present) return "No reason was recorded.";

  return payload.tradesReason ?? trades.reason;
}
