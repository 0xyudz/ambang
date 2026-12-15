/**
 * Intelligence panels for live market data.
 *
 * ## Why this component mirrors RecordedPanels
 *
 * The two panels that work with live data — Trading Hours and Data Coverage — are built the
 * same way as for committed snapshots: data goes to a builder, the builder returns a panel, and
 * the panel renders through the same view. This component reuses the builders and views, so a
 * live pool shows the same appearance and reasoning as a committed one.
 *
 * ## What data is available for live pools
 *
 * Live `MarketPoolRecord` carries `ohlcv` candles and trade counts, so Trading Hours can be
 * measured. Exit and Basis scans do not exist for live data, so the coverage panel inventories
 * only what a live reading can contain.
 *
 * ## Why the coverage panel is built by `liveCoveragePanel` and not by `coveragePanel`
 *
 * `coveragePanel` always prints a committed-snapshot row and counts `historyDays` as days. Fed
 * a live record it rendered a "Committed snapshot" of "20 days of daily candles" over a 20-row
 * hourly array — two falsehoods in one row (C-8, C-10). The live builder counts rows as rows,
 * labels the origin from `core/market/origin.ts`, and says a scan is *not available from live
 * data* rather than that nobody recorded one.
 *
 * ## Why capability is not shown here
 *
 * The page shows capability above the panels. This component renders only the panels, not the
 * state that describes them.
 *
 * ## Why the guide is rendered here and was missing before
 *
 * `RecordedPanels` gives each of its four panels a `PanelGuideList` — the five answers (what is
 * measured, what the observation means, what it does not prove, what data supports it, what
 * limitations apply) that stop a figure being over-read. The live page rendered the same two
 * panels without it, so the *shallower* data source was the one with fewer caveats: a reader
 * arriving on a live pool saw Trading Hours with no statement of what an hourly shape over a
 * hours-long window can and cannot support.
 *
 * The guide is data (`PANEL_GUIDE`), not a second set of sentences, so rendering it here is the
 * same set of answers the committed path shows. `mode` is passed through because Basic withholds
 * only the provenance part — the claim and both caveats never wait for a toggle.
 */
import { CoveragePanelView } from "./CoveragePanelView.js";
import { PanelGuideList } from "./PanelGuideList.js";
import { TradingHoursPanelView } from "../hours/TradingHoursPanel.js";
import { tradingHoursPanel } from "../hours/trading-hours-lines.js";
import { liveCandles, liveOriginLines } from "./live-intelligence-lines.js";
import { liveCoveragePanel } from "./live-coverage.js";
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
 * Both panels share the same structure as committed panels: a view that renders a panel built
 * from data. The two are independent — a group could mount either or both.
 */
export function LiveIntelligencePanels({ input }: { readonly input: LiveIntelligencePanelsInput }) {
  const candles = input.record.ohlcv.present ? input.record.ohlcv.value : null;
  const hoursPanel = tradingHoursPanel(tradingHoursProfile(candles));
  const origin = liveOriginLines(input.record);
  const coverage = liveCoveragePanel({
    origin: input.record.origin,
    candles: liveCandles(input.record),
    retrievedAt: origin.retrievedAt,
  });

  return (
    <>
      <div className="panel-block">
        <TradingHoursPanelView panel={hoursPanel} />
        <p className="intelligence-panel-note">
          Trading hours are measured from the hourly candles in this one response. A live window
          is hours long, so a shape over it describes recent activity and not a daily pattern.
        </p>
        <PanelGuideList id="hours" mode={input.mode} />
      </div>

      <div className="panel-block">
        <CoveragePanelView panel={coverage} detail={input.detail} />
        <p className="intelligence-panel-note">
          A live reading is one response, not a set of committed files. Exit and basis scans read
          a committed snapshot, so they cannot be taken for this pool at all.
        </p>
        <PanelGuideList id="coverage" mode={input.mode} />
      </div>
    </>
  );
}
