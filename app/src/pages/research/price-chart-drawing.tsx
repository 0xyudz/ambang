/**
 * The pieces a price line is drawn from: the two scales, the runs, and the `<svg>` that holds them.
 *
 * ## Why the series is drawn in runs and not as one path
 *
 * This is the whole reason `PriceChart` exists rather than an inline `<polyline>`. The bridge does
 * not promise a candle for every hour, and a single path through the points would stroke a straight
 * line across a stretch the source never reported. A reader reading a level off that line would be
 * reading a price the market did not print — and the table beneath, which shows the same stretch as
 * an explicit "No observation" row, would contradict the picture. Splitting on the same boundaries
 * `findGaps` uses means the drawing and the gap rows are the same claim.
 *
 * A run of one point is drawn as a dot. A one-pixel-wide line segment would be invisible, and an
 * isolated observation is still an observation.
 *
 * ## Why this is a module of its own
 *
 * The figure around it — the plot region, the caption, the accessible name — is one decision, and
 * the geometry inside the `<svg>` is another. Kept together, the file was over the size cap and the
 * reader had to hold both in mind at once; split, this file is "how a price series is drawn" and
 * `PriceChart` is "what a price chart is". The axis labelling lives in `price-chart-axis.tsx` for
 * the same reason.
 */
import { Axis } from "../../components/charts/Axis.js";
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  PLOT,
  linePath,
  xScaleOf,
  yScaleOf,
} from "../../components/charts/chart-geometry.js";
import { TimeAxis, priceFormatter } from "./price-chart-axis.js";
import { candleRuns } from "./candle-observations.js";
import type { Candle } from "../../../../core/types/candle.js";

/** The two scales, as the axis components take them. */
type XScale = ReturnType<typeof xScaleOf>;
type YScale = ReturnType<typeof yScaleOf>;

/**
 * The vertical extent, with a flat series given a band of its own.
 *
 * A series whose closes are all identical has a zero-height domain, and `scaleOf` maps every value
 * to the middle of the plot — a correct drawing of "one value", but one that puts the line exactly
 * on the middle gridline where it is indistinguishable from a reference rule. The domain is widened
 * by a fraction of the price instead, so the line is a line in the middle of a labelled band and the
 * axis says what band that is.
 */
function closeDomain(candles: readonly Candle[]): { readonly min: number; readonly max: number } {
  const closes = candles.map((candle) => candle[4]);
  const min = Math.min(...closes);
  const max = Math.max(...closes);

  if (min !== max) return { min, max };

  const pad = Math.abs(min) * 0.01 || 1;
  return { min: min - pad, max: max + pad };
}

/**
 * The `<svg>` itself: two scales, two axes, one path per unbroken run, and the frame.
 *
 * The scales are built here rather than in the figure because they are derived from the candles
 * and read by nothing outside this element — the caption above already has its sentence passed in.
 */
export function PriceSvg({
  candles,
  summary,
  stepSeconds,
  axisLabel,
  volume,
}: {
  readonly candles: readonly Candle[];
  readonly summary: string;
  readonly stepSeconds: number;
  readonly axisLabel: string;
  readonly volume?: readonly number[];
}) {
  const { min, max } = closeDomain(candles);
  const xScale = xScaleOf({ min: candles[0]![0], max: candles[candles.length - 1]![0] });
  const yScale = yScaleOf({ min, max });

  return (
    <svg
      className="chart__svg"
      viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={summary}
    >
      <ValueAxis yScale={yScale} min={min} max={max} />
      <TimeAxis candles={candles} xScale={xScale} stepSeconds={stepSeconds} label={axisLabel} />
      {volume === undefined ? null : <VolumeBars candles={candles} volume={volume} xScale={xScale} />}
      {candleRuns(candles, stepSeconds).map((run) => (
        <Run key={run[0]![0]} run={run} xScale={xScale} yScale={yScale} />
      ))}
      <rect
        className="chart__frame"
        x={PLOT.left}
        y={PLOT.top}
        width={PLOT.right - PLOT.left}
        height={PLOT.bottom - PLOT.top}
      />
    </svg>
  );
}

/**
 * Traded volume behind the line, one bar per candle, on its own scale.
 *
 * ## Why the bars are scaled to their own maximum and not to the price axis
 *
 * A dollar of volume and a dollar of price are different quantities, and putting them on one axis
 * would make the bar height a claim about price. The bars are therefore drawn in the bottom third
 * of the plot, scaled to the busiest candle of this window: a reader reads them as *relative*
 * volume, which is the question the picture answers ("when did it trade, compared with its own
 * busiest hour"). The absolute figures are in the KPI cards and the table.
 *
 * ## Why a zero-volume candle draws nothing
 *
 * A candle whose volume is zero is a recorded hour in which nothing traded, and a bar of height
 * zero is that fact drawn honestly. It is not the same as a missing candle, which has no tuple at
 * all and therefore no bar — and the line's gaps already state that case.
 */
function VolumeBars({
  candles,
  volume,
  xScale,
}: {
  readonly candles: readonly Candle[];
  readonly volume: readonly number[];
  readonly xScale: XScale;
}) {
  const peak = Math.max(...volume, 0);
  if (peak <= 0) return null;

  const base = PLOT.bottom;
  const span = PLOT.bottom - PLOT.top;
  const height = span * VOLUME_SHARE;
  const count = Math.min(volume.length, candles.length);
  const width = Math.max(1, ((PLOT.right - PLOT.left) / Math.max(count, 1)) * 0.7);

  return (
    <g aria-hidden="true">
      {candles.slice(0, count).map((candle, index) => {
        const bar = (volume[index]! / peak) * height;
        if (!(bar > 0)) return null;

        return (
          <rect
            key={candle[0]}
            className="chart__bar"
            x={xScale.at(candle[0]) - width / 2}
            y={base - bar}
            width={width}
            height={bar}
          />
        );
      })}
    </g>
  );
}

/** How much of the plot's height the tallest volume bar takes. */
const VOLUME_SHARE = 0.28;

/**
 * The value axis, with its labels formatted from the domain's own span.
 *
 * The formatter is built here rather than passed in so the axis and its labels cannot be given
 * different domains: `priceFormatter` takes exactly the two numbers this axis is scaled to.
 */
function ValueAxis({
  yScale,
  min,
  max,
}: {
  readonly yScale: YScale;
  readonly min: number;
  readonly max: number;
}) {
  return (
    <Axis
      scale={yScale}
      targetTicks={4}
      format={priceFormatter(min, max)}
      side="left"
      label="close, USD"
      showGrid
    />
  );
}

/** One unbroken stretch of consecutive buckets: a line, or a dot when it is a single candle. */
function Run({
  run,
  xScale,
  yScale,
}: {
  readonly run: readonly Candle[];
  readonly xScale: XScale;
  readonly yScale: YScale;
}) {
  const points = run.map((candle) => ({ x: xScale.at(candle[0]), y: yScale.at(candle[4]) }));

  if (points.length === 1) {
    const only = points[0]!;
    return <circle className="chart__dot" cx={only.x} cy={only.y} r={2.5} />;
  }

  return <path className="chart__line" d={linePath(points)} />;
}
