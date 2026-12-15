/**
 * The token series, drawn.
 *
 * ## Why this exists
 *
 * The panel requested thirty days of candles, printed the newest close, and drew nothing: a
 * reader who asked for a token's series got one number and a table of trades. The series is the
 * thing they asked for, and a line is what makes a month of it readable at a glance.
 *
 * ## Why this is its own module
 *
 * It is the only part of `TokenSeriesDetail` that has to know what a bucket width is, and that
 * knowledge is three small decisions — which constant, which label, which caption — that would
 * otherwise be read as part of the tape and the source block around them. Split out, the file is
 * the answer to "how is a token series drawn" and nothing else.
 *
 * ## Why it reuses `PriceChart` and passes its own bucket
 *
 * `PriceChart` already splits the line wherever the source skipped a bucket, draws a lone
 * observation as a dot, and formats its value axis from the *span* — all three of which a second
 * chart would have to re-earn. What it did not know was the bucket width: it was written for the
 * hourly pool series, and a daily series read as hourly became thirty unconnected dots. The width
 * comes from `coverage.timeframe`, which is the wire's own statement of what the candles are,
 * rather than from a constant guessed here.
 *
 * The label is this panel's own too, because this axis is in days when the pool chart's is in
 * hours and "bucket start" would leave the reader to work out which.
 */
import { HOUR_SECONDS } from "../research/candle-observations.js";
import { PriceChart } from "../research/PriceChart.js";
import type { TokenSeriesPayload } from "../../state/market-client.js";
import type { Candle } from "../../../../core/types/candle.js";

/** One day, in seconds. Named here because the wire says `day` and this converts it. */
const DAY_SECONDS = 86_400;

/**
 * The bucket width, from the wire's own word for it.
 *
 * Only the two timeframes this build reads are recognised — `day` and `hour`, the set
 * `checkTimeframe` accepts. Anything else returns the hourly default, which is the *narrower*
 * reading: an unrecognised width can then only split the line more often, never join two
 * observations the source did not report as adjacent.
 */
function stepSecondsOf(timeframe: string): number {
  return timeframe === "day" ? DAY_SECONDS : HOUR_SECONDS;
}

/**
 * What the picture shows, in one sentence.
 *
 * It carries the count, the two ends and the bucket, which are the four facts the drawing
 * states, and it repeats the attribution warning in short form because a caption is what a
 * reader who cannot see the chart actually reads. The count is the candles' own length, not
 * `coverage.candles`, so the caption cannot disagree with the array it describes.
 */
function chartSummary(payload: TokenSeriesPayload, candles: readonly Candle[]): string {
  const closes = candles.map((candle) => candle[4]);
  const unit = payload.coverage.timeframe === "day" ? "day" : "hour";

  return (
    `Close price for ${String(candles.length)} observed ${unit}s of this token's series, ` +
    `from $${Math.min(...closes).toPrecision(6)} to $${Math.max(...closes).toPrecision(6)}. ` +
    "This is the token's cross-pool series, not this pool's. " +
    "Each unbroken stretch is drawn as its own line, so a stretch with no observation has no " +
    "line through it."
  );
}

/**
 * The series, or nothing when there is not enough of one to draw.
 *
 * A single observation is not a line and a missing series is not an empty chart: `PriceChart`
 * would draw one dot, which is honest but is not worth the frame on a panel that already printed
 * the newest close above it.
 */
export function TokenSeriesChart({ payload }: { readonly payload: TokenSeriesPayload }) {
  if (!payload.ohlcv.present) return null;

  const candles = payload.ohlcv.value;
  if (candles.length < 2) return null;

  return (
    <PriceChart
      candles={candles}
      summary={chartSummary(payload, candles)}
      stepSeconds={stepSecondsOf(payload.coverage.timeframe)}
      axisLabel={`${payload.coverage.timeframe} bucket start, UTC`}
    />
  );
}
