/**
 * The two things a price chart's axes need: a formatter that cannot print two labels as one value,
 * and a time axis labelled in the series' own bucket width.
 *
 * ## Why these are their own module
 *
 * Both are formatting decisions with a recorded wrong answer — `$1.00` four times on a stablecoin
 * pair, and `00:00` five times on a daily series — and neither depends on how the line is drawn.
 * Kept beside the geometry they were read as part of it; here the file is "how a price axis is
 * labelled" and `price-chart-drawing.tsx` is "how the series is stroked".
 */
import { PLOT } from "../../components/charts/chart-geometry.js";
import type { xScaleOf } from "../../components/charts/chart-geometry.js";
import type { Candle } from "../../../../core/types/candle.js";

/** How many time labels the x axis aims for. */
const TARGET_TIME_TICKS = 5;

/** One day, in seconds: the width at and above which a tick is labelled by its date alone. */
const DAY_SECONDS = 86_400;

/** The horizontal scale, as the axis takes it. */
type XScale = ReturnType<typeof xScaleOf>;

/**
 * A price formatter with enough decimals that two labels cannot collide.
 *
 * ## Why `formatUsdPrice` alone is not enough here
 *
 * `formatUsdPrice` picks its decimals from the *magnitude* — two above $1 — which is right for a
 * price quoted in whole dollars and wrong for a stablecoin pair. Measured on the committed
 * USDT/USDC pool, the close domain is `$0.995467` to `$1.00566`, and every axis label rendered as
 * `$1.00`: four ticks, one value. An axis whose labels are all the same number is an axis a reader
 * cannot read a price against, which is the same defect `formatUsdCompact`'s doc records for the
 * methodology figure.
 *
 * So the decimals come from the *span* rather than the magnitude: enough to make the axis's own
 * step visible. `Math.max(2, …)` keeps a wide domain on the familiar two decimals, and the ceiling
 * of six matches the precision the table beside the chart prints, so the axis and the rows cannot
 * disagree about how precisely a price is known.
 */
export function priceFormatter(min: number, max: number): (value: number) => string {
  const span = max - min;
  const decimals = span > 0 ? Math.min(6, Math.max(2, Math.ceil(-Math.log10(span / 4)) + 1)) : 2;
  const scale = 10 ** decimals;

  return (value: number) => {
    const rounded = Math.round(value * scale) / scale;
    return `$${rounded.toFixed(decimals)}`;
  };
}

/**
 * The time axis: a handful of bucket starts, labelled in the series' own bucket width.
 *
 * `niceTicks` is not used here because the domain is a timestamp, not a magnitude: a "round" epoch
 * second is meaningless to a reader. The ticks are taken from the candles themselves, so every
 * label names a bucket the source actually reported.
 *
 * An hourly label reads `MM-DD HH:mm` in UTC. The year is omitted because a 48-hour window cannot
 * span two, and the live path's window is at most a year — which is stated in the coverage panel
 * rather than repeated on every tick.
 *
 * ## Why the format follows `stepSeconds`
 *
 * It used to print `MM-DD HH:mm` unconditionally. On a **daily** series every tick then read
 * `00:00`, so five labels all ended in the same meaningless time and the axis appeared to be
 * measuring something it was not. A bucket of a day or more is labelled by its date; anything finer
 * keeps the hour.
 *
 * ## Why the first and last labels are anchored to their own ends
 *
 * The first tick sits at `PLOT.left` and the last at `PLOT.right`, and both were anchored `middle`.
 * Measured at 1440px the last label — `12-13 15:00` — was cut in half by the SVG's own edge, and
 * the first overhung the value axis's labels. A middle-anchored label at the very edge of a plot is
 * always half outside it. The two end labels therefore anchor to the inside (`start` and `end`),
 * which keeps their text within the frame while their tick stays exactly where the data is.
 */
export function TimeAxis({
  candles,
  xScale,
  stepSeconds,
  label,
}: {
  readonly candles: readonly Candle[];
  readonly xScale: XScale;
  readonly stepSeconds: number;
  readonly label: string;
}) {
  const ticks = timeTicks(candles);

  return (
    <g className="axis axis--bottom">
      {ticks.map((candle, index) => (
        <text
          key={candle[0]}
          className="axis__text"
          x={xScale.at(candle[0])}
          y={PLOT.bottom + 18}
          textAnchor={anchorFor(index, ticks.length)}
        >
          {tickLabel(candle[0], stepSeconds)}
        </text>
      ))}
      <text className="axis__label" x={PLOT.right} y={PLOT.bottom + 42} textAnchor="end">
        {label}
      </text>
    </g>
  );
}

/** The first label starts at the frame, the last ends at it, and the rest are centred. */
function anchorFor(index: number, count: number): "start" | "middle" | "end" {
  if (index === 0) return "start";
  if (index === count - 1) return "end";
  return "middle";
}

/** Evenly spaced candles, always including the first and the last. */
function timeTicks(candles: readonly Candle[]): readonly Candle[] {
  if (candles.length <= TARGET_TIME_TICKS) return candles;

  const step = (candles.length - 1) / (TARGET_TIME_TICKS - 1);
  const picked = Array.from({ length: TARGET_TIME_TICKS }, (_, index) => {
    return candles[Math.round(index * step)]!;
  });

  return picked;
}

/**
 * A tick label, in the series' own bucket width.
 *
 * A daily bucket has no meaningful hour — printing `00:00` five times tells the reader the axis is
 * finer than it is, and hides which days the window covers. So the width decides the format:
 * `YYYY-MM-DD` at a day or wider, `MM-DD HH:mm` below it.
 */
function tickLabel(ts: number, stepSeconds: number): string {
  const iso = new Date(ts * 1000).toISOString();
  if (stepSeconds >= DAY_SECONDS) return iso.slice(0, 10);

  return iso.slice(5, 16).replace("T", " ");
}
