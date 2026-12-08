/**
 * The two numbers the form's typed fields mean, read the way every preview reads them.
 *
 * ## Why these are functions and not reads at each call site
 *
 * Three places on the configure step ask the same question — "what window does this
 * form describe?" — the width note, the bounds preview and the historical observations.
 * Each of them used to read `Number(field.raw)` inline, which is four chances to forget
 * that an empty field is `Number("") === 0` rather than "no window", and that a
 * non-numeric field is `NaN` rather than a number. Reading it once means the preview and
 * the observations cannot describe two different windows.
 *
 * ## Why an empty field is not a zero
 *
 * `Number("")` is `0`. Passed through as-is, an empty width becomes a 0% half-width and an
 * empty lookback becomes a zero-day window, and both are *legal-looking numbers*: the
 * bounds preview then refuses the width with "a 0% half-width has no valid range" and the
 * window silently becomes `slice(length - 0)`, which is the whole series. Neither is what
 * the reader asked for. An empty field is an unfinished form, so it reads as `NaN` — which
 * every downstream consumer already refuses with a sentence about the value it was given.
 *
 * ## Why an unusable lookback becomes infinity
 *
 * `previewBounds` and `isUsableWindow` both refuse a non-integer or non-positive window
 * with a sentence. An infinite lookback reaches that refusal without a second branch here:
 * `lookbackDays <= candles.length` is false for infinity, so the reason is printed and no
 * preview is drawn. Returning `0` instead would be worse — `slice(length - 0)` is the
 * whole array, and the caller would then be describing a window nobody chose.
 */
import type { SimulationParamsState } from "./useSimulationParams.js";

/**
 * A typed field as a number, or `NaN` when it holds nothing that is a number.
 *
 * The `trim()` is load-bearing: a field holding only spaces is empty to the reader and
 * `Number(" ")` is `0`, so without it a space bar would become a zero.
 */
function numberOrNaN(raw: string): number {
  const trimmed = raw.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

/** The typed half-width, or `NaN` when the field holds something that is not a number. */
export function widthPctOf(form: SimulationParamsState): number {
  return numberOrNaN(form.fields.widthPct.raw);
}

/** The typed lookback, or a window the snapshot certainly cannot fill. */
export function lookbackOf(form: SimulationParamsState): number {
  const parsed = numberOrNaN(form.fields.lookbackDays.raw);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}
