/**
 * The sentences that describe one width's period profile.
 *
 * ## Why these live beside `stability-copy.ts` rather than in it
 *
 * `stability-copy.ts` answers "what did the whole grid find?" — one verdict, one
 * disclosure, and the reason a period is blank. This module answers "what does
 * *this* width do across the periods?", which is a different question with its own
 * vocabulary, and the two together would be the longest file in `core/format`. The
 * split is the same one the grid already makes between `assembleGrid` and
 * `computeRow`.
 *
 * ## The subject rule, again
 *
 * Every sentence has the **range** as its subject. "±15% dips at 60 days" is a
 * claim about a width the reader chose. "This pool is unstable" is a claim about a
 * venue, which the one-question contract forbids.
 *
 * ## Why the dip is named rather than averaged away
 *
 * A single mean across periods would report the same number for a profile that
 * rises steadily and one that collapses at 60 days and recovers. Those are
 * different situations and a reader's exposure differs: they will live through one
 * period, not the average of five. So the worst period is always named with its
 * length, and the spread is reported as a distance in percentage points rather
 * than as a summary statistic nobody can picture.
 */
import { formatPctPoints } from "./pct.js";
import type { PeriodPoint, PeriodProfile } from "./period-profile.js";

/** The line under the chart, naming the spread the profile shows. */
export function profileSummary(profile: PeriodProfile): string {
  if (profile.measured === 0) {
    return (
      `±${formatPctPoints(profile.widthPct, 0)} could not be measured at any period ` +
      "length on this snapshot."
    );
  }

  if (profile.measured === 1) {
    return (
      `±${formatPctPoints(profile.widthPct, 0)} could be measured at one period length ` +
      "only, so there is nothing to compare across."
    );
  }

  if (profile.spreadPct === 0) {
    return (
      `±${formatPctPoints(profile.widthPct, 0)} gave the same share at every period ` +
      `length tested (${formatPctPoints((profile.worst?.survival ?? 0) * 100, 0)}).`
    );
  }

  return (
    `±${formatPctPoints(profile.widthPct, 0)} ranges from ` +
    `${share(profile.worst)} at ${length(profile.worst)} to ${share(profile.best)} at ` +
    `${length(profile.best)} — a ${String(profile.spreadPct)} point spread across the ` +
    "periods tested."
  );
}

/**
 * The one-sentence reading of the profile's shape.
 *
 * The three cases are the three shapes the data actually contains: monotone rising,
 * a dip somewhere in the middle, and too few points to say. A fourth case — the
 * profile falling as the period lengthens — exists in principle and would be
 * reported as a dip at the end, which is what it is.
 */
export function profileShape(profile: PeriodProfile, monotone: boolean): string {
  if (profile.measured < 2) return "";
  if (monotone) {
    return "This width did at least as well over every longer period, so the length you picked changed how high the share was but not its direction.";
  }

  const worst = profile.worst;
  if (worst === null) return "";

  return (
    `The weakest period is ${String(worst.windowDays)} days. A reader who entered with ` +
    `that length would have seen ${share(worst)} of starts end ahead, while the best ` +
    `length reached ${share(profile.best)}.`
  );
}

/**
 * The caveat for a profile whose worst period rests on a thin sample.
 *
 * The screen draws every period at the same width, but a 120-day share on this
 * snapshot rests on 27 starting points against 140 for the 7-day share. A reader
 * comparing the two ends of the line is comparing evidence of very different
 * strength, and the sentence says so where it matters rather than in a footnote.
 *
 * Returns `""` when the sample is thick enough not to need the caveat, so the
 * caller can render nothing.
 */
export function thinSampleCaveat(profile: PeriodProfile, minWindows: number): string {
  const worst = profile.worst;
  if (worst === null) return "";

  // A floor of the configured minimum is the bar a share had to clear; well below
  // twice that, the number is real but fragile.
  if (worst.windows >= minWindows * 2) return "";

  return (
    `The ${String(worst.windowDays)}-day share rests on ${String(worst.windows)} ` +
    `starting ${worst.windows === 1 ? "point" : "points"}, so it is the least certain ` +
    "number on this line."
  );
}

/**
 * The sentence about the reader's own width, or `null` when there is nothing to add.
 *
 * ## Why this returns `null` and not `""`
 *
 * The card opens on the reader's own width, so the profile reading under the chart
 * already describes it. Printing the same sentence in the headline as well states one
 * measurement twice in two places a screen apart, which reads as two measurements
 * that happen to agree. `null` means "render nothing"; `""` would be an empty
 * paragraph, which is a different thing to a reader using a screen reader.
 *
 * ## Why a width the grid never measured is always reported
 *
 * That is the one case where the reader's own number appears nowhere else on the
 * card, and it is a fact about their position rather than about the chart. Falling
 * back to the narrowest configured width is what the selector does; this sentence is
 * how the reader learns that is what happened.
 */
export function ownWidthNote(
  own: PeriodProfile | null,
  widthPct: number,
  selected: number,
): string | null {
  if (own === null) return `±${formatPctPoints(widthPct, 0)} is not one of the widths this grid measured.`;
  if (own.widthPct === selected) return null;

  return `Your position, ±${formatPctPoints(widthPct, 0)}: ${profileSummary(own)}`;
}

/** `"82%"`, or a dash when the point is unmeasured. */
function share(point: PeriodPoint | null): string {
  return point === null || point.survival === null
    ? "—"
    : formatPctPoints(point.survival * 100, 0);
}

/** `"60 days"`, or a phrase for a missing point. */
function length(point: PeriodPoint | null): string {
  return point === null ? "no measured length" : `${String(point.windowDays)} days`;
}
