/**
 * The Data Coverage body: four figures, the ring, the trend, the source table and the strip.
 *
 * ## Why the composition is bands and not a split of cards
 *
 * The design is five bands: four headline figures, a ring beside a trend, three panels, a strip of
 * three findings beside a closing card. The previous version was a `ui-split` holding one table
 * beside a `ui-grid` of four `Unavailable` panels, which is the "wrap the existing paragraphs in
 * more cards" shape the brief names: the reader met a wall of dashed apologies and the one real
 * inventory was squeezed into a third of the width.
 *
 * So the bands are the page, and every card in them carries a real measurement — the ring counts
 * files, the trend draws rows per day, the table prints the file's own provenance, the feature bars
 * measure each series against its own span. The one panel this build cannot compute keeps the
 * design's slot and says why.
 *
 * ## Why the body is split from the page
 *
 * The page has to reach four states before it has a snapshot — no pool, reading, a failed read,
 * and an empty catalogue — and this file's job starts only once one of them has been ruled out.
 * Keeping both in one function put the branch count and the line count over budget, and the two
 * sets of branches answer different questions: "is there a snapshot" and "what is in it".
 *
 * ## Why the panel is built from the same builder the dashboard uses
 *
 * `coveragePanel` is the Intelligence landing page's own inventory. Building a second one here
 * would let this screen's ring and that card's count disagree about which files exist, and the
 * reader would have no way to tell which was right.
 */
import { KpiRow } from "../../../components/Kpi.js";
import { coveragePanel } from "../coverage-lines.js";
import { SubScreenHead } from "../SubScreenHead.js";
import { SubScreenPage } from "../SubScreenStates.js";
import { AssuranceCard } from "./AssuranceCard.js";
import { OverviewBand, PanelBand } from "./CoverageBands.js";
import { InsightsStrip } from "./InsightsStrip.js";
import { coverageKpis } from "./coverage-kpis.js";
import { coverageInsights } from "./coverage-insights.js";
import { coverageTrend } from "./coverage-trend.js";
import type { SubScreenCopy } from "../SubScreenStates.js";
import type { IntelligenceState } from "../useIntelligence.js";

export const COPY: SubScreenCopy = {
  title: "Data Coverage & Confidence",
  lede:
    "Which recordings exist for this pool, how deep the committed series is, and when the file was fetched — the facts behind every figure on the analysis screens, stated as a list of files rather than as a score.",
};

type Ready = Extract<IntelligenceState, { status: "ready" }>;

export function CoverageBody({ state }: { readonly state: Ready }) {
  const { entry, snapshot, recordings } = state;
  const panel = coveragePanel({
    recordings,
    historyDays: snapshot.series.day.length,
    date: entry.date,
  });
  const trend = coverageTrend(snapshot.series.hour ?? []);

  return (
    <SubScreenPage>
      <SubScreenHead
        title={COPY.title}
        pool={entry.pool}
        poolName={entry.name}
        lede={COPY.lede}
        subject={<p className="ui-hint">{subjectLine(entry.date, state.newestDate)}</p>}
      />
      <KpiRow items={coverageKpis({ snapshot, panel })} />
      <OverviewBand panel={panel} trend={trend} />
      <PanelBand snapshot={snapshot} recordings={recordings} />
      <div className="cov-band cov-band--closing">
        <InsightsStrip insights={coverageInsights({ panel, trend, snapshot })} />
        <AssuranceCard snapshot={snapshot} date={entry.date} />
      </div>
    </SubScreenPage>
  );
}

/**
 * Which file this screen is reading, and whether a newer one exists.
 *
 * The same distinction the landing page makes: a link from a result names an exact day, so this
 * page can be reading an older file than the pool has. Saying "the newest file" in that case
 * would be false in the direction that matters.
 */
export function subjectLine(date: string, newestDate: string): string {
  if (newestDate === date) return `The newest committed file for this pool is ${date}.`;

  return (
    `${date} is the snapshot this link named. A newer file for this pool exists ` +
    `(${newestDate}); this page is not reading it, because the link asked for this one.`
  );
}

/** Why a pool with no committed snapshot has nothing to inventory. */
export function noSnapshot(pool: string): string {
  return (
    `The catalogue holds no committed snapshot for ${pool}, so there is nothing to inventory. ` +
    "Coverage counts committed files, and none were recorded for this pool."
  );
}
