/**
 * The trading-hours profile's bar geometry, as arithmetic.
 *
 * ## Why the bars are anchored at zero
 *
 * The question the chart answers is "how much of the volume lands in this hour",
 * and that is a quantity measured from zero. A bar chart whose baseline was the
 * quietest hour would make the quietest hour look like an absence and every other
 * hour look small, which inverts the reading the panel exists to support.
 *
 * ## Why the domain is the data's own maximum
 *
 * The hours are 24 fixed slots, not an interval to be fitted. Scaling to the
 * maximum volume per candle makes the busiest hour touch the top of the plot,
 * which is the correct visual claim: the axis label states the value, so the bar
 * height is a comparison and not an absolute reading.
 *
 * ## Why the highlight set is passed in rather than derived
 *
 * `topHours` is chosen by `trading-hours.ts` and the chart must not re-derive it.
 * A chart that computed its own top four could highlight a different set than the
 * sentence above it, and the disagreement would be invisible — both would be
 * internally consistent.
 */
import { PLOT } from "../../components/charts/chart-geometry.js";
import type { HourBucket } from "../../../../core/types/trading-hours.js";

const HOURS_PER_DAY = 24;
/** One viewBox unit of inset per side, so adjacent bars stay distinguishable. */
const BAR_INSET = 1;

export type HourBar = {
  readonly hour: number;
  /** `0..1` of the plot height, from zero. */
  readonly fraction: number;
  readonly highlighted: boolean;
  /** Left edge in viewBox units. */
  readonly x: number;
  readonly width: number;
  /** Top edge in viewBox units; the bar runs from here to `PLOT.bottom`. */
  readonly y: number;
};

/**
 * Geometry for every hour slot, including hours with no data.
 *
 * Hours with no data still get a slot so the x axis stays a real clock: a chart
 * that skipped empty hours would draw 18 bars for 24 hours and the reader would
 * count the wrong number of hours between two labels.
 */
export function hourBars(
  buckets: readonly HourBucket[],
  topHours: readonly HourBucket[],
): readonly HourBar[] {
  const byHour = new Map(buckets.map((bucket) => [bucket.hour, bucket]));
  const highlighted = new Set(topHours.map((bucket) => bucket.hour));
  const peak = buckets.reduce((max, bucket) => Math.max(max, bucket.meanVolumeUsd), 0);
  const slot = (PLOT.right - PLOT.left) / HOURS_PER_DAY;

  return Array.from({ length: HOURS_PER_DAY }, (_, hour) => {
    const bucket = byHour.get(hour);
    const value = bucket?.meanVolumeUsd ?? 0;
    // A zero peak would divide by zero; every hour then has fraction 0, which
    // draws an empty plot rather than a `NaN` path.
    const fraction = peak > 0 ? value / peak : 0;

    return {
      hour,
      fraction,
      highlighted: highlighted.has(hour),
      x: PLOT.left + hour * slot + BAR_INSET,
      width: Math.max(1, slot - 2 * BAR_INSET),
      y: PLOT.bottom - fraction * (PLOT.bottom - PLOT.top),
    };
  });
}

/**
 * The value axis's domain, from zero to the busiest hour.
 *
 * A `null` for an empty profile would force every caller to invent a domain; the
 * chart is only rendered when there is a profile, so this returns `0..1` and the
 * axis prints the real values from the bars.
 */
export function hourDomain(buckets: readonly HourBucket[]): { readonly min: number; readonly max: number } {
  const peak = buckets.reduce((max, bucket) => Math.max(max, bucket.meanVolumeUsd), 0);
  return { min: 0, max: peak > 0 ? peak : 1 };
}
