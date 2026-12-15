/**
 * The loaded page: the design sheet's arrangement of what was recorded about one pool.
 *
 * ## Why the composition is a separate component from the page body
 *
 * `PoolBody` decides *which* state the page is in — loading, failed, not catalogued, or a real
 * row — and each of those is one line. The loaded state is the whole design: four KPI cards, a
 * chart beside a passport, three fact cards, the record's own head, the two scans, and the day
 * list. Keeping it here means the state machine reads as a state machine and the composition
 * reads as a composition, and it is the composition a reader comparing against the reference
 * sheet needs to be able to find in one file.
 *
 * ## Why each part sits where the design puts it
 *
 *   1. four KPI cards across the top — four independent readings of one pool;
 *   2. a wide chart card beside a narrower passport card — the measurement, then what was
 *      established about the venue;
 *   3. three fact cards in a row — identity, metrics, and what the file contains;
 *   4. the record's own head, which states the capability and the reason behind it;
 *   5. the two scan panels, which are the evidence behind the passport's ticks;
 *   6. the recorded days, which is the list of files a run can name.
 *
 * The scans sit above the day list because the capability says what Ambang *may* do and the
 * scans say what has actually been measured; a reader who came to find out whether the exit is
 * concentrated should not have to scroll past a snapshot inventory to reach the answer.
 */
import { KpiRow } from "../../components/Kpi.js";
import { FactCard } from "./FactCard.js";
import { PassportCard } from "./PassportCardView.js";
import { PoolChartCard } from "./PoolChartCard.js";
import { PoolCoverage } from "./PoolCoverage.js";
import { PoolDays } from "./PoolDays.js";
import { PoolObservations } from "./PoolObservations.js";
import { identityFacts, metricFacts, recordedFacts } from "./pool-facts.js";
import { poolKpis } from "./pool-kpis.js";
import type { DiscoverRow } from "./discover-rows.js";
import type { PanelDetail } from "../../components/panel-detail.js";
import type { PoolHistory } from "./usePoolHistory.js";

export function PoolDetailLoaded({
  row,
  pool,
  history,
  detail,
}: {
  readonly row: DiscoverRow;
  readonly pool: string;
  readonly history: PoolHistory;
  readonly detail: PanelDetail;
}) {
  return (
    <>
      <KpiRow items={poolKpis(row)} />

      <div className="ui-split ui-split--aside">
        <PoolChartCard candles={row.snapshot?.series.day ?? []} />
        <PassportCard row={row} pool={pool} />
      </div>

      <FactRow row={row} history={history} />

      {/*
        The page's closing verdict: what Ambang may do with this record, and every reading the
        file did not supply. It replaces a card that repeated the pool's identity and five
        figures, all of which are already stated above it.
      */}
      <PoolObservations row={row} pool={pool} history={history} showRule={detail === "evidence"} />

      <PoolCoverage pool={pool} detail={detail} />
      <PoolDays history={history} />
    </>
  );
}

/** The three fact cards, in the design's order: what it is, what it measures, what is recorded. */
function FactRow({ row, history }: { readonly row: DiscoverRow; readonly history: PoolHistory }) {
  return (
    <div className="ui-grid ui-grid--wide">
      <FactCard id="identity-heading" title="Pool identity" icon="grid" facts={identityFacts(row)} />
      <FactCard
        id="metrics-heading"
        title="Recorded metrics"
        icon="percent"
        facts={metricFacts(row)}
      />
      <FactCard
        id="recorded-heading"
        title="What the file contains"
        icon="layers"
        facts={recordedFacts(row, history)}
      />
    </div>
  );
}
