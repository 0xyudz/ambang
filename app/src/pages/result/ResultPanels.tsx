/**
 * The qualification panels, in the order a reader needs them.
 *
 * ## Why these are separate from the card
 *
 * Each panel exists to qualify a figure the card has already shown, and the order
 * between them is an argument: resolution qualifies the window, venues inherit that
 * caveat, exit dependency covers the risk the series cannot contain, wrapper basis
 * says whether the price those rows rest on is the asset's or one wrapper's, the
 * score audit qualifies the breakdown, trading hours exposes the fee model's
 * assumption, and the fee audit asks whether the fee estimate was right. Keeping
 * that argument in one place means the card itself reads as verdict → figures →
 * qualifications → links → receipt.
 *
 * ## Why the panels are grouped in another module
 *
 * Nine panels do not fit in one render inside the 40-line budget, and compressing the
 * reasons each sits where it does would delete the argument this file exists to make.
 * `ResultPanelGroups` holds the two groups and the reasoning inside them; this module
 * owns the sequence between the groups and the single way out at the end.
 *
 * ## Why the order is not configurable
 *
 * A caller that could reorder the groups could break those claims without touching a
 * comment, so the order is fixed here and nowhere else.
 */
import { ScorePanels, SeriesPanels } from "./ResultPanelGroups.js";
import { VenueLinkPanelView } from "./VenueLinkPanel.js";
import { venueLinkPanel } from "./venue-link-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { HourProfileOutcome } from "../../../../core/types/trading-hours.js";
import type { WrapperBasisState } from "../basis/useWrapperBasis.js";
import type { ExitDependencyState } from "../exit/useExitDependency.js";
import type { FeeAuditState } from "./useFeeAudit.js";
import type { VenueComparisonState } from "./useVenueComparison.js";

export type ResultPanelsProps = {
  readonly output: SimulateOutput;
  /** The pool the run was for, so the venue link can name it. */
  readonly pool: PoolMeta;
  readonly resolution: ResolutionGapOutcome;
  readonly venues: VenueComparisonState;
  readonly diagnosis: PositionDiagnosis | null;
  readonly feeAudit: FeeAuditState;
  readonly exitDependency: ExitDependencyState;
  /** Whether this pool quotes the asset or one wrapper of it. Never blocks the card. */
  readonly wrapperBasis: WrapperBasisState;
  readonly hours: HourProfileOutcome;
};

export function ResultPanels({
  output,
  pool,
  resolution,
  venues,
  diagnosis,
  feeAudit,
  exitDependency,
  wrapperBasis,
  hours,
}: ResultPanelsProps) {
  return (
    <>
      <SeriesPanels
        output={output}
        pool={pool}
        resolution={resolution}
        venues={venues}
        exitDependency={exitDependency}
        wrapperBasis={wrapperBasis}
      />

      <ScorePanels output={output} diagnosis={diagnosis} feeAudit={feeAudit} hours={hours} />

      {/*
        The venue link is last because it is the only panel that is a way out.
        Everything above qualifies a figure; a reader who clicks before meeting
        those qualifications never learns what they said. It still renders when the
        figures are withheld, because the routes out of a blocked card are not
        blocked.
      */}
      <VenueLinkPanelView panel={venueLinkPanel(pool, output.bounds)} />
    </>
  );
}
