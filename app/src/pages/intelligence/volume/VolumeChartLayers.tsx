/**
 * The two shapes `VolumeChart` draws, as props-driven components.
 *
 * ## Why they are their own file
 *
 * The chart is one `<svg>` with three parts — an axis, a band, and a set of bars — and putting
 * all of them in one function made it 46 lines, over the per-function budget. The split is not
 * cosmetic: each piece below is independently meaningless (a bar without the plot area, a band
 * without the price scale) and carries no state, so the chart composes them and stays a
 * description of what is drawn rather than how.
 *
 * ## Why the band is clipped to the plot and not to the recording
 *
 * A band wider than the day's price span is a real configuration — a reader can hold a range
 * the price never visited. Clipping to the recording would silently narrow their range to the
 * part the tape happened to cover; clipping to the plot draws the band's edges running off the
 * drawing, which is what a band outside the data looks like.
 */
import { PLOT } from "../../../components/charts/chart-geometry.js";
import { Axis } from "../../../components/charts/Axis.js";
import { formatUsdCompact, formatUsdPrice } from "../../../../../core/format/usd.js";
import { formatPriceAt } from "../../../../../core/format/price-resolution.js";
import type { Scale } from "../../../../../core/format/chart-scale.js";
import type { VolumePlot } from "./volume-bars.js";

/**
 * One bar, spanning the price interval it sums.
 *
 * Both edges come from the price scale, so a bar sits exactly over its own interval and can be
 * checked against the axis. The one-unit inset keeps adjacent bars distinguishable without
 * moving either edge far enough to be misread.
 */
export function VolumeBar({ bin, xScale, yScale }: {
  readonly bin: VolumePlot["bins"][number];
  readonly xScale: Scale;
  readonly yScale: Scale;
}) {
  const left = xScale.at(bin.from);
  const right = xScale.at(bin.to);
  const top = yScale.at(bin.volumeUsd);

  return (
    <rect
      className="chart__bar"
      x={left + 0.5}
      y={top}
      width={Math.max(1, right - left - 1)}
      height={Math.max(0, PLOT.bottom - top)}
      data-buckets={bin.buckets}
    />
  );
}

/**
 * The position's range, as a shaded region behind the bars.
 *
 * Behind them because the bars are the measurement and the band is the question being asked of
 * it: drawn on top, the band would hide the volume it exists to be compared against. `null`
 * when the band misses the plot entirely, which is an absence of overlap rather than an error.
 */
export function VolumeBand({ band, xScale }: {
  readonly band: { readonly lower: number; readonly upper: number } | null;
  readonly xScale: Scale;
}) {
  if (band === null) return null;

  const left = Math.max(PLOT.left, xScale.at(band.lower));
  const right = Math.min(PLOT.right, xScale.at(band.upper));
  if (!(right > left)) return null;

  return (
    <rect
      className="chart__band"
      x={left}
      y={PLOT.top}
      width={right - left}
      height={PLOT.bottom - PLOT.top}
    />
  );
}

/**
 * The two axes, which are the only labels inside the drawing.
 *
 * The vertical axis is USD and the horizontal is a price, and the two formatters are different
 * functions for that reason: `formatUsdCompact` shortens a total (`$12.4 K`) and a price keeps the
 * decimals the recording can actually resolve.
 *
 * ## Why the price axis does not use `formatUsdPrice`
 *
 * `formatUsdPrice` picks its decimals from the magnitude — two above `$0.10`. The committed
 * PancakeSwap tape buckets at `0.0000997…`, so its whole span runs from `0.9859` to `1.0136` and
 * every tick lands inside `$0.99`–`$1.01`. At two decimals the axis printed `$1.00` at two
 * different places on the same axis, and a reader cannot place a bar against a label that names
 * two positions. The ticks are therefore printed at the recording's own quantum, via
 * `formatPriceAt`, which is the same rule the busiest-price card uses.
 *
 * `bucketPrice` is `0` only on the empty plot, which this chart is never asked to draw — the page
 * says "no volume was recorded" instead. Falling back to `formatUsdPrice` there keeps the function
 * total without inventing a precision for a recording that does not exist.
 */
export function VolumeAxes({ xScale, yScale, bucketPrice }: {
  readonly xScale: Scale;
  readonly yScale: Scale;
  readonly bucketPrice: number;
}) {
  return (
    <>
      <Axis
        scale={yScale}
        targetTicks={4}
        format={(value) => formatUsdCompact(value)}
        side="left"
        label="volume traded"
        showGrid
      />
      <Axis
        scale={xScale}
        targetTicks={6}
        format={(value) => priceLabel(value, bucketPrice)}
        side="bottom"
        label="price (quote per base)"
        showGrid={false}
      />
    </>
  );
}

/** The recording's own resolution when it has one, the general price format when it does not. */
function priceLabel(value: number, bucketPrice: number): string {
  return bucketPrice > 0 ? formatPriceAt(value, bucketPrice) : formatUsdPrice(value);
}

