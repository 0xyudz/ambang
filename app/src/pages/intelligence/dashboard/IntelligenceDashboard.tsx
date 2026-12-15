/**
 * The dashboard's bands, in the order the design draws them.
 *
 * ## Why this replaces six stacked sections rather than sitting on top of them
 *
 * The design is five bands: four figures, a wide chart beside a short list of findings, three
 * panels, a table beside a record card. The previous page was six named sections of twelve
 * equally-weighted cards, which is the "dashboard of unrelated metrics" the brief forbids — and
 * it also buried the two real charts the page can draw behind a column of prose.
 *
 * So the bands are the page, and the six sections are still here: they are the argument in full,
 * inside one disclosure at the foot. Nothing was deleted, and nothing honesty-critical moved
 * behind the disclosure — the capability chip, the rule line, the three subject rows and every
 * panel's own absence sentence all render above it.
 *
 * ## Why the concentration ring is a card and not a `Unavailable`
 *
 * The design's ring is a market share. Ambang has no market denominator, but it does have a real
 * distribution: the token's stable-exit reserve, divided among the pools that hold it. So the slot
 * keeps the design's shape and carries the measurement that exists, labelled as an exit set. The
 * two panels beside it — a fee-quality score and a pool-by-hour heatmap across many pools — have no
 * method here, and the heatmap's slot is filled with the one activity measurement that does exist:
 * this pool's own volume by UTC hour.
 */
import { Icon } from "../../../components/Icon.js";
import { KpiRow } from "../../../components/Kpi.js";
import { Unavailable } from "../../../components/Unavailable.js";
import { PoolChartCard } from "../../discover/PoolChartCard.js";
import { snapshotKpis } from "../../discover/pool-kpis.js";
import { subScreenDoorHref } from "../sub-screen-links.js";
import { ConcentrationCard } from "./ConcentrationCard.js";
import { DashboardSections } from "./DashboardSections.js";
import { KeyInsightsCard } from "./KeyInsightsCard.js";
import { PoolActivityCard } from "./PoolActivityCard.js";
import { RecordCard } from "./RecordCard.js";
import { RoutesTableCard } from "./RoutesTableCard.js";
import { concentrationReading, keyInsights } from "./dashboard-panels.js";
import { dashboardSections } from "./dashboard-sections.js";
import type { AnalysisPosition } from "../intelligence-steps.js";
import type { InsightRow } from "./dashboard-panels.js";
import type { EvidenceTarget } from "../useEvidenceOpener.js";
import type { RecordedReadings } from "../useRecordedReadings.js";
import type { Capability } from "../../../state/capability.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

/** The fee-score panel's reason, kept as a constant so the card and its test read one sentence. */
const FEE_SCORE_REASON =
  "Nothing in this build scores fee quality. A score needs a defined denominator, a set of cases " +
  "it has been checked against, and a statement of what a high score would mean — inventing that " +
  "method on a dashboard would be a verdict this page cannot defend. The audit beside this slot " +
  "compares one day's model fee against the tape for one band, and prints both figures.";

/** Everything a band needs from the page, gathered once so no band reads a second copy. */
type DashboardInput = {
  readonly readings: RecordedReadings;
  readonly snapshot: Snapshot;
  readonly capability: Capability;
  readonly date: string;
  /** The route's own query string, so the section index stays on this pool. */
  readonly query: string;
  /** The band the reader arrived with, or `null`; the sub-screen doors carry it when there is one. */
  readonly position: AnalysisPosition | null;
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
};

export function IntelligenceDashboard(input: DashboardInput) {
  const pool = input.snapshot.pool.address;

  return (
    <div className="dash">
      <KpiRow items={snapshotKpis(input.snapshot)} />
      <ChartBand insights={keyInsights(input.readings)} input={input} />
      <PanelBand pool={pool} readings={input.readings} position={input.position} />
      <TableBand pool={pool} readings={input.readings} position={input.position} />

      <details className="intel-more">
        <summary className="intel-more__summary">
          The six sections in full, with every card's caveat
        </summary>
        <DashboardSections
          sections={dashboardSections({
            readings: input.readings,
            snapshot: input.snapshot,
            capability: input.capability,
            date: input.date,
          })}
          query={input.query}
          onOpenEvidence={input.onOpenEvidence}
        />
      </details>
    </div>
  );
}

/** Band two: the recorded volume series, beside the three conclusions it supports. */
function ChartBand({
  insights,
  input,
}: {
  readonly insights: readonly InsightRow[];
  readonly input: DashboardInput;
}) {
  return (
    <div className="ui-split ui-split--aside">
      <PoolChartCard candles={input.snapshot.series.day} />
      <KeyInsightsCard insights={insights} onOpenEvidence={input.onOpenEvidence} />
    </div>
  );
}

/** Band three: the exit ring, the fee-quality absence, and this pool's own hours. */
function PanelBand({
  pool,
  readings,
  position,
}: {
  readonly pool: string;
  readonly readings: RecordedReadings;
  readonly position: AnalysisPosition | null;
}) {
  return (
    <div className="dash__panels">
      <ConcentrationCard
        reading={concentrationReading(readings.exitState, readings.exit)}
        panel={readings.exit}
        pool={pool}
        position={position}
      />
      <Unavailable
        title="Fee Quality Fingerprint"
        icon={<Icon name="percent" />}
        kind="no-method"
        reason={FEE_SCORE_REASON}
        instead={{ label: "Open the fee audit", href: subScreenDoorHref("intelligence-fees", pool, position) }}
      />
      <PoolActivityCard panel={readings.hours} pool={pool} position={position} />
    </div>
  );
}

/** Band four: the exit routes as a table, beside the inventory of what was recorded. */
function TableBand({
  pool,
  readings,
  position,
}: {
  readonly pool: string;
  readonly readings: RecordedReadings;
  readonly position: AnalysisPosition | null;
}) {
  return (
    <div className="ui-split ui-split--aside">
      <RoutesTableCard panel={readings.exit} />
      <RecordCard coverage={readings.coverage} pool={pool} position={position} />
    </div>
  );
}
