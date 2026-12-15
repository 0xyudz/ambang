/**
 * The sheet's "Pool Overview" card: four readings, then the recorded closes behind them.
 *
 * ## Why the four readings sit inside this card
 *
 * The design puts Liquidity / 24h Volume / Fee Tier / TVL Rank in one row across the top of the
 * overview card, above the chart they describe. Four bordered `Kpi` cards inside a bordered card
 * is a frame in a frame, so the readings are a `ReadingRow` — the same `Kpi` data contract, the
 * strip surface. And they are the *same* four readings the pool's own page prints, from
 * `snapshotKpis`, so the two screens cannot disagree about the same pool.
 *
 * ## Why the design's four are not the four printed
 *
 * The sheet names Liquidity, 24h Volume, Fee Tier and TVL Rank. Two of those are not measurements
 * this build has: there is no cross-pool ranking anywhere in the engine ("TVL Rank" needs a
 * population this page does not load), and "24h Volume" would be a claim about the live market
 * when the file holds one volume figure per recorded day. The four printed are the ones the file
 * supports — reserve, the newest candle's traded volume, the fee tier with its source, and the
 * mechanism the snapshot recorded — each with the sentence that stops it being over-read.
 *
 * ## Why the window control is the design's own progression
 *
 * The sheet's chips are 1D / 7D / 30D / 90D over an hourly series. This chart draws the *daily*
 * closes, where "1D" is one candle and a line has no direction — the same reason the pool page's
 * volume card offers 30 / 90 / 180. The chips slice a file that is already in memory; nothing is
 * fetched.
 */
import { useState } from "react";

import { Icon } from "../../components/Icon.js";
import { PriceChart } from "../research/PriceChart.js";
import { ReadingRow } from "../../components/ReadingRow.js";
import { priceWindow } from "../context/price-window.js";
import { snapshotKpis } from "../discover/pool-kpis.js";
import { DEFAULT_WINDOW, WINDOWS } from "../discover/pool-chart.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
/** What the picture is, said once, in the caller's own words. */
const CLOSING = "This is the pool's recorded history, not a projection.";

export function PlannerOverview({ snapshot }: { readonly snapshot: Snapshot }) {
  const candles = snapshot.series.day;
  const [window, setWindow] = useState<number>(DEFAULT_WINDOW);
  const days = Math.min(window, candles.length);
  const plot = priceWindow(candles, days, CLOSING);

  return (
    <section className="ui-card planner-overview" aria-labelledby="planner-overview-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="planner-overview-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Pool overview
        </h2>
        <WindowChips value={window} onChange={setWindow} />
      </div>

      <ReadingRow items={snapshotKpis(snapshot)} />

      {plot === null ? (
        <p className="ui-hint ui-hint--muted">
          {`This snapshot holds ${String(candles.length)} daily candles, which is too few to draw a ` +
            "price line. The readings above are still the file's own figures."}
        </p>
      ) : (
        <div className="planner-overview__plot">
          <PriceChart
            candles={plot.rows}
            summary={plot.summary}
            stepSeconds={plot.stepSeconds}
            axisLabel={plot.axisLabel}
          />
        </div>
      )}
    </section>
  );
}

/**
 * The window control.
 *
 * A radio group rather than a row of buttons: the chips are one choice, only one can be active,
 * and a screen reader should announce "2 of 3" rather than three unrelated buttons.
 */
function WindowChips({
  value,
  onChange,
}: {
  readonly value: number;
  readonly onChange: (next: number) => void;
}) {
  return (
    <div
      className="planner-overview__windows"
      role="radiogroup"
      aria-label="How many recorded days to draw"
    >
      {WINDOWS.map((days) => (
        <button
          key={days}
          type="button"
          role="radio"
          aria-checked={days === value}
          className={
            days === value
              ? "planner-overview__window planner-overview__window--on"
              : "planner-overview__window"
          }
          onClick={() => onChange(days)}
        >
          {`${String(days)}D`}
        </button>
      ))}
    </div>
  );
}
