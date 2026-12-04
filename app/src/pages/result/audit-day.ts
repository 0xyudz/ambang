/**
 * Which day the fee audit asks about.
 *
 * ## Why one day, and which one
 *
 * The daily model charges `fractionInRange` from **one close per day**, so a day is
 * the natural unit of "did the model see the volume that was actually there?". The
 * tape endpoint pages 300 trades at a time and one Orca day needs more pages than a
 * run's quota allows, so a whole 30- or 90-day window of trades is out of reach.
 *
 * The day is the **newest candle in the snapshot the run used**, not a date from the
 * URL. Two reasons:
 *
 *   - The tape records the day whose candle it compares against, and `npm run tape`
 *     looks that candle up in the snapshots. The newest candle is therefore the day
 *     a recording most plausibly covers.
 *   - It is derived from the file the run actually read, so a link cannot point the
 *     audit at a day that is not in the run's own window.
 *
 * When no tape exists for that day, the panel says so. It does not fall back to an
 * older day: a tape from a different day would compare the position against prices
 * the run never saw.
 */
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * `YYYY-MM-DD` (UTC) of the newest candle, or `null` for an empty series.
 *
 * Candle timestamps label the **start** of their bucket, so the label is the day
 * the candle opened, which is the day the tape's `from`/`to` window covered.
 */
export function newestCandleDay(snapshot: Snapshot): string | null {
  const newest = snapshot.series.day[snapshot.series.day.length - 1];
  if (newest === undefined) return null;

  return new Date(newest[0] * 1000).toISOString().slice(0, 10);
}
