/**
 * The qualification panels, in the order a reader needs them.
 *
 * ## Why these are separate from the card
 *
 * Each panel exists to qualify a figure the card has already shown, and the order
 * between them is an argument: resolution qualifies the window, venues inherit that
 * caveat, exit dependency covers the risk the series cannot contain, the score audit
 * qualifies the breakdown, trading hours exposes the fee model's assumption, and the
 * fee audit asks whether the fee estimate was right. Keeping that argument in one
 * component means the card itself reads as verdict → figures → qualifications →
 * links → receipt, and the reasons each panel sits where it does live beside the
 * panel rather than buried in a long render.
 *
 * ## Why the order is not configurable
 *
 * Every step of the order is a claim: the score audit goes *below* the bars so each
 * claim points at something visible above it, the venue panel goes *after* the
 * resolution panel so the reader meets the rows already knowing how much resolution
 * moves the numbers, and the exit panel goes *after* the venue rows because it
 * qualifies them. A caller that could reorder them could break those claims without
 * touching a comment, so the order is fixed here and nowhere else.
 */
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
import { VenueLinkPanelView } from "./VenueLinkPanel.js";
import { venueLinkPanel } from "./venue-link-lines.js";
import { VenuePanel } from "./VenuePanel.js";
import { venuePanel } from "./venue-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { PositionDiagnosis } from "../../../../core/types/diagnosis.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { HourProfileOutcome } from "../../../../core/types/trading-hours.js";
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
  hours,
}: ResultPanelsProps) {
  return (
    <>
      {/*
        The panel sits after the figures because it qualifies them: its first
        sentence is that the figures above rest on daily closes. Placing it before
        the figures would make it look like context rather than a caveat.
      */}
      <ResolutionPanel panel={resolutionPanel(resolution, output.summary)} />

      {/*
        The venue panel sits after the resolution panel because it inherits its
        caveat: the same position is being compared at daily resolution, and a reader
        who has just learned how much resolution moves the numbers is reading the
        venue rows in the right frame.
      */}
      <VenuePanel panel={venuePanel(venues)} />

      {/*
        The exit panel follows the venue comparison because it covers something that
        comparison cannot: every venue row above is measured from that pool's own
        price series, so a pool holding most of a token's stable exit looks exactly
        like one that holds almost none. This is the one risk the series cannot
        contain, so it belongs immediately after the rows that rely on the series.
      */}
      <ExitPanelView panel={exitPanel(exitDependency, pool.address)} />

      <HealthBreakdown health={output.health} />

      {/*
        The audit sits under the breakdown because it is a statement about the
        breakdown, not about the position. Above the bars it would read as a
        retraction of a number the reader had not yet seen; below them, each claim
        points at something visible.
      */}
      <DiagnosisPanel panel={diagnosisPanel(diagnosis)} />

      {/*
        The trading-hours panel follows the score audit and precedes the fee audit
        because it is the *assumption* the fee audit then tests. A reader who has
        just learned when the volume happens is reading the fee audit's "the model
        charged $15.39" in the right frame: the concentration is why a single daily
        close can be wrong by that much.
      */}
      <TradingHoursPanelView panel={tradingHoursPanel(hours)} />

      {/*
        The fee audit is the last qualification of a figure the reader has already
        met: every panel above qualifies a different number, and this one asks whether
        the fee estimate was right.
      */}
      <FeeAuditPanel panel={feeAuditPanel(feeAudit)} />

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
