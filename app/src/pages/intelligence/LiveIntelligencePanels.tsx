/**
 * Intelligence panels for live market data.
 *
 * ## Why this component mirrors RecordedPanels
 *
 * The two panels that work with live data — Trading Hours and Data Coverage —
 * are built the same way as for committed snapshots: data goes to a builder,
 * the builder returns a panel, and the panel renders through the same view.
 * This component reuses the builders and views, so a live pool shows the same
 * appearance and reasoning as a committed one.
 *
 * ## What data is available for live pools
 *
 * Live `MarketPoolRecord` carries `ohlcv` candles and trade counts, so Trading
 * Hours can be measured. Exit and Basis scans do not exist for live data, so
 * the coverage panel inventories only what could exist: the live reading itself,
 * hourly candles, and no other recordings.
 *
 * ## Why capability is not shown here
 *
 * The page shows capability above the panels, the same as for committed pools.
 * This component renders only the panels, not the state that describes them.
 */
import { CoveragePanelView } from "./CoveragePanelView.js";
import { TradingHoursPanelView } from "../hours/TradingHoursPanel.js";
import { tradingHoursPanel } from "../hours/trading-hours-lines.js";
import { coveragePanel } from "./coverage-lines.js";
import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export type LiveIntelligencePanelsInput = {
  readonly record: MarketPoolRecord;
  readonly detail: PanelDetail;
  readonly mode: ViewMode;
};

/**
 * Shows Trading Hours and Data Coverage for a live pool.
 *
 * Both panels share the same structure as committed panels: a view that renders
 * a panel built from data. The two are independent — a group could mount either
 * or both. This component mounts both.
 */
export function LiveIntelligencePanels({ input }: { readonly input: LiveIntelligencePanelsInput }) {
  // Extract candles for Trading Hours. If not present, the panel will render
  // "not recorded" with an explanation, same as the committed path.
  const candles = input.record.ohlcv.present ? input.record.ohlcv.value : [];
  const hoursPanel = tradingHoursPanel(tradingHoursProfile(candles));

  // Coverage panel for live data: hourly is present if candles exist, exit and
  // basis are never recorded for live. The date is the retrieval date.
  const provenance = input.record.provenance[0];
  const retrievedAt = provenance ? provenance.retrievedAt : new Date().toISOString();
  const coverageData = coveragePanel({
    recordings: {
      hourly: input.record.ohlcv.present,
      exit: false,
      basis: false,
    },
    // Candle count in place of "days" for the message.
    historyDays: candles.length,
    date: (retrievedAt.split("T")[0] ?? "unknown"),
  });

  return (
    <>
      <div className="panel-block panel-block--hours">
        <TradingHoursPanelView panel={hoursPanel} />
        <div className="panel-guide-note">
          <p>
            Live market data shows only current readings. Historical analysis of volatility,
            entry patterns, and trading hours requires a committed snapshot.
          </p>
        </div>
      </div>

      <div className="panel-block panel-block--coverage">
        <CoveragePanelView panel={coverageData} detail={input.detail} />
        <div className="panel-guide-note">
          <p>
            This coverage shows what is available from live market data. Exit and basis scans
            require committed snapshots and are not performed on live readings.
          </p>
        </div>
      </div>
    </>
  );
}
