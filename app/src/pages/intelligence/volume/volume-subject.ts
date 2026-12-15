/**
 * The subject sentence under the Volume by Price title, and the band it names.
 *
 * ## Why the band is computed here and not in the page
 *
 * `previewBounds` is the configurator's own preview and calls the same `computeBounds` on the
 * same window the engine calls, so the band this screen shades is the engine's band without a
 * simulation having run. That derivation is three lines of reasoning a reader may want to check
 * against the configurator, so it lives beside the sentence that states it rather than inside
 * the page's render.
 *
 * ## Why the sentence exists at all
 *
 * Two things decide what the reader is looking at and neither is in the URL alone: the day is
 * the snapshot's own newest candle (a link cannot name a day the tape never covered), and the
 * band is either the position the link carried or nothing at all. A reader comparing two visits
 * has to be able to see that neither was theirs to choose.
 */
import type { Bounds } from "../../../../../core/engine/range/bounds.js";
import type { SimParams } from "../../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";
import type { SimulationRequest } from "../../result/result-params.js";
import { previewBounds } from "../../configurator/bounds-preview.js";

/** The engine's own band for this window, or `null` when the window cannot produce one. */
export function bandOf(snapshot: Snapshot, params: SimParams): Bounds | null {
  const preview = previewBounds(snapshot.series.day, params.widthPct, params.lookbackDays);

  return preview.ok ? preview.bounds : null;
}

/**
 * Which day and which band the screen is reading.
 *
 * Both travel in one sentence because they are one subject: the tape's day is the snapshot's
 * newest candle, and the band is the position's own range.
 */
export function subjectLine(
  day: string | null,
  request: SimulationRequest | null,
  band: Bounds | null,
  params: SimParams | null,
): string {
  const origin = originOf(request, band, params);

  if (day === null) return `${origin} This snapshot records no daily candle.`;
  if (params === null || band === null) return `${origin} Reading the newest candle, ${day}.`;

  return (
    `${origin} The band is the engine's own for a ${String(params.widthPct)}% half-width over a ` +
    `${String(params.lookbackDays)}-day window, read from the newest candle, ${day}.`
  );
}

/**
 * What the reader is told about the band, in the three cases there are.
 *
 * ## Why the "could not build it" case is its own sentence
 *
 * A link that carried a position is not a link whose band was drawn. If the window cannot
 * produce one — a lookback longer than the series, a width the engine refuses — the sentence
 * must say so, because the alternative is a page that claims a shaded region is behind bars
 * that have no region behind them. That was the defect this branch fixes: the first two cases
 * were the only ones worded, so an unusable window silently borrowed the second's sentence.
 */
function originOf(
  request: SimulationRequest | null,
  band: Bounds | null,
  params: SimParams | null,
): string {
  if (request === null) return "No position came with this link, so there is no band to shade.";
  if (params === null) {
    return (
      "The position this link carried could not be built for this pool, so there is no band to " +
      "shade."
    );
  }
  if (band === null) {
    return (
      `This position's ${String(params.widthPct)}% half-width over a ` +
      `${String(params.lookbackDays)}-day window could not produce a band for this snapshot, so ` +
      "there is no band to shade."
    );
  }

  return "The band this link carried is shaded behind the bars.";
}
