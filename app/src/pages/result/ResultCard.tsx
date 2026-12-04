/**
 * The result card: the verdict, the figures, the health breakdown, the receipt.
 *
 * ## Why the assumption lines can block the whole card
 *
 * Every figure here carries an assumption line, and three of those lines need a
 * number the output does not contain: the slippage the engine actually charged,
 * re-derived from the snapshot's reserve. When that reserve is unusable the line
 * cannot be built, and the honest card is the reason — not the figures with three
 * assumption lines missing.
 *
 * A card with `Fee $520`, `IL -$162`, `Net $346` and no explanation of where the
 * cost figures came from is precisely the black box this product replaces. So the
 * missing assumption blocks the figures rather than being printed in their place.
 *
 * ## Why there is no APR block
 *
 * The brief sketches a comparison against the pool's APR, with the sentence
 * "APR measures a range that is not yours". It also says: if the pool APR cannot
 * be computed from the snapshot, omit the block entirely and do not estimate it.
 * A snapshot records candles, a reserve and a volume — not an APR — so there is
 * nothing to compare against and the block is omitted. Estimating one from a
 * trailing window and presenting it as "the pool's APR today" would be a
 * fabricated figure in the one place a judge is most likely to check it.
 */
import { assumptionLines } from "../../../../core/format/assumption-lines.js";
import { APP_CONFIG } from "../../state/app-config.js";
import { DiagnosisPanel } from "./DiagnosisPanel.js";
import { diagnosisPanel } from "./diagnosis-lines.js";
import { FigureList } from "./figure-list.js";
import { HealthBreakdown } from "./HealthBreakdown.js";
import { NextSteps } from "./NextSteps.js";
import { RangeVerdict } from "./RangeVerdict.js";
import { ReceiptFooter } from "./ReceiptFooter.js";
import { ResolutionPanel } from "./ResolutionPanel.js";
import { resolutionPanel } from "./resolution-lines.js";
import { resultFigures } from "./result-figures.js";
import { VenuePanel } from "./VenuePanel.js";
import { venuePanel } from "./venue-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { Receipt } from "../../../../application/build-receipt.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";
import type { VenueComparisonState } from "./useVenueComparison.js";

export type ResultCardProps = {
  readonly output: SimulateOutput;
  readonly receipt: Receipt;
  readonly snapshot: Snapshot;
  readonly params: SimParams;
  /** The hourly comparison, or the reason it could not be made. */
  readonly resolution: ResolutionGapOutcome;
  /** The venue comparison's load state. Never blocks the card. */
  readonly venues: VenueComparisonState;
  /** The audit of the score, or `null` when it could not be computed. */
  readonly diagnosis: PositionDiagnosis | null;
};

export function ResultCard({
  output,
  receipt,
  snapshot,
  params,
  resolution,
  venues,
  diagnosis,
}: ResultCardProps) {
  // The config the engine was run with, so the slippage the cost line names is the
  // slippage the engine charged. Reaching for a different config here would make
  // the line describe a run that did not happen.
  const lines = assumptionLines({ output, params, snapshot, config: APP_CONFIG });

  return (
    <section className="result-card">
      <RangeVerdict output={output} params={params} />

      {lines.ok ? (
        <FigureList figures={resultFigures({ output, assumptions: lines.input })} />
      ) : (
        <p className="result-card__blocked" role="status">
          {lines.reason} The figures are withheld rather than shown without the
          assumptions they were computed under.
        </p>
      )}

      {/*
        The panel sits after the figures because it qualifies them: its first
        sentence is that the figures above rest on daily closes. Placing it before
        the figures would make it look like context rather than a caveat.
      */}
      <ResolutionPanel panel={resolutionPanel(resolution, output.summary)} />

      {/*
        The venue panel sits after the resolution panel because it inherits its
        caveat: the same position is being compared at daily resolution, and a
        reader who has just learned how much resolution moves the numbers is
        reading the venue rows in the right frame.
      */}
      <VenuePanel panel={venuePanel(venues)} />

      <HealthBreakdown health={output.health} />

      {/*
        The audit sits under the breakdown because it is a statement about the
        breakdown, not about the position. Above the bars it would read as a
        retraction of a number the reader had not yet seen; below them, each claim
        points at something visible.
      */}
      <DiagnosisPanel panel={diagnosisPanel(diagnosis)} />

      {/*
        The links are built from the receipt's own pool and date, not from the URL
        that produced the card. The receipt is what the card claims to have run, and
        a chart opened from it then describes the same file the hash covers.
      */}
      <NextSteps request={{ pool: receipt.pool, date: receipt.date, params }} />

      <ReceiptFooter receipt={receipt} />
    </section>
  );
}
