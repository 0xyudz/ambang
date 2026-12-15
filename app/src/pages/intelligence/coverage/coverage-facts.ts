/**
 * The two real distributions behind "Coverage by Feature".
 *
 * ## Why a series can have a percentage and a scan cannot
 *
 * A recorded series names the buckets it covers: its first and newest candle are in the file, so
 * the hours or days between them are a denominator that exists and that a reader can check with
 * the two timestamps. `163 / 165` is arithmetic on the file.
 *
 * A scan has no such denominator. The exit scan stops at its page limit (`truncated: true` in the
 * catalogue), so the routes it lists are a floor and the routes it never reached are unknown — a
 * percentage would divide by a market size nobody measured. A wrapper basis scan records quotes
 * for one wrapper, which is a set, not a share. So those rows print the word and draw no bar,
 * rather than a bar whose length is a guess.
 *
 * ## Why the fraction is capped at one
 *
 * A file with duplicate buckets can carry more rows than its span holds. The note prints both raw
 * counts, so the excess is visible; the bar is capped because a track cannot be 103% full, and a
 * bar drawn past its own track would read as a second measurement rather than as the same one.
 */
import { formatNumber } from "../../../../../core/format/usd.js";
import type { Candle } from "../../../../../core/types/candle.js";
import type { Recordings } from "../panel-access.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

/** The two bucket widths a committed snapshot carries, in seconds. */
const DAY_SECONDS = 86_400;
const HOUR_SECONDS = 3_600;

/** One row of "Coverage by Feature": a series or a scan, and how much of it exists. */
export type FeatureFill = {
  readonly key: string;
  readonly label: string;
  /** The row's figure, printed at the end of the bar: a pair of counts, or a word. */
  readonly value: string;
  /** The bar's length, or `null` when the row has no denominator to draw. */
  readonly pct: number | null;
  /** What the figure is measured against, or why there is nothing to measure. */
  readonly note: string;
};

/** How a series counts its own buckets. */
type Unit = {
  readonly seconds: number;
  /** The interval's adjective, for the sentences: "daily", "hourly". */
  readonly name: string;
  /** Its plural noun: "days", "hours". */
  readonly plural: string;
};

const DAY: Unit = { seconds: DAY_SECONDS, name: "daily", plural: "days" };
const HOUR: Unit = { seconds: HOUR_SECONDS, name: "hourly", plural: "hours" };

/** Why an exit scan cannot be expressed as a share, whether or not one was recorded. */
const EXIT_NOTE = "A scan stops at its page limit, so its share of the market is unknown.";

/** Why a wrapper basis scan cannot be expressed as a share. */
const BASIS_NOTE = "A set of quotes one wrapper returned — not a fraction of anything.";

export function featureFills(input: {
  readonly snapshot: Snapshot;
  readonly recordings: Recordings;
}): readonly FeatureFill[] {
  return [
    seriesFill("daily", "Daily history (days)", input.snapshot.series.day, DAY),
    seriesFill("hourly", "Hourly history (hours)", input.snapshot.series.hour ?? [], HOUR),
    scanFill("exit", "Exit scan", input.recordings.exit, EXIT_NOTE),
    scanFill("basis", "Wrapper basis", input.recordings.basis, BASIS_NOTE),
  ];
}

/**
 * One series, as rows present against buckets spanned.
 *
 * The two endpoints are the file's own first and newest candle, so the denominator is the window
 * the recording itself claims rather than a window the page asked for.
 */
function seriesFill(
  key: string,
  label: string,
  candles: readonly Candle[],
  unit: Unit,
): FeatureFill {
  const first = candles[0]?.[0];
  const last = candles[candles.length - 1]?.[0];

  if (first === undefined || last === undefined) {
    return {
      key,
      label,
      value: "not recorded",
      pct: null,
      note: `This snapshot carries no ${unit.name} series, so there is no span to measure.`,
    };
  }

  const span = Math.round((last - first) / unit.seconds) + 1;
  const fraction = span > 0 ? Math.min(1, candles.length / span) : null;
  const counts = `${formatNumber(candles.length, 0)} / ${formatNumber(span, 0)}`;

  return {
    key,
    label,
    value: counts,
    pct: fraction === null ? null : fraction * 100,
    note:
      fraction === null
        ? `This ${unit.name} series does not span a positive number of ${unit.plural}.`
        : `Rows between the file's own first and newest candle.`,
  };
}

/** A recording that exists or does not, with no fraction either way. */
function scanFill(key: string, label: string, present: boolean, note: string): FeatureFill {
  return {
    key,
    label,
    value: present ? "no denominator" : "not recorded",
    pct: null,
    note: present ? note : "No scan was taken, so nothing is known here.",
  };
}
