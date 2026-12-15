/**
 * The pool's wide chart card: what the snapshot actually records over time.
 *
 * ## Why the card keeps the design's slot when the design's second series is missing
 *
 * The design draws liquidity and volume together on one plot. Liquidity is a single reserve
 * figure in the snapshot — one number, captured once — so there is no liquidity series to draw,
 * and a line through one repeated value would be a fabricated history. The card therefore keeps
 * the design's size, its heading and its window control, draws the series that does exist, and
 * states in the panel beneath the plot exactly which series the design asks for and why the
 * other one is not there. Dropping the card would read as "this pool has no volume", which is
 * the opposite of the truth.
 *
 * ## Why the window control is a real control
 *
 * Every candle is already in the file, so choosing a window is a slice, not a request. It is
 * `useState` rather than a query parameter because it changes nothing outside this card: no run,
 * no receipt, no link depends on how many days are drawn.
 *
 * ## Why a short file is not an error
 *
 * A 12-day snapshot asked for 180 days draws 12 and the caption says so. The alternative — a
 * chart padded to the requested width with empty space, or a refusal — would either imply the
 * pool is younger than it is or hide a file that is perfectly readable.
 */
import { useState } from "react";

import { AreaChart } from "../../components/charts/AreaChart.js";
import { Icon } from "../../components/Icon.js";
import { DEFAULT_WINDOW, WINDOWS, outlierOf, volumeChart, windowOf } from "./pool-chart.js";
import type { Window } from "./pool-chart.js";
import type { Candle } from "../../../../core/types/candle.js";

export function PoolChartCard({ candles }: { readonly candles: readonly Candle[] }) {
  const [window, setWindow] = useState<Window>(DEFAULT_WINDOW);
  const chart = volumeChart(candles, window);
  const outlier = outlierOf(windowOf(candles, window));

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

      {outlier === null ? null : (
        <p className="pool-chart__outlier">{outlier.sentence}</p>
      )}

      <p className="ui-hint ui-hint--muted">
        {`Volume is one figure per recorded day, from the snapshot's own candles. ` +
          "The design's liquidity line is not drawn: the file records the pool's reserve once, " +
          "not once per day, so a liquidity series would have to be invented."}
      </p>
    </section>
  );
}

/**
 * The window control.
 *
 * A radio group rather than a row of buttons: the three chips are one choice, only one can be
 * active, and a screen reader should announce "3 of 3" rather than three unrelated buttons.
 */
function WindowChips({
  value,
  onChange,
}: {
  readonly value: Window;
  readonly onChange: (next: Window) => void;
}) {
  return (
    <div className="pool-chart__windows" role="radiogroup" aria-label="How many recorded days to draw">
      {WINDOWS.map((days) => (
        <button
          key={days}
          type="button"
          role="radio"
          aria-checked={days === value}
          className={
            days === value
              ? "pool-chart__window pool-chart__window--on"
              : "pool-chart__window"
          }
          onClick={() => onChange(days)}
        >
          {`${String(days)}D`}
        </button>
      ))}
    </div>
  );
}

/**
 * The card's body when there is nothing to plot.
 *
 * Two distinct sentences, because they are two different facts: a file with no candle at all,
 * and a file with one. Both keep the card, because an absent card would read as "no volume",
 * which is a measurement this page never took.
 */
function NoSeries({ candles }: { readonly candles: readonly Candle[] }) {
  const message =
    candles.length === 0
      ? "This snapshot records no daily candle, so there is no volume series to draw. That is " +
        "an absence in the file, not a pool that traded nothing."
      : "This snapshot records a single daily candle, and a line needs at least two points to " +
        "have a direction. The figure is in the card above; there is no series to draw.";

  return <p className="ui-hint ui-hint--muted">{message}</p>;
}

/** How many candles the chosen window actually draws, for the caller that needs to say so. */
export function drawnCount(candles: readonly Candle[], window: Window): number {
  return windowOf(candles, window).length;
}
