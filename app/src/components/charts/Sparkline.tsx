/**
 * The small trend line the mockups draw inside every headline figure card.
 *
 * ## Why this exists at all, and why it is allowed to be absent
 *
 * Every reference screen puts a sparkline beside each KPI value. It is the single most
 * repeated visual element in the eleven mockups and the reason those screens read as a
 * dashboard rather than as a list of numbers. So the shape has to exist.
 *
 * What it may *not* be is decorative. A drawn line is a claim about a series, and a line
 * invented to fill a card is exactly the fabricated metric this product refuses. So the
 * component takes a series and nothing else: a caller with no series passes nothing, the
 * card renders no sparkline, and the card is a labelled figure with its scope sentence —
 * which is what it was before, and is still true.
 *
 * ## Why it is not a chart
 *
 * `AreaChart` owns axes, ticks, a caption and a focusable scroll region, because a reader
 * is meant to read a value off it. A sparkline is read as a *shape* — up, down, flat — at
 * a glance, beside a number that states the magnitude. Giving it axes would add three
 * hundred grams of chrome to a thirty-gram object, and the number beside it already
 * carries the scale. So this draws one polyline in a fixed 100x32 box, marks nothing, and
 * is `aria-hidden`: the value text is the accessible version of the same fact.
 *
 * ## Why the domain is padded rather than started at zero
 *
 * A zero-based domain would flatten a series that varies by 2% into a straight line, which
 * reads as "nothing happened" — a stronger and wronger claim than the shape deserves. The
 * domain is the series' own min/max with a small pad, and because no number is printed
 * against it, the reader is reading direction rather than magnitude. The magnitude is the
 * figure beside it.
 */
import { linePath } from "./chart-geometry.js";

/** The drawing box. Narrow and short: it is a glyph, not a plot. */
const WIDTH = 100;
const HEIGHT = 32;

/**
 * One series, drawn.
 *
 * `points` shorter than two is not a trend, so it renders nothing: a single observation
 * has a direction only by comparison, and a flat line would invent the comparison.
 */
export function Sparkline({
  points,
  className,
}: {
  /** The real series, in reading order. Fewer than two values draws nothing. */
  readonly points: readonly number[];
  /** An extra class on the `<svg>`, for a caller that needs to size it differently. */
  readonly className?: string;
}) {
  const usable = points.filter((value) => Number.isFinite(value));
  if (usable.length < 2) return null;

  const min = Math.min(...usable);
  const max = Math.max(...usable);
  // A flat series is still a series: drawing it at mid-height says "unchanged", which is
  // the true reading, where a zero-height domain would put it on the top edge.
  const span = max === min ? 1 : max - min;
  const pad = span * 0.12;
  const low = min - pad;
  const high = max + pad;

  const path = linePath(
    usable.map((value, index) => ({
      x: (index / (usable.length - 1)) * WIDTH,
      y: HEIGHT - ((value - low) / (high - low)) * HEIGHT,
    })),
  );

  return (
    <svg
      className={className === undefined ? "sparkline" : `sparkline ${className}`}
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path className="sparkline__line" d={path} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
