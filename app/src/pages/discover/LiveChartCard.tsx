/**
 * The live pool's wide chart card: the hourly volume series the response carried.
 *
 * ## Why the card is the committed card's shape and not a different one
 *
 * A reader who opens a live pool and then a committed one should not be able to tell the two
 * pages apart by their furniture. The committed card keeps the design's slot when its second
 * series is missing; this one does the same, with the same heading, the same window control and
 * the same closing sentence about liquidity — only the unit is hours, because that is what the
 * response holds.
 *
 * ## Why the wording is its own module
 *
 * `pool-chart.ts` and `PoolChartCard.tsx` hardcode "day" and "snapshot" throughout. Sharing them
 * behind a `unit` prop would put two different vocabularies in one component and make every
 * caller carry the branch; `live-chart.ts` holds the hour-worded arithmetic instead, and this
 * file holds the markup. The two cards therefore render the same elements with the same classes.
 *
 * ## Why the chips are real controls
 *
 * Every candle is already in hand, so a window is a slice, not a request. `useState` rather than
 * a query parameter, because the choice changes nothing outside this card.
 */
import { useState } from "react";

import { AreaChart } from "../../components/charts/AreaChart.js";
import { Icon } from "../../components/Icon.js";
import {
  DEFAULT_LIVE_WINDOW,
  LIVE_WINDOWS,
  hoursOf,
  liveOutlierOf,
  liveVolumeChart,
  windowLabel,
} from "./live-chart.js";
import type { LiveWindow } from "./live-chart.js";
import type { Candle } from "../../../../core/types/candle.js";

export function LiveChartCard({ candles }: { readonly candles: readonly Candle[] }) {
  const [window, setWindow] = useState<LiveWindow>(DEFAULT_LIVE_WINDOW);
  const chart = liveVolumeChart(candles, window);
  const outlier = liveOutlierOf(hoursOf(candles, window));

  return (
    <section className="ui-card pool-chart" aria-labelledby="pool-chart-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="pool-chart-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="chart" />
          </span>
          Traded volume
        </h2>
        <WindowChips value={window} onChange={setWindow} />
      </div>

      {chart === null ? <NoSeries candles={candles} /> : <AreaChart {...chart} />}

      {outlier === null ? null : <p className="pool-chart__outlier">{outlier.sentence}</p>}

      <p className="ui-hint ui-hint--muted">
        {`Volume is one figure per recorded hour, from the live response's own candles. ` +
          "No liquidity line is drawn: the response records the pool's reserve once, not once per " +
          "hour, so a liquidity series would have to be invented."}
      </p>
    </section>
  );
}

/** The window control: a radio group, so a screen reader announces one choice of three. */
function WindowChips({
  value,
  onChange,
}: {
  readonly value: LiveWindow;
  readonly onChange: (next: LiveWindow) => void;
}) {
  return (
    <div
      className="pool-chart__windows"
      role="radiogroup"
      aria-label="How many recorded hours to draw"
    >
      {LIVE_WINDOWS.map((hours) => (
        <button
          key={hours}
          type="button"
          role="radio"
          aria-checked={hours === value}
          className={
            hours === value ? "pool-chart__window pool-chart__window--on" : "pool-chart__window"
          }
          onClick={() => onChange(hours)}
        >
          {windowLabel(hours)}
        </button>
      ))}
    </div>
  );
}

/**
 * The card's body when there is nothing to plot.
 *
 * Two sentences, because they are two facts: no candle at all, and one candle. Both keep the
 * card, because an absent card would read as "no volume" — a measurement this page never took.
 */
function NoSeries({ candles }: { readonly candles: readonly Candle[] }) {
  const message =
    candles.length === 0
      ? "The live response records no hourly candle, so there is no volume series to draw. " +
        "That is an absence in the response, not a pool that traded nothing."
      : "The live response records a single hourly candle, and a line needs at least two points " +
        "to have a direction. The figure is in the card above; there is no series to draw.";

  return <p className="ui-hint ui-hint--muted">{message}</p>;
}
