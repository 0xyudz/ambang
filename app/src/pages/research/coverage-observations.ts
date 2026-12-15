/**
 * How much of the requested window the response actually covered.
 *
 * ## Why coverage is three answers and not two
 *
 * A coverage percentage needs a denominator. Two of the three ranges have one — 12h and 24h
 * name a number of hours — but "All available" does not: there is no figure the range asked
 * for, so dividing by an invented 48 would report a shortfall the reader never requested.
 *
 * So there are three cases, and only two of them produce a percentage:
 *
 *   - **no window at all** — nothing came back, or every candle fell outside the range. This
 *     is *not* `0%`: `0%` is a measurement ("I looked and found nothing") and this is an
 *     absence of anything to measure.
 *   - **a numeric range** — the observed hours against the hours asked for.
 *   - **all available** — the observed hours, with no denominator, stated as a count.
 *
 * ## Why the tone is not "partial" for a range that filled itself
 *
 * `coverageTone` only calls a window partial when it is measured against a *number*. A
 * response that returned everything it had has covered its own window completely, and
 * colouring it as a shortfall would report a deficiency the data does not have.
 */
import type { TimeRange } from "./useHistoricalMarketData.js";

/** Whether a coverage figure is complete, partial, or neither. */
export type CoverageTone = "complete" | "partial" | undefined;

/** The sentence beside "Coverage of requested range". */
export function coverageSentence(
  hours: number | null,
  range: TimeRange,
  totalCandles: number | null,
): string {
  if (hours === null) return missingWindowSentence(totalCandles);
  if (range.hours === null) return allAvailableSentence(hours, totalCandles);

  const pct = Math.round((Math.min(hours, range.hours) / range.hours) * 100);
  return `${String(hours)} of ~${String(range.hours)} hours (${String(pct)}%)`;
}

/** Nothing to measure: either the source returned nothing, or the range excluded it all. */
function missingWindowSentence(totalCandles: number | null): string {
  if (totalCandles === null) {
    return "Not measurable — the bridge returned no candles for this pool.";
  }
  return "Not measurable — every returned candle fell outside this range.";
}

/** The whole returned window: a count with no denominator, because the range has none. */
function allAvailableSentence(hours: number, totalCandles: number | null): string {
  const candles = totalCandles ?? hours;
  return `${String(hours)} ${plural(hours, "hour")} observed across all ${String(
    candles,
  )} returned ${plural(candles, "candle")}.`;
}

/** The tone of the coverage figure: complete only when a numeric range was actually filled. */
export function coverageTone(hours: number | null, range: TimeRange): CoverageTone {
  if (hours === null) return undefined;
  if (range.hours === null) return undefined;
  return hours >= range.hours ? "complete" : "partial";
}

/**
 * The completeness row's value.
 *
 * The bridge's own reason is folded in rather than rendered as a separate row, so the value
 * is never blank and the caveat stays attached to the field it qualifies. A blank `<dd>` in a
 * coverage panel reads as "nothing to report", which is the opposite of what it means.
 */
export function completenessValue(status: string, reason: string | null): string {
  if (status === "") return "Not reported by the bridge.";
  if (reason === null) return status;
  return `${status} — ${reason}`;
}

/** A count with its noun, agreeing in number. */
export function plural(count: number, noun: string): string {
  return count === 1 ? noun : `${noun}s`;
}
