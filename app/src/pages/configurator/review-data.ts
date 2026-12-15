/**
 * The review data a reader sees before pressing Run: what they typed, what it would
 * have meant, and what is assumed.
 *
 * ## Why the sections are values rather than JSX
 *
 * The four review sections each have a heading and an argument for sitting where they
 * do, and the configure step has to fit them inside the function-size budget. Building
 * the sections as data here means the component that renders them is a loop, and the
 * ordering argument lives in one list a reader can check.
 *
 * ## Why this module holds no formula
 *
 * Every number below comes from a function that already existed: `paramProvenance` reads
 * the form's own draft, `previewBounds` and `widthContext` are the configurator's, and
 * `historicalObservations` composes them. Nothing here recomputes a fee, an IL figure or
 * a net outcome — the configure step must not be able to promise a number the result
 * card then contradicts.
 *
 * ## Why the subject form exists beside the snapshot form
 *
 * The sizing screen now serves a live CoinGecko series as well as a committed file, and the two
 * differ in the words and in the resolution of their candles — not in what the review computes.
 * `reviewDataOf` takes the series and its vocabulary; `reviewData` is the committed path's
 * two-argument form, kept because every test of this module names a snapshot and because the
 * committed path must not change behaviour when a second source appears.
 */
import { historicalObservations } from "./historical-observations.js";
import { modelAssumptions } from "./model-assumptions.js";
import { paramProvenance } from "./param-provenance.js";
import { previewBounds } from "./bounds-preview.js";
import { widthContext } from "./width-context.js";
import { lookbackOf, widthPctOf } from "./form-window.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { Observation } from "./historical-observations.js";
import type { ProvenanceRow } from "./param-provenance.js";
import type { BoundsPreviewResult } from "./bounds-preview.js";
import type { SeriesWords, SizingSubject } from "./sizing-subject.js";
import type { SimulationParamsState } from "./useSimulationParams.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { SeriesInterval } from "../../../../core/types/series-interval.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/** Everything the review half of the screen shows, resolved once per render. */
export type ReviewData = {
  /** Where each configured number came from, in the order the form shows them. */
  readonly provenance: readonly ProvenanceRow[];
  /** The assumptions that are in no field, because they are the product's. */
  readonly assumptions: readonly ProvenanceRow[];
  /** What the candles say about the window this configuration describes. */
  readonly observations: readonly Observation[];
  /** The absolute bounds the engine would compute, or the reason it cannot. */
  readonly bounds: BoundsPreviewResult;
};

/** The review over a subject: a committed snapshot or a live series, described by its own words. */
export function reviewDataOf(
  form: SimulationParamsState,
  subject: SizingSubject,
): ReviewData {
  return reviewDataOfSeries(form, subject.candles, subject.interval, subject.words);
}

/** The committed path's own entry point, unchanged in shape for every existing caller. */
export function reviewData(
  form: SimulationParamsState,
  snapshot: Snapshot,
): ReviewData {
  return reviewDataOfSeries(form, snapshot.series.day, "day", COMMITTED_WORDS);
}

function reviewDataOfSeries(
  form: SimulationParamsState,
  candles: readonly Candle[],
  interval: SeriesInterval | null,
  words: SeriesWords,
): ReviewData {
  const widthPct = widthPctOf(form);
  const lookbackDays = lookbackOf(form);

  return {
    provenance: paramProvenance(form, words),
    assumptions: modelAssumptions(),
    observations: historicalObservations({
      candles,
      lookbackDays,
      inRange: widthContext(candles, widthPct, lookbackDays),
      interval,
      words,
    }),
    bounds: previewBounds(candles, widthPct, lookbackDays, words),
  };
}
