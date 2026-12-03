/**
 * The histogram of entry outcomes, with p5/median/p95 marked.
 *
 * ## One axis, one unit
 *
 * The bars are bins of `netPct`, so the horizontal axis is a share of the position
 * and its labels carry a `%`. The three markers are the same distribution's
 * percentiles, so they belong on the same axis — positioned by dividing the dollar
 * statistic by the position size, which is exactly how `netPct` was derived
 * (`netPct: netUsd / params.size` in `assemble-summary.ts`). Linear interpolation
 * commutes with that division, so `p5 / size` is the same number as a percentile
 * taken over `netPct` directly. Placing the raw dollar figure on the percent axis —
 * which the first draft of this file did — puts `-83.30` at `-8,330%` and the
 * marker lands off the plot with no error anywhere.
 *
 * The label text stays in dollars on purpose: the spread is a share, but "the bad
 * case costs $83" is the sentence a reader wants. The `$` and the `%` make the two
 * units distinguishable at a glance.
 *
 * ## Why the sample count is in the caption
 *
 * A histogram of 4 samples and one of 482 are the same shape on screen and are not
 * the same evidence. The caption names the count, so the drawing cannot be read as
 * more than it is.
 */
import { Histogram } from "../../components/charts/Histogram.js";
import { formatPct } from "../../../../core/format/pct.js";
import { formatUsdSigned } from "../../../../core/format/usd.js";
import { binsDomain, histogramBins } from "../../../../core/format/histogram-bins.js";
import type { HistogramMarker } from "../../components/charts/Histogram.js";
import type { EntryOutcome } from "../../../../core/engine/rolling/outcomes.js";
import type { Distribution } from "../../../../core/engine/rolling/percentiles.js";

/** How many bins to aim for. Twenty is enough shape without a comb of hairlines. */
const TARGET_BINS = 20;

export function RollingHistogram({
  outcomes,
  distribution,
  sizeUsd,
}: {
  readonly outcomes: readonly EntryOutcome[];
  readonly distribution: Distribution;
  /** The position size every entry was simulated at, so dollars map to shares. */
  readonly sizeUsd: number;
}) {
  const bins = histogramBins(
    outcomes.map((outcome) => outcome.netPct),
    TARGET_BINS,
  );
  const valueDomain = binsDomain(bins);
  const tallest = bins.reduce((best, bin) => Math.max(best, bin.count), 0);

  return (
    <Histogram
      bins={bins}
      countDomain={{ min: 0, max: Math.max(1, tallest) }}
      valueDomain={valueDomain}
      formatValue={(value) => formatPct(value, 0)}
      markers={markers(distribution, sizeUsd)}
      xAxisLabel="Net result per entry, as a share of the position"
      yAxisLabel="Entry dates"
      summary={
        `Distribution of the net result across ${distribution.count} entry dates, ` +
        `with the 5th percentile, the median and the 95th percentile marked.`
      }
    />
  );
}

/**
 * The three summary statistics, positioned on the percent axis and labelled in
 * dollars.
 *
 * `sizeUsd` is a divisor, so a zero or negative size is rejected rather than
 * producing an infinite position. That is a caller bug — the size came from the
 * engine's own params — and a silent `Infinity` would draw a marker outside the
 * viewBox where nobody would look for it.
 */
function markers(distribution: Distribution, sizeUsd: number): readonly HistogramMarker[] {
  if (!(sizeUsd > 0)) {
    throw new RangeError(`RollingHistogram: sizeUsd must be positive, got ${String(sizeUsd)}.`);
  }

  const found: HistogramMarker[] = [];
  const add = (label: string, value: number | null): void => {
    if (value === null) return;
    found.push({
      value: value / sizeUsd,
      label,
      text: `${label} ${formatUsdSigned(value)}`,
    });
  };

  add("p5", distribution.p5);
  add("median", distribution.median);
  add("p95", distribution.p95);

  return found;
}
