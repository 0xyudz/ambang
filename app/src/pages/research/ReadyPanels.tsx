/**
 * The page body, in the five bands the design draws.
 *
 * ## Why this replaces a single column of four panels
 *
 * The previous body was `.research-analysis-grid`: one column, four `.research-panel` cards, each a
 * heading followed by a `.research-stats` strip and (for two of them) a six-column table. Measured
 * at 1440 that produced a 2115px OHLCV card, a 3050px trades card and a 312px volume card stacked
 * one under another — the page was a document, not a dashboard, and the one real chart it could
 * draw was buried in the middle of it.
 *
 * The design is five bands, and this file is those five bands:
 *
 *   1. four headline figures, each with a sparkline read from the window;
 *   2. a wide price line beside the three findings it supports;
 *   3. four panels at the design's own weights — two measured, two that say what they would need;
 *   4. the candle table beside the window summary and its doors;
 *   5. the coverage inventory and the trade tape, at the foot, where evidence belongs.
 *
 * ## What moved and what did not
 *
 * Nothing was deleted. Every figure the four panels printed is still printed: the candle count,
 * average close, low/high, volatility with its basis, the gap sentence, the volume totals and the
 * trade counts all appear in the band they belong to. What changed is where they sit and how much
 * room each one gets — the long prose about what the panel does and does not prove moved to the
 * coverage card's own notes, and the tables moved under the picture they support.
 *
 * ## Why the bands are separate components
 *
 * Each band answers one question, and the per-function line budget is a proxy for exactly that.
 * Split, a reader checking "is the price picture honest" opens `TrendsBand`, and one checking "what
 * does the volatility figure mean" opens `AnalysisBand`.
 */
import { useMemo } from "react";

import { AnalysisBand } from "./AnalysisBand.js";
import { EvidenceBand } from "./EvidenceBand.js";
import { KpiRow } from "../../components/Kpi.js";
import { SecondaryBand } from "./SecondaryBand.js";
import { TrendsBand } from "./TrendsBand.js";
import { candleStats } from "./candle-observations.js";
import { histKpis } from "./hist-kpis.js";
import type { HistoricalMarketDataState } from "./useHistoricalMarketData.js";

/** The ready state's shape, named so the prop type does not repeat the union narrowing. */
export type ReadyState = Extract<HistoricalMarketDataState, { status: "ready" }>;

/**
 * The bands, in the design's order.
 *
 * ## Why the absent-candle case renders the KPI row and then stops
 *
 * A response with no candle has no window: no line, no findings, no table. Drawing the five bands
 * around a hole would be five empty cards, so the page prints the four figures — all of which say
 * why they are absent — and the coverage card that states what the read actually returned. That is
 * the same structure at the size the evidence supports.
 */
export function ReadyPanels({ state, pool }: { readonly state: ReadyState; readonly pool: string }) {
  const { ohlcv } = state;
  const stats = useMemo(() => (ohlcv === null ? null : candleStats(ohlcv)), [ohlcv]);
  const candles = ohlcv ?? [];

  return (
    <div className="hist">
      <KpiRow items={histKpis({ candles, stats, rangeName: state.range.name })} />

      {stats === null || ohlcv === null ? (
        <SecondaryBand
          coverage={state}
          trades={state.trades}
          tradeReason={state.tradesReason}
          candles={[]}
        />
      ) : (
        <>
          <TrendsBand candles={ohlcv} stats={stats} />
          <AnalysisBand candles={ohlcv} stats={stats} />
          <EvidenceBand
            candles={ohlcv}
            stats={stats}
            pool={pool}
            rangeName={state.range.name}
          />
          <SecondaryBand
            coverage={state}
            trades={state.trades}
            tradeReason={state.tradesReason}
            candles={ohlcv}
          />
        </>
      )}
    </div>
  );
}
