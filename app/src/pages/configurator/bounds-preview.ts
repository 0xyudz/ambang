/**
 * The absolute bounds this configuration will produce, before the user commits.
 *
 * ## Why the preview is centred on the entry price, not on spot
 *
 * The session contract draws the preview as `spot $72.38 -> bounds $65.14–$79.62`.
 * The engine does not do that: `simulate` centres the range on `candles[0].close`
 * of the lookback window, because the question is "given that I enter *here*, is
 * this range right?" and a range that does not contain its own entry price cannot
 * answer it. On the committed Raydium snapshot, a spot-centred ±10% range would
 * not even contain the entry price.
 *
 * A preview that showed different bounds from the ones the simulation uses would
 * be the single most damaging bug this screen could have: it would teach the user
 * a number the result page then contradicts. So the preview calls the same
 * `computeBounds` with the same entry price, and reports spot separately with the
 * distance between them.
 *
 * ## Why the offsets are measured, not echoed
 *
 * The percentages under the bounds are recomputed from the bounds themselves, not
 * printed back from the requested width. They should match the width to the last
 * digit; if they ever do not, the arithmetic is wrong and the screen shows it
 * instead of hiding it.
 */
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Bounds } from "../../../../core/engine/range/bounds.js";
import type { AmbangConfig, Clamp } from "../../../../core/types/config.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesWords } from "./sizing-subject.js";

/**
 * The widest half-width the engine can actually build a range from.
 *
 * `config.json` allows `widthPct` up to 100, and `computeBounds` refuses exactly
 * 100 because a 100% half-width puts the lower bound at zero — which is not a
 * price. The config bound and the engine bound therefore disagree at the single
 * point 100, and that disagreement reached the browser as a white screen: the
 * slider offered 100, the clamp accepted it, and `previewBounds` threw during
 * render.
 *
 * The form's legal range is the intersection, so the control never offers a value
 * the engine refuses. The judge lab's cost search keeps its own `1..100` range and
 * counts the one skipped width, because that hole is documented and load-bearing;
 * this bound is about what a user may type, not about what a search explores.
 */
export const MAX_SIMULATABLE_WIDTH_PCT = 99;

/** The width range a form may offer: the configured clamp, minus the refused edge. */
export function simulatableWidthBounds(config: AmbangConfig): Clamp {
  const { min, max } = config.clamps.widthPct;
  return { min, max: Math.min(max, MAX_SIMULATABLE_WIDTH_PCT) };
}

export type BoundsPreviewResult =
  | {
      readonly ok: true;
      /** Last close in the whole series. What the pool trades at now. */
      readonly spot: number;
      /** First close of the lookback window. The range is centred here. */
      readonly entryPrice: number;
      readonly bounds: Bounds;
      /** Realised offset of each bound from the entry price, in percentage points. */
      readonly lowerOffsetPct: number;
      readonly upperOffsetPct: number;
      /** Entry price against spot, in percentage points. Negative means the price fell. */
      readonly spotVsEntryPct: number;
      /**
       * The lowest low and highest high inside the window.
       *
       * ## Why the envelope travels with the preview
       *
       * The screen draws the range as a bar with the two bounds and the spot on it, and a bar
       * needs an axis. The window's own envelope is the only axis that means anything here: it is
       * where price actually went, so a reader can see at a glance whether the bounds sit inside
       * the trading range or outside it. Computing it separately in the view would slice the
       * window a second time and could disagree with the window these bounds were centred on.
       */
      readonly windowLow: number;
      readonly windowHigh: number;
    }
  | { readonly ok: false; readonly reason: string };

/**
 * Whether a window request can be answered at all.
 *
 * `lookbackDays = 0` is the case that matters: `slice(length - 0)` is an *empty*
 * array, so the naive code reads `window[0]` and throws on `undefined` — a crash
 * where the honest answer is "no". A fractional lookback is refused for the same
 * reason `slice` would silently truncate it: 30.5 days is not a window this data
 * can describe.
 */
export function isUsableWindow(candles: readonly Candle[], lookbackDays: number): boolean {
  if (candles.length === 0) return false;
  if (!Number.isInteger(lookbackDays) || lookbackDays < 1) return false;
  return lookbackDays <= candles.length;
}

/**
 * `lookbackDays` selects the window first, exactly as `sliceWindow` does, so the
 * entry price is the same price the engine will use. A window longer than the
 * series is a reason, not a silent shortening: answering about a different window
 * would produce a confident number to a question nobody asked.
 *
 * A width the engine refuses is a reason too, not a throw. The caller is a render
 * path: a range of 100% is a legitimate thing for a user to type, and a preview
 * that crashed the page over it would be worse than one that says why it cannot
 * draw a range. The form's own clamp rejects it before it reaches here; this is
 * the second line of defence, and it is the one that keeps the page mounted.
 */
