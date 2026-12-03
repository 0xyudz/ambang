/**
 * The five numbers the rolling screen leads with, as data.
 *
 * ## Why they are descriptors and not JSX
 *
 * The same reason the result card's figures are: a statistic rendered without its
 * label, or a `null` rendered as a zero, is the failure mode of this screen. Making
 * them a list of `{ label, text, note, missingReason }` means the renderer has nothing
 * to decide, and a test can assert the set over a real distribution rather than over
 * markup.
 *
 * ## Why `null` becomes an em dash with a reason
 *
 * `summarizeOutcomes` returns `null` for every statistic when nothing was measured,
 * because a distribution over zero samples has no median. Rendering that as `0.00%`
 * would claim the median outcome was break-even, which is a measurement nobody made.
 * The dash carries the reason so the reader knows which one it is.
 *
 * ## Why the table is data and the formatting is one function
 *
 * Each row names its own formatter, so `rollingStats` is a `map` rather than five
 * copies of the same three-way branch. That is what keeps the function inside the
 * complexity budget without flattening the difference between a percentage and a
 * dollar figure — the difference lives in the formatter, where it belongs.
 */
import { formatPct } from "../../../../core/format/pct.js";
import { formatUsd, formatUsdSigned, MISSING_GLYPH } from "../../../../core/format/usd.js";
import type { Distribution } from "../../../../core/engine/rolling/percentiles.js";

export type RollingStat = {
  readonly key: string;
  readonly label: string;
  readonly text: string;
  /** Why the figure is absent. `null` when it is present. */
  readonly missingReason: string | null;
  /** One clause naming what the number measures, always visible. */
  readonly note: string;
};

const NO_SAMPLES = "No entry date could be simulated, so this statistic was not measured.";

type StatSpec = {
  readonly key: keyof Distribution & ("winRate" | "median" | "p5" | "p95" | "worst");
  readonly label: string;
  readonly format: (value: number) => string;
  readonly note: string;
};

/**
 * The five figures, in the order the brief lists them.
 *
 * `winRate` is a fraction of one and the other four are dollars, which is why each
 * row carries its formatter instead of the caller guessing from the label.
 */
const SPECS: readonly StatSpec[] = [
  {
    key: "winRate",
    label: "Win rate",
    format: (value) => formatPct(value, 1),
    note: "entries that ended above zero, out of the ones simulated",
  },
  {
    key: "median",
    label: "Median",
    format: formatUsdSigned,
    note: "the middle outcome: half did better, half did worse",
  },
  {
    key: "p5",
    label: "5th percentile",
    format: formatUsdSigned,
    note: "the bad case: one entry in twenty did worse than this",
  },
  {
    key: "p95",
    label: "95th percentile",
    format: formatUsdSigned,
    note: "the good case: one entry in twenty did better than this",
  },
  {
    key: "worst",
    label: "Worst entry",
    format: formatUsdSigned,
    note: "the single worst date in the window, not a bound on the future",
  },
];

export function rollingStats(distribution: Distribution): readonly RollingStat[] {
  return SPECS.map((spec) => {
    const value = distribution[spec.key];

    return {
      key: spec.key,
      label: spec.label,
      text: value === null ? MISSING_GLYPH : spec.format(value),
      missingReason: value === null ? NO_SAMPLES : null,
      note: spec.note,
    };
  });
}

/**
 * The count line: how many samples the statistics above were computed over.
 *
 * Stated separately from the five, because a median of 47 samples and a median of 4
 * look identical on screen and mean entirely different things.
 */
export function sampleSentence(distribution: Distribution): string {
  if (distribution.count === 0) {
    return "No entry date in this snapshot could be simulated.";
  }

  const entries = distribution.count === 1 ? "entry date" : "entry dates";
  if (distribution.failures === 0) return `Computed over ${distribution.count} ${entries}.`;

  const failed = distribution.failures === 1 ? "date" : "dates";
  return (
    `Computed over ${distribution.count} ${entries}. ` +
    `${distribution.failures} other ${failed} could not be simulated.`
  );
}

/** The size each entry was simulated at, so a dollar figure has a denominator. */
export function sizeNote(sizeUsd: number): string {
  return `Every entry is the same ${formatUsd(sizeUsd)} position over the same range, on a fresh entry date.`;
}
