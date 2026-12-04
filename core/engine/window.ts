/**
 * Two small boundary helpers: picking the window, and reading the reserve.
 *
 * Both exist to keep a decision in one place rather than inline in `simulate`.
 * The window decision in particular is a claim about what the user asked for,
 * and a claim deserves a name.
 */
import type { Candle } from "../types/candle.js";

/**
 * The last `lookbackDays` candles, or a throw naming both numbers.
 *
 * Silently shortening the window would answer a question about a different
 * window than the one asked, and the answer would look just as confident. The
 * message carries both counts so the caller can tell a short snapshot from a
 * mistaken request.
 *
 * The message says **candles**, not days. The parameter is a candle count that
 * happens to equal days on a daily series; naming it days made the error message
 * claim a 720-candle hourly request was 720 days long.
 */
export function sliceWindow(candles: readonly Candle[], lookbackDays: number): readonly Candle[] {
  if (candles.length < lookbackDays) {
    throw new RangeError(
      `Requested ${lookbackDays} candles but snapshot has ${candles.length}.`,
    );
  }

  return candles.slice(candles.length - lookbackDays);
}

/**
 * `reserveInUsd` arrives as a raw API string and may be absent or unparseable.
 *
 * `0` is returned rather than a guess. `shareOfPool` turns a zero reserve into a
 * share of `1`, which is arithmetically correct for an empty pool and is a
 * condition the UI surfaces as a warning, not as a good fee.
 */
export function parseReserve(raw: string): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}