export function previewBounds(
  candles: readonly Candle[],
  widthPct: number,
  lookbackDays: number,
  words: SeriesWords = COMMITTED_WORDS,
): BoundsPreviewResult {
  const refusal = windowRefusal(candles, lookbackDays, words);
  if (refusal !== null) return { ok: false, reason: refusal };

  const window = candles.slice(candles.length - lookbackDays);
  const entryPrice = window[0]![4];
  const spot = candles[candles.length - 1]![4];

  if (!(entryPrice > 0) || !(spot > 0)) {
    return { ok: false, reason: `A close price in this ${words.series} is zero or negative.` };
  }

  const bounds = safeBounds(entryPrice, widthPct);
  if (bounds === null) return { ok: false, reason: unusableWidthReason(widthPct) };

  const { low, high } = envelopeOf(window);

  return {
    ok: true,
    spot,
    entryPrice,
    bounds,
    lowerOffsetPct: (bounds.lower / entryPrice - 1) * 100,
    upperOffsetPct: (bounds.upper / entryPrice - 1) * 100,
    spotVsEntryPct: (spot / entryPrice - 1) * 100,
    windowLow: low,
    windowHigh: high,
  };
}

/**
 * Why this window cannot be read at all, or `null` when it can.
 *
 * Extracted so the two refusals are one expression in `previewBounds` rather than two returns
 * between which the rest of the function has to be indented — and so the sentence about the
 * lookback is built in one place, from the same words every other refusal uses.
 */
function windowRefusal(
  candles: readonly Candle[],
  lookbackDays: number,
  words: SeriesWords,
): string | null {
  if (candles.length === 0) {
    return `The ${words.series} has no candles, so there is no price to centre on.`;
  }
  if (isUsableWindow(candles, lookbackDays)) return null;

  return (
    `A ${lookbackDays}-${words.unit} lookback needs ${lookbackDays} candles and this ` +
    `${words.series} has ${candles.length}. Choose a shorter lookback.`
  );
}

/**
 * The window's own extremes, in one pass.
 *
 * A spread into `Math.min`/`Math.max` would be shorter and would throw `RangeError` on a series
 * long enough to exceed the engine's argument limit — a crash on the biggest snapshot rather than
 * the smallest, which is the direction that reaches production. `historical-observations.ts` has
 * the same helper for the same reason; the two are deliberately separate because one describes the
 * window as a fact and this one describes it as the axis of a drawing.
 */
function envelopeOf(window: readonly Candle[]): { readonly low: number; readonly high: number } {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;

  for (const [, , candleHigh, candleLow] of window) {
    if (candleLow < low) low = candleLow;
    if (candleHigh > high) high = candleHigh;
  }

  return { low, high };
}

function unusableWidthReason(widthPct: number): string {
  return (
    `A ${widthPct}% half-width has no valid range: the lower bound would be zero or below. ` +
    `The widest usable width is ${MAX_SIMULATABLE_WIDTH_PCT}%.`
  );
}

/** `null` for a width `computeBounds` refuses, so the caller can state a reason. */
function safeBounds(entryPrice: number, widthPct: number): Bounds | null {
  try {
    return computeBounds(entryPrice, widthPct);
  } catch {
    return null;
  }
}

/**
 * The lookbacks offered as presets, and whether the snapshot can fill them.
 *
 * A preset longer than the available history is disabled with its reason visible
 * rather than hidden: the depth ceiling is a measured fact about Solana pools
 * (625 days at the deepest found, 183 on a deep SOL/USDC pool), and a user who
 * cannot see it will assume the product is broken instead of the data being thin.
 */
export type LookbackOption = {
  readonly days: number;
  readonly available: boolean;
  readonly reason: string | null;
};

export const LOOKBACK_PRESETS = [30, 90, 180, 365] as const;

/**
 * The four presets, with the reason each unavailable one gives.
 *
 * ## Why the words are a parameter
 *
 * The reason used to read "This snapshot holds 215 days." — true for every series this screen could
 * read when it was written, and false the moment a live response carrying hourly candles reached
 * it. A preset of 30 against fifteen hourly closes is unavailable, and calling that "15 days" would
 * overstate the history by 24x. The caller passes the vocabulary its own series implies, and the
 * committed path keeps the sentence it has always printed.
 */
export function lookbackOptions(
  availableDays: number,
  words: SeriesWords = COMMITTED_WORDS,
): readonly LookbackOption[] {
  return LOOKBACK_PRESETS.map((days) => {
    if (days <= availableDays) return { days, available: true, reason: null };
    return {
      days,
      available: false,
      reason: `This ${words.series} holds ${availableDays} ${availableDays === 1 ? words.unit : words.units}.`,
    };
  });
}
