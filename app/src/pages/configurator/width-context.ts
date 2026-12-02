/**
 * The one line of context under the width slider.
 *
 * The contract asks for a live sentence such as "a ±10% width covers 68% of the
 * last 90 days inside the bounds", computed from the snapshot rather than
 * estimated. The rule it must not break is the one in the "Do not" section: if
 * the figure cannot be computed, omit the line rather than approximate it.
 *
 * So this returns `null` in every case where a percentage would be a guess, and
 * the caller renders nothing. It never returns `0` for "no data", because `0%`
 * is a real and very different claim.
 *
 * The number is the mean fraction of each candle's price span that lay inside the
 * bounds — the same `fractionInRangeSeries` the result page reports as time in
 * range. It is an approximation of *time*, and the sentence says "days" because a
 * daily candle cannot support a finer claim. The approximation itself is
 * documented in `core/engine/range/fraction-in-range.ts` and is repeated on the
 * methodology page; the line here is deliberately short, because it sits under a
 * slider.
 */
import { fractionInRangeSeries } from "../../../../core/engine/range/fraction-in-range.js";
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import { isUsableWindow } from "./bounds-preview.js";
import type { Bounds } from "../../../../core/engine/range/bounds.js";
import type { Candle } from "../../../../core/types/candle.js";

export type WidthContext = {
  readonly fractionInRange: number;
  readonly days: number;
};

/** The window the slider describes, or `null` when the request cannot be answered. */
export function widthContext(
  candles: readonly Candle[],
  widthPct: number,
  lookbackDays: number,
): WidthContext | null {
  if (!isAnswerable(candles, widthPct, lookbackDays)) return null;

  const window = candles.slice(candles.length - lookbackDays);
  const entryPrice = window[0]![4];
  const bounds = entryPrice > 0 ? safeBounds(entryPrice, widthPct) : null;
  if (bounds === null) return null;

  return measure(window, bounds);
}

/**
 * Each condition is a separate clause because a chain of `&&` inside an `if` is
 * one more branch in a function that already has several, and the list reads as
 * the preconditions it is.
 */
function isAnswerable(
  candles: readonly Candle[],
  widthPct: number,
  lookbackDays: number,
): boolean {
  if (!isUsableWindow(candles, lookbackDays)) return false;
  return Number.isFinite(widthPct) && widthPct > 0;
}

function measure(window: readonly Candle[], bounds: Bounds): WidthContext | null {
  const fraction = fractionInRangeSeries(window, bounds);
  if (fraction === null || !Number.isFinite(fraction)) return null;
  return { fractionInRange: fraction, days: window.length };
}

/**
 * A width the engine refuses has no range to describe. The slider already reports
 * the width itself as invalid; a second error here would be noise, so the line is
 * omitted instead.
 */
function safeBounds(entryPrice: number, widthPct: number): Bounds | null {
  try {
    return computeBounds(entryPrice, widthPct);
  } catch {
    return null;
  }
}
