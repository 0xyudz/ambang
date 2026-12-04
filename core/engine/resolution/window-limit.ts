/**
 * How long a Resolution Gap window can be, and why it is capped.
 *
 * ## Two independent ceilings, and the lower one wins
 *
 * **The clamp.** `lookbackDays` counts candles and is clamped to `[7, 730]`
 * (`config/config.json`). An `N`-day window needs `24N - 23` hourly candles, so
 * `24N - 23 <= 730` gives `N <= 31`. Measured: a 41-day window asks for 984
 * hourly candles and throws `ClampError: lookbackDays must be within [7, 730],
 * got 984`.
 *
 * **The API.** `ohlcv/hour?limit=1000` returns exactly 1000 rows for all three
 * tracked pools — 41.7 days — and there is no second page. Measured live.
 *
 * The clamp binds first, at 31 days.
 *
 * ## Why the window is shortened rather than refused
 *
 * An earlier version refused any window past the ceiling, on the grounds that
 * shortening would answer a question about a different window than the card asked.
 * That is true, and it made the feature dead: the product's **default** position is
 * a 90-day window, so the panel said "not measured" on the page every reader
 * arrives at first.
 *
 * The resolution of that contradiction is that the panel is a **separate
 * measurement**, not a correction of the card. It measures one position — this
 * pool, this width, this size — at two resolutions over the longest window the
 * hourly series supports, and it prints that span. A reader is told which window
 * was compared, so a shorter one is visible rather than implied. What must never
 * happen is a panel that silently compares 31 days while the card above it shows
 * 90; `shortened` is what makes that impossible to do by accident.
 *
 * ## Why this is a module and not a `Math.min` at the call site
 *
 * The cap is a consequence of constants in two other files. A bare `Math.min(31, …)`
 * at a call site would look like a tuning knob; here it is derived from the clamp
 * it actually comes from, so raising the clamp raises this automatically and the
 * two cannot drift apart.
 */
import { candleSeconds } from "../interval.js";
import type { AmbangConfig } from "../../types/config.js";
import type { ResolutionUnavailable } from "../../types/resolution-gap.js";

/** The most hourly closes the API returns in one page. Measured, not configured. */
export const HOURLY_SERIES_ROW_CAP = 1_000;

/**
 * The longest daily window that still leaves room for an hourly arm.
 *
 * Both ceilings are converted to a day count and the smaller is taken. The
 * `- (HOURS_PER_DAY - 1)` term is the 23 hours the hourly arm gives up: it starts
 * at the entry, which is the close of the daily window's first candle, so it never
 * covers that first day.
 */
export function maxResolutionWindowDays(config: AmbangConfig): number {
  const hoursPerDay = candleSeconds("day") / candleSeconds("hour");
  const byClamp = Math.floor((config.clamps.lookbackDays.max + (hoursPerDay - 1)) / hoursPerDay);
  const byApi = Math.floor(HOURLY_SERIES_ROW_CAP / hoursPerDay);

  return Math.min(byClamp, byApi);
}

/** A window to compare, and whether it had to be cut short. */
export type ResolutionWindow =
  | {
      readonly kind: "ok";
      readonly days: number;
      /** The window the card asked for. Equal to `days` when nothing was cut. */
      readonly requestedDays: number;
      /** True when `days < requestedDays`, so the copy can say so out loud. */
      readonly shortened: boolean;
    }
  | { readonly kind: "unavailable"; readonly reason: ResolutionUnavailable };

/**
 * The window to compare.
 *
 * A request inside the cap is used as asked. A longer one is cut to the cap and
 * flagged, never quietly: the panel names the span it compared, so a reader can
 * see that it is shorter than the card above it.
 */
export function resolutionWindow(requestedDays: number, config: AmbangConfig): ResolutionWindow {
  if (!Number.isInteger(requestedDays) || requestedDays < 2) {
    return { kind: "unavailable", reason: "window-too-short" };
  }

  const max = maxResolutionWindowDays(config);
  const days = Math.min(requestedDays, max);

  // A cap below two days cannot hold a comparison at all, which can only happen
  // with a hand-edited config. Saying so is better than an hourly arm of one close.
  if (days < 2) return { kind: "unavailable", reason: "window-too-short" };

  return { kind: "ok", days, requestedDays, shortened: days < requestedDays };
}
