/**
 * The design's "Key Insights" panel: three conclusions, each with the door to its evidence.
 *
 * ## Why each row is a button and not a link
 *
 * The evidence for every one of these already has a home on this page: the Advanced view, which
 * renders the table, the provenance and the rule id. A second detail route would give the same
 * evidence two addresses. So the row switches the existing control and moves focus to the panel it
 * summarised, which is one page with two depths rather than two pages that can drift.
 *
 * ## Why the sentence is the panel's own first line
 *
 * `keyInsights` reads it from `exitPanel` / `basisPanel` / `tradingHoursPanel`, so the summary here
 * and the panel below say the same thing in the same words. A re-worded summary would be a second
 * interpretation of one measurement, and the two would disagree the first time either changed.
 *
 * ## Why a row with no measurement still renders
 *
 * A row that vanished would leave the list looking like the pool has nothing to report, which is a
 * different and stronger claim than "this recording is missing". The row keeps its slot, and its
 * icon is drawn in the muted tone so the reader can see at a glance which of the three concluded
 * something.
 */
import { Icon } from "../../../components/Icon.js";
import type { InsightRow } from "./dashboard-panels.js";
import type { EvidenceTarget } from "../useEvidenceOpener.js";

export function KeyInsightsCard({
  insights,
  onOpenEvidence,
}: {
  readonly insights: readonly InsightRow[];
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
}) {
  return (
    <section className="ui-card intel-card intel-insights" aria-labelledby="intel-insights-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="intel-insights-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="bulb" />
          </span>
          Key Insights
        </h2>
      </div>

      <ul className="intel-insights__list">
        {insights.map((insight) => (
          <li key={insight.key}>
            <InsightButton insight={insight} onOpenEvidence={onOpenEvidence} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One row: the icon disc, the finding's name, and the panel's own sentence.
 *
 * A `<button>` because it switches this page's view rather than navigating. The whole row is the
 * hit area, so the affordance is exactly as large as the thing it does.
 */
function InsightButton({
  insight,
  onOpenEvidence,
}: {
  readonly insight: InsightRow;
  readonly onOpenEvidence: (id: EvidenceTarget) => void;
}) {
  return (
    <button
      type="button"
      className={insight.measured ? "intel-insight" : "intel-insight intel-insight--absent"}
      onClick={() => onOpenEvidence(insight.detailId)}
    >
      <span className="intel-insight__icon" aria-hidden="true">
        <Icon name={insight.icon} />
      </span>
      <span className="intel-insight__body">
        <span className="intel-insight__title">{insight.title}</span>
        <span className="intel-insight__text">{insight.sentence}</span>
      </span>
    </button>
  );
}
