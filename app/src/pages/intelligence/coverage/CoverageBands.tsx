/**
 * The two upper bands: the ring beside its trend, then the three panels of the second row.
 *
 * ## Why the ratios are stated here rather than left to `ui-split`
 *
 * The design's first band is 543 : 715 units — the ring card is the narrower of the two, because
 * its key is four short rows and the trend is a plot with two axes. `ui-split--aside` is 7 : 5,
 * which would put the ring *wider* than the chart and leave the plot 400px at the content width.
 *
 * The second band is 461 : 394 : 396 — the table is a little wider than the other two because a
 * request path and its parameters need the room, and the other two are equal. `ui-grid`'s
 * `auto-fit` gives three equal columns and would clip the parameters column.
 *
 * Both collapse to one column at 1080px, which is the width at which the narrowest of the three
 * second-row cards falls under 300px.
 */
import { Icon } from "../../../components/Icon.js";
import { Unavailable } from "../../../components/Unavailable.js";
import { FeaturesCard } from "./FeaturesCard.js";
import { OverviewCard } from "./OverviewCard.js";
import { SourcesCard } from "./SourcesCard.js";
import { TrendCard } from "./TrendCard.js";
import { CONFIDENCE_GAP } from "./coverage-unbuilt.js";
import { featureFills } from "./coverage-facts.js";
import { overviewOf } from "./coverage-overview.js";
import { sourceRows } from "./coverage-sources.js";
import type { CoveragePanel } from "../coverage-lines.js";
import type { CoverageTrend } from "./coverage-trend.js";
import type { Recordings } from "../panel-access.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

/** The ring and the trend: what exists, and whether it holds together over the window. */
export function OverviewBand({
  panel,
  trend,
}: {
  readonly panel: CoveragePanel;
  readonly trend: CoverageTrend | null;
}) {
  return (
    <div className="cov-band cov-band--overview">
      <OverviewCard reading={overviewOf(panel)} />
      {trend === null ? <NoTrend /> : <TrendCard trend={trend} />}
    </div>
  );
}

/**
 * The trend slot when the hourly series cannot be drawn as one.
 *
 * The card keeps its place rather than vanishing: a missing panel would read as "coverage is
 * steady", which is the opposite of "there is not enough recorded to say".
 */
function NoTrend() {
  return (
    <Unavailable
      title="Coverage Trend"
      icon={<Icon name="chart" />}
      kind="no-data"
      reason={
        "A trend needs at least two recorded days. This snapshot holds fewer than two days of " +
        "hourly rows, so there is no shape to draw — not a flat line, and not a covered window."
      }
    />
  );
}

/** The recorded requests, the confidence gap, and the two features that carry a fraction. */
export function PanelBand({
  snapshot,
  recordings,
}: {
  readonly snapshot: Snapshot;
  readonly recordings: Recordings;
}) {
  return (
    <div className="cov-band cov-band--panels">
      <SourcesCard rows={sourceRows(snapshot.provenance)} />
      <Unavailable
        title={CONFIDENCE_GAP.title}
        icon={CONFIDENCE_GAP.icon}
        kind={CONFIDENCE_GAP.kind}
        reason={CONFIDENCE_GAP.reason}
      />
      <FeaturesCard fills={featureFills({ snapshot, recordings })} />
    </div>
  );
}
