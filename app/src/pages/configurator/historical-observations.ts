/**
 * What the committed candles say about the window this position would be tested on.
 *
 * ## Why these are computed before the run rather than after
 *
 * The reader is choosing a range, and the choice is only informed if they can see the
 * prices it would have contained. All six facts below come from the snapshot and the
 * proposed parameters — none needs the engine — so they can be shown while the width
 * slider is still moving. That is the difference between configuring a position and
 * guessing at one.
 *
 * ## Why the in-range share is not computed here
 *
 * `widthContext` already owns it, using `fractionInRangeSeries` — the same function the
 * result card reports as time in range. A second implementation here would let the
 * configure step promise a share the result then contradicts, which is the single most
 * damaging bug this screen could have. So the share is passed in.
 *
 * ## Why every fact is a string or a reason
 *
 * A window with no candles, a lookback longer than the history, and a width the engine
 * refuses are three different absences with three different fixes. `MissingValue`
 * carries the sentence, so a fact is never rendered as `0` or as a bare dash.
 */
import { formatUsdPrice } from "../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import {
  candleCountLabel,
  closeCountLabel,
  intervalAdjective,
  windowSpanLabel,
} from "../../../../core/format/window-span.js";
import { missing } from "../../../../core/format/usd.js";
import { detectInterval } from "../../../../core/engine/detect-interval.js";
import { isUsableWindow } from "./bounds-preview.js";
import type { MissingValue } from "../../../../core/format/usd.js";
import type { WidthContext } from "./width-context.js";
import type { SeriesWords } from "./sizing-subject.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesInterval } from "../../../../core/types/series-interval.js";

export type Observation = {
  readonly id: string;
  readonly label: string;
  readonly value: string | MissingValue;
  /** What the figure is a claim about, in one clause. */
  readonly note: string;
};

export type ObservationInput = {
  readonly candles: readonly Candle[];
  readonly lookbackDays: number;
  /** The share of the window inside the proposed bounds, or `null` if it cannot be measured. */
  readonly inRange: WidthContext | null;
  /**
   * The resolution of `candles`, measured by the caller.
   *
   * Passed in rather than re-measured here because the *wording* needs it as well as the value: a
   * window of fifteen hourly closes is "15 hours", and a sentence that called it "15 days" would
   * overstate the exposure by 24x. `null` means the series was too short to have a gap, and every
   * sentence then falls back to `candle`, which is true at any resolution.
   */
  readonly interval: SeriesInterval | null;
  /** The vocabulary the sentences use: the noun for the source and the clause about the last close. */
  readonly words: SeriesWords;
};

/** The window the run would use, or `null` when the request cannot be answered. */
function windowOf(candles: readonly Candle[], lookbackDays: number): readonly Candle[] | null {
  if (!isUsableWindow(candles, lookbackDays)) return null;
  return candles.slice(candles.length - lookbackDays);
}

/**
 * The subject of the window fact: "the replay" on a committed file, "the window" on a live series.
 *
 * A replay is what a run does, and a live reading is never run — the screen says so above this
 * table. Naming a replay in the note under a withheld run is the same claim the chart card's
 * heading made, one table lower.
 */
function windowSubject(words: SeriesWords): string {
  return words.source === "live" ? "window" : "replay";
}

function spanFact(
  window: readonly Candle[] | null,
  input: ObservationInput,
): Observation {
  const subject = windowSubject(input.words);

  if (window === null) {
    return {
      id: "span",
      label: "Window",
      value: missing(
        `This ${input.words.series} holds ${closeCountLabel(input.candles.length, input.interval)}, ` +
          "which cannot fill the lookback.",
      ),
      note: `How much time the ${subject} would cover.`,
    };
  }

  return {
    id: "span",
    label: "Window",
    value: windowSpanLabel(window.length, detectInterval(window)),
    note: `How much time the ${subject} would cover, counted back from the newest close.`,
  };
}

function entryFact(window: readonly Candle[] | null): Observation {
  const first = window?.[0];
  if (first === undefined) {
    return {
      id: "entry",
      label: "Entry price",
      value: missing("No window, so there is no first close to enter at."),
      note: "The price the range would be centred on.",
    };
  }

  return {
    id: "entry",
    label: "Entry price",
    value: formatUsdPrice(first[4]),
    note: "The first close of the window. The range is centred here, not on spot.",
  };
}

function spotFact(window: readonly Candle[] | null, input: ObservationInput): Observation {
  const last = window?.at(-1);
  if (last === undefined) {
    return {
      id: "spot",
      label: "Last close",
      value: missing("No window, so there is no close to report."),
      note: "The last price the replay would see.",
    };
  }

  return {
    id: "spot",
    label: "Last close",
    value: formatUsdPrice(last[4]),
    note: input.words.spotNote,
  };
}

/** The window's own trading envelope, which is what the bounds have to sit inside. */
function envelopeFact(window: readonly Candle[] | null): Observation {
  if (window === null || window.length === 0) {
    return {
      id: "envelope",
      label: "Window low / high",
      value: missing("No window, so there is no trading range to report."),
      note: "The lowest low and highest high inside the window.",
    };
  }

  const { low, high } = envelopeOf(window);

  return {
    id: "envelope",
    label: "Window low / high",
    value: `${formatUsdPrice(low)} – ${formatUsdPrice(high)}`,
    note: "The lowest low and highest high inside the window. Every bound is a guess about where price stays.",
  };
}

/**
 * The extremes, in one pass.
 *
 * A spread into `Math.min` would be shorter and would throw `RangeError` on a series
 * long enough to exceed the engine's argument limit — a crash on the biggest snapshot
 * rather than on the smallest, which is the direction that reaches production.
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

/**
 * The one measured outcome the configure step can report.
 *
 * The number is the mean fraction of each candle's price span inside the bounds, which
 * is an approximation of *time* — a daily candle carries a high and a low, not the order
 * they happened in. The note says so, because a share presented as exact would be a
 * measurement the data cannot support.
 */
function inRangeFact(inRange: WidthContext | null, input: ObservationInput): Observation {
  if (inRange === null) {
    return {
      id: "in-range",
      label: "Inside the bounds",
      value: missing("The share of the window inside these bounds cannot be computed."),
      note: `Measured from the ${input.words.series}'s own highs and lows.`,
    };
  }

  return {
    id: "in-range",
    label: "Inside the bounds",
    value:
      `${formatPctPoints(inRange.fractionInRange * 100, 0)} of ` +
      candleCountLabel(inRange.days, input.interval),
    note:
      `Approximated from ${intervalAdjective(input.interval)} highs and lows: a candle records ` +
      "the span price covered, not the order it covered it in.",
  };
}

/** The five historical observations, in the order a reader needs them. */
export function historicalObservations(input: ObservationInput): readonly Observation[] {
  const window = windowOf(input.candles, input.lookbackDays);

  return [
    spanFact(window, input),
    entryFact(window),
    spotFact(window, input),
    envelopeFact(window),
    inRangeFact(input.inRange, input),
  ];
}
