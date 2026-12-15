/**
 * The qualification panels, tiled rather than stacked.
 *
 * ## Why the panels are wrapped in a grid
 *
 * The screen now runs the full content column, and nine panels stacked as full-width strips put
 * one sentence in a 1,100px row — measured on the rendered page, "Resolution gap" occupied 78px
 * of vertical space to say two lines, and the page became a column of thin bands that read as
 * separators rather than as panels.
 *
 * The mockup answers this with a three-up row at the bottom ("Risk Metrics", "Scenario
 * Analysis", "Simulation Notes"), each a card of its own weight. This does the same with the
 * panels that actually exist: they tile at `minmax(320px, 1fr)` — three across at 1440, two at
 * 1024, one below — and each takes a card's surface so it reads as an object rather than a
 * divider.
 *
 * ## Why the grid is here and not inside the panel components
 *
 * The panels are used in two places: this screen, where they tile, and Pool Detail, where the
 * exit and basis panels stack under a pool's record. Putting the grid on the panel itself would
 * force the tiling on that page too. The container belongs to the composition that wants it.
 */
import { ScorePanels, SeriesPanels } from "./ResultPanelGroups.js";
import { VenueLinkPanelView } from "./VenueLinkPanel.js";
import { venueLinkPanel } from "./venue-link-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { HourProfileOutcome } from "../../../../core/types/trading-hours.js";
import type { PanelDetail } from "../../components/panel-detail.js";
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
  /** `verdict` collapses the two evidence tables; every claim and caveat still renders. */
  readonly detail: PanelDetail;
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
  detail,
}: ResultPanelsProps) {
  return (
    <>
      <div className="result__panels">
        <SeriesPanels
          output={output}
          pool={pool}
          resolution={resolution}
          venues={venues}
          exitDependency={exitDependency}
          wrapperBasis={wrapperBasis}
          detail={detail}
        />
      </div>

      <div className="result__panels">
        <ScorePanels output={output} diagnosis={diagnosis} feeAudit={feeAudit} hours={hours} />
      </div>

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
