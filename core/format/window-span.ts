/**
 * Saying how long a window is, and how many closes it contains, without lying.
 *
 * ## The problem this solves
 *
 * Every label on the result card used to end in the word "days", because every
 * series was daily. Comparing two resolutions of the same pool put hourly candles
 * through the same engine, and a 720-candle hourly window then rendered as
 * "720 days" — off by a factor of 24, in the direction that makes a position look
 * like it was tested far harder than it was.
 *
 * There are two different questions hiding behind that one word, and they need
 * different answers:
 *
 *   - **How many closes were tested?** A 720-candle hourly window has 720 closes.
 *     Saying "30 closes" would understate the sample by 24x.
 *   - **How much time did that cover?** The same window covers 30 days. Saying
 *     "720 days" would overstate the exposure by 24x.
 *
 * A percentage of closes is a share of the first quantity; a risk sentence about
 * how long a position sat out of range is a statement about the second. Mixing
 * them is how the original error was possible, so they are separate functions.
 *
 * ## Why `null` is its own unit
 *
 * `detectInterval` returns `null` for a series too short to have a measurable gap.
 * Rendering that as "days" would be a guess dressed as a measurement, so the unit
 * falls back to "candle" — a word that is true whatever the resolution is.
 */
import { spanDays } from "../engine/interval.js";
import type { SeriesInterval } from "../types/series-interval.js";

/** The noun for one close of this series. */
export function candleUnit(interval: SeriesInterval | null): string {
  if (interval === null) return "candle";
  return interval;
}

/**
 * `1 day`, `90 days`, `15 hours`, `3 candles`.
 *
 * Pluralised by the count, not by the interval, so a one-candle window reads
 * `1 hour` rather than `1 hours`.
 */
export function candleCountLabel(count: number, interval: SeriesInterval | null): string {
  const unit = candleUnit(interval);
  return `${formatCount(count)} ${count === 1 ? unit : `${unit}s`}`;
}

/**
 * The **sample size**: `90 daily closes`, `720 hourly closes`, `3 closes`.
 *
 * This is the other half of the distinction the module exists for, and the two
 * must not share a phrasing. `candleCountLabel(90, "day")` renders `90 days`,
 * which a reader takes as a span; the number of closes that were actually tested
 * is a different fact, and the interval is an adjective on it rather than the
 * noun. Naming both with the same word is how "720 days" was possible in the
 * first place.
 */
export function closeCountLabel(count: number, interval: SeriesInterval | null): string {
  const close = count === 1 ? "close" : "closes";
  if (interval === null) return `${formatCount(count)} ${close}`;

  return `${formatCount(count)} ${intervalAdjective(interval)} ${close}`;
}

/**
 * The adjective form of an interval: `daily`, `hourly`, or `candle`.
 *
 * Exported because a sentence that qualifies a *candle* rather than counting closes needs the
 * same word: "approximated from daily highs and lows" is the same claim `90 daily closes`
 * makes. A caller that wrote `interval + "ly"` would produce `dayly` for the one interval that
 * matters most, which is why the table exists rather than a suffix rule.
 */
export function intervalAdjective(interval: SeriesInterval | null): string {
  if (interval === null) return "candle";
  return CLOSE_ADJECTIVE[interval];
}

/**
 * The adjective form, spelled out rather than built with a suffix.
 *
 * `hour + "ly"` happens to work and `day + "ly"` does not — it produces `dayly`.
 * A suffix rule would be right for one entry and wrong for the other, which is
 * exactly the kind of near-miss this module exists to stop shipping.
 */
const CLOSE_ADJECTIVE: Readonly<Record<SeriesInterval, string>> = {
  day: "daily",
  hour: "hourly",
};

/**
 * How much time `candles` closes cover, in days.
 *
 * Rounded to two decimals and never given a unit other than days, because this
 * answers "how long was the position exposed" and days is the scale a reader
 * thinks in. A fractional answer is left fractional rather than rounded up: an
 * overstated window is the error that flatters a position.
 */
/**
 * How much time `candles` closes cover.
 *
 * Days is the scale a reader thinks in, so that is the default. But a span under
 * a day reads badly as a fraction — `0.63 days` for fifteen hours — so an hourly
 * series under 24 hours is rendered in hours instead. Both branches describe the
 * same quantity; only the unit changes, and it changes where the number stops
 * being readable.
 *
 * Never rounded up: an overstated window is the error that flatters a position.
 */
export function windowSpanLabel(candles: number, interval: SeriesInterval | null): string {
  if (interval === null) return candleCountLabel(candles, null);

  const days = spanDays(candles, interval);
  if (interval === "hour" && days < 1) {
    const hours = candles;
    return `${formatCount(hours)} ${hours === 1 ? "hour" : "hours"}`;
  }

  const rendered = Number.isInteger(days) ? String(days) : trimZeros(days.toFixed(2));
  return `${rendered} ${days === 1 ? "day" : "days"}`;
}

/**
 * `12.50` -> `12.5`, and `1.75` stays `1.75`.
 *
 * Trailing zeros are noise in a label that is already an approximation, and a
 * fixed two decimals would render a clean `30` as `30.00` if the integer branch
 * above were ever removed.
 */
function trimZeros(text: string): string {
  return text.replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * A count with `en-US` separators and no thousands ambiguity.
 *
 * `720` and `1,000` read differently at a glance, which is the point: the whole
 * failure this module exists to prevent is a reader mistaking a large hourly
 * count for a large number of days.
 */
function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}
