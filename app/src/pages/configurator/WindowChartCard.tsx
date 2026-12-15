/**
 * The closes the run would replay, in the design sheet's "Position Value Projection" slot.
 *
 * ## Why this is its own card and not a block inside the summary
 *
 * The summary is two figures; the plot is a different object with its own axes and its own caption.
 * Nested inside the summary card it read as a third figure, and a card inside a card is two levels
 * of surface for two paragraphs of qualification.
 */
import { Icon } from "../../components/Icon.js";
import { WindowPlot } from "./WindowPlot.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesWords } from "./sizing-subject.js";

export function WindowChartCard({
  candles,
  lookback,
  words = COMMITTED_WORDS,
}: {
  readonly candles: readonly Candle[];
  readonly lookback: number;
  /** The vocabulary of the series: a live response's closes are hourly, not daily. */
  readonly words?: SeriesWords;
}) {
  return (
    <section className="ui-card config-chart" aria-labelledby="window-chart-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="window-chart-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="layers" />
          </span>
          {chartHeading(words)}
        </h2>
      </div>

      <WindowPlot candles={candles} lookback={lookback} words={words} />

      <p className="ui-hint ui-hint--muted">{chartHint(words)}</p>
    </section>
  );
}

/**
 * What the picture is of, in the words of the source that produced the closes.
 *
 * The committed heading names "the run", because a committed file is what a run reads. A live
 * reading is never run — the whole screen says so above this card — and a heading promising that
 * a run would replay these candles is a claim about a door that does not exist. The live heading
 * says what the series actually is: the closes the bounds were measured against.
 */
function chartHeading(words: SeriesWords): string {
  return words.source === "live"
    ? "The window the bounds were measured against"
    : "The window this run would replay";
}

/** The same distinction for the paragraph under the chart. */
function chartHint(words: SeriesWords): string {
  if (words.source === "live") {
    return (
      "These are the recorded closes, not a projection. The chart follows the lookback field " +
      "rather than a control of its own, so it shows the window the bounds above describe."
    );
  }

  return (
    "These are the recorded closes, not a projection. The run replays exactly this window, so the " +
    "chart follows the lookback field rather than a control of its own."
  );
}
