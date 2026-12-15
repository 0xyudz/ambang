/**
 * The observed close price, drawn as a line with the gaps left open.
 *
 * ## Why the close and not the high–low band
 *
 * The OHLCV table already carries open, high, low and close per hour, and it is where a reader who
 * wants the intra-hour range goes. A band on this chart would need a second legend and a second
 * colour to say "these two edges are the same hour", and at 48 points on a 760-unit canvas the band
 * is thinner than its own stroke. One line, one unit, one axis.
 *
 * ## Why there is no hover readout
 *
 * Every other chart in this product is interactive because the reader is choosing a value (a
 * period, a width) from it. This one is not a control: the numbers are in the table below, complete
 * and in order. A pointer readout would duplicate that table, add a DOM event path to a static
 * figure, and still not be reachable by a keyboard.
 *
 * ## Why the drawing lives in `price-chart-drawing.tsx`
 *
 * The figure is one decision — the scroll region, the caption, the accessible name — and the
 * geometry inside the `<svg>` is another. The split is recorded there: it keeps this file to the
 * question "what is a price chart" and that one to "how is a price series drawn".
 */
import { HOUR_SECONDS } from "./candle-observations.js";
import { ChartPlot } from "../../components/charts/ChartPlot.js";
import { PriceSvg } from "./price-chart-drawing.js";
import type { Candle } from "../../../../core/types/candle.js";

export type PriceChartProps = {
  readonly candles: readonly Candle[];
  /** One sentence stating what the picture shows, for a reader who cannot see it. */
  readonly summary: string;
  /**
   * The bucket width of the series, in seconds.
   *
   * The chart splits the line wherever two candles are more than one bucket apart, so it has to
   * know the bucket: a daily series read as hourly became 30 dots, and the picture then said
   * "nothing here is continuous" about a series that was. Defaults to the hourly series this
   * component was written for.
   */
  readonly stepSeconds?: number;
  /** What the x axis calls its unit: `bucket start, UTC` for an hourly series. */
  readonly axisLabel?: string;
  /**
   * Draw traded volume behind the close line, one bar per candle.
   *
   * The design's "Market Trends" card draws exactly this, and the volume is a column of the same
   * candle tuples the line is drawn from — so it is a second reading of one array rather than a
   * second series. The bars carry **their own** vertical scale, because price and dollars are not
   * comparable: the caller's `summary` must say so, and `PriceChart` does not offer an axis for
   * them. Omitted, the chart is the plain close line it was before.
   */
  readonly volume?: readonly number[];
};

export function PriceChart({
  candles,
  summary,
  stepSeconds = HOUR_SECONDS,
  axisLabel = "bucket start, UTC",
  volume,
}: PriceChartProps) {
  return (
    <figure className="chart" data-chart="price">
      <ChartPlot label={summary}>
        <PriceSvg
          candles={candles}
          summary={summary}
          stepSeconds={stepSeconds}
          axisLabel={axisLabel}
          volume={volume}
        />
      </ChartPlot>

      <figcaption className="chart__caption">{summary}</figcaption>
    </figure>
  );
}
