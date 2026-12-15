/**
 * The qualification panels, grouped by what they qualify.
 *
 * ## Why the groups exist
 *
 * `ResultPanels` used to be one component, and the basis panel pushed its render past
 * the 40-line budget. The honest response to that limit is to split by argument rather
 * than to compress the comments: the panels divide cleanly into two claims — the ones
 * about the **price series** the figures were computed from, and the ones about the
 * **score and the cost model** built on top of it — plus the single way out.
 *
 * ## Why the order inside each group is fixed
 *
 * Every step is a claim about the step above it. In the series group, resolution
 * qualifies the window, the venue rows inherit that caveat, and the exit and basis
 * panels cover two things the rows cannot show: whether leaving is a single point of
 * failure, and whether the price those rows rest on is the asset's or one wrapper's. In
 * the score group, the audit sits below the bars so each claim points at something
 * visible, and the fee audit comes after the hours profile because that profile is the
 * assumption the audit tests.
 */
import { BasisPanelView } from "../basis/BasisPanelView.js";
import { basisPanel } from "../basis/basis-lines.js";
import { DiagnosisPanel } from "./DiagnosisPanel.js";
import { diagnosisPanel } from "./diagnosis-lines.js";
import { ExitPanelView } from "../exit/ExitPanelView.js";
import { exitPanel } from "../exit/exit-lines.js";
import { FeeAuditPanel } from "./FeeAuditPanel.js";
import { feeAuditPanel } from "./fee-audit-lines.js";
import { HealthBreakdown } from "./HealthBreakdown.js";
import { ResolutionPanel } from "./ResolutionPanel.js";
import { resolutionPanel } from "./resolution-lines.js";
import { TradingHoursPanelView } from "../hours/TradingHoursPanel.js";
import { tradingHoursPanel } from "../hours/trading-hours-lines.js";
import { VenuePanel } from "./VenuePanel.js";
import { venuePanel } from "./venue-lines.js";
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

export type SeriesPanelProps = {
  readonly output: SimulateOutput;
  /** The pool the run was for, so the exit panel can name it. */
  readonly pool: PoolMeta;
  readonly resolution: ResolutionGapOutcome;
  readonly venues: VenueComparisonState;
  readonly exitDependency: ExitDependencyState;
  readonly wrapperBasis: WrapperBasisState;
  /** `verdict` collapses the exit and wrapper tables; every claim and caveat still renders. */
  readonly detail: PanelDetail;
};

/**
 * The panels that qualify the price series the figures came from.
 *
 * Resolution goes first because it is the caveat every later row inherits: the same
 * position measured on daily closes. The venue rows then arrive already framed. Exit
 * dependency and wrapper basis follow the rows because each covers something the rows
 * cannot — the series is computed from the pool's own trades, so a pool holding most of
 * a token's way out, and a pool quoting one issuer's wrapper, both look exactly like a
 * healthy pool from the numbers above.
 *
 * ## Why only two of the four take `detail`
 *
 * Resolution and venue comparison render their findings as sentences with no table behind
 * them, so there is nothing for Basic to withhold. Exit dependency and wrapper basis each
 * put eight to fourteen evidence rows under a claim, and those rows are the audit — the
 * same pair `PoolDetailPage` collapses. Passing `detail` only where it changes something
 * keeps the prop from looking like a page-wide switch it is not.
 */
export function SeriesPanels({
  output,
  pool,
  resolution,
  venues,
  exitDependency,
  wrapperBasis,
  detail,
}: SeriesPanelProps) {
  return (
    <>
      <ResolutionPanel panel={resolutionPanel(resolution, output.summary)} />
      <VenuePanel panel={venuePanel(venues)} />
      <ExitPanelView panel={exitPanel(exitDependency, pool.address)} detail={detail} />
      <BasisPanelView panel={basisPanel(wrapperBasis)} detail={detail} />
    </>
  );
}

export type ScorePanelProps = {
  readonly output: SimulateOutput;
  readonly diagnosis: PositionDiagnosis | null;
  readonly feeAudit: FeeAuditState;
  readonly hours: HourProfileOutcome;
};

/**
 * The panels that qualify the score and the cost model.
 *
 * The breakdown comes first because the other three are statements about it. The audit
 * sits under the bars rather than above them: above, it would read as a retraction of a
 * number the reader had not yet seen. The hours profile precedes the fee audit because
 * it is the assumption that audit tests — the volume concentration is why a single daily
 * close can be wrong by the amount the audit reports.
 */
export function ScorePanels({ output, diagnosis, feeAudit, hours }: ScorePanelProps) {
  return (
    <>
      <HealthBreakdown health={output.health} />
      <DiagnosisPanel panel={diagnosisPanel(diagnosis)} />
      <TradingHoursPanelView panel={tradingHoursPanel(hours)} />
      <FeeAuditPanel panel={feeAuditPanel(feeAudit)} />
    </>
  );
}
