/**
 * Two small boundary helpers: picking the window, and reading the reserve.
 *
 * Both exist to keep a decision in one place rather than inline in `simulate`.
 * The window decision in particular is a claim about what the user asked for,
 * and a claim deserves a name.
 */
import type { Candle } from "../types/candle.js";
import { readReserve } from "./reserve.js";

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
 * Kept for the callers that only need a number, and defined as a thin wrapper over
 * `readReserve` so there is exactly one answer to "what does this string mean".
 * A caller that has to *explain* a missing reserve should use `readReserve` and
 * print `RESERVE_CLAIM`, because this function's `0` cannot distinguish a measured
 * zero from an unreadable field — and that distinction is what the engine's own
 * guard depends on.
 */
export function parseReserve(raw: string): number {
  const reading = readReserve(raw);
  return reading.kind === "measured" ? reading.usd : 0;
}
