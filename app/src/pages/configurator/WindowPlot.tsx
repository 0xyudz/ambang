/**
 * The closes the run would replay, drawn as a line.
 *
 * ## Why this is a separate module from the card
 *
 * The card owns the heading, the plot's slot and the qualification under it; this owns the one
 * decision about the drawing itself — which rows, which caption, which bucket width. Splitting them
 * keeps the card to the question "what does this panel say" and this to "what does it draw".
 *
 * ## Why this is a line and not a filled area
 *
 * `AreaChart` anchors its value axis at zero, because a *filled* area is a picture of a quantity
 * measured from a baseline. For a price that rule is the wrong one twice over: a $0.98–$1.01 pool
 * anchored at zero is a flat rule at the top of the frame — measured on this snapshot, 90 daily
 * closes spanning three cents drew as a single horizontal line with no shape at all. A price is a
 * level, and its chart's axis is the range it moved through. `PriceChart` is the product's own
 * answer to that, and it also leaves gaps open, so a stretch the file never reported is not
 * bridged by a straight line.
 */
import { PriceChart } from "../research/PriceChart.js";
import { priceWindow } from "../context/price-window.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesWords } from "./sizing-subject.js";

/**
 * The one sentence that says what the picture is not, appended to the measured caption.
 *
 * The committed clause names "the run", which is what reads a committed file. A live reading is
 * never run, so the live clause names the window the bounds were measured against instead.
 */
function closing(words: SeriesWords): string {
  return words.source === "live"
    ? "This is the series the bounds above were measured against, not a projection."
    : "This is the series the run would replay, not a projection.";
}

export function WindowPlot({
  candles,
  lookback,
  words = COMMITTED_WORDS,
}: {
  readonly candles: readonly Candle[];
  /** The lookback the form currently holds. The chart follows it rather than a control of its own. */
  readonly lookback: number;
  /** The vocabulary of the series, so the caption and the refusal name the right unit. */
  readonly words?: SeriesWords;
}) {
  const window = priceWindow(candles, lookback, closing(words), words);

  if (window === null) {
    return (
      <p className="ui-hint ui-hint--muted">
        {`A ${String(lookback)}-${words.unit} window cannot be drawn from this ${words.series}: ` +
          `it holds ${String(candles.length)} ${words.adjective} ` +
          `${candles.length === 1 ? "candle" : "candles"}. Choose a shorter lookback to see the ` +
          "series."}
      </p>
    );
  }

  return (
    <PriceChart
      candles={window.rows}
      summary={window.summary}
      stepSeconds={window.stepSeconds}
      axisLabel={window.axisLabel}
    />
  );
}
