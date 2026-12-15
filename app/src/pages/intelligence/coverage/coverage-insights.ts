/**
 * "Key Insights": three sentences this file can support, and nothing it cannot.
 *
 * ## Why these are derived and not written
 *
 * The mockup's strip reads "Coverage on Track — data coverage remains above 99% target", "High
 * Confidence — overall confidence at 96.8/100", "Real-Time Updates — 24m ago, sub-5min latency".
 * All three are claims about a score and a clock this build does not have. A strip that kept that
 * shape and those words would be the most-quoted block on the page and the least true.
 *
 * So the strip keeps the shape — three findings, an icon, a title, one sentence — and every
 * sentence is arithmetic on the committed file: how many recordings exist, how complete the hourly
 * series is, and when the file was fetched. Each one names the number it rests on, so a reader can
 * check it against the table above rather than trusting the summary.
 *
 * ## Why each sentence is two lines and not five
 *
 * The design's strip is three findings of two lines each, in a band 130px tall. The first version
 * of this module wrote a paragraph per finding — the fetched one ran to nine lines — and the strip
 * measured 350px against the design's 130. The rule each sentence states is stated in full in the
 * card that owns it (the ring's disclosure, the trend's caption, the KPI's note), so the strip
 * prints the finding and the number behind it and stops.
 *
 * ## Why the third is a timestamp and not a latency
 *
 * "24m ago" and "< 5 min" both need a clock and a policy. The deployment owns both: it decides
 * whether evidence is fresh enough to authorize a run, and it decides by refusing the run. So the
 * insight prints the instant the file recorded and says who decides what its age means — the same
 * rule `coverageKpis` follows, for the same reason.
 */
import { formatNumber } from "../../../../../core/format/usd.js";
import type { IconName } from "../../../components/Icon.js";
import type { CoveragePanel } from "../coverage-lines.js";
import type { CoverageTrend } from "./coverage-trend.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

/** One finding: an icon, a short title, and the sentence that carries the number. */
export type Insight = {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly text: string;
};

export function coverageInsights(input: {
  readonly panel: CoveragePanel;
  readonly trend: CoverageTrend | null;
  readonly snapshot: Snapshot;
}): readonly Insight[] {
  return [recordingsInsight(input.panel), seriesInsight(input.trend), fetchedInsight(input.snapshot)];
}

/** How many of the four files exist, and which are missing by name. */
function recordingsInsight(panel: CoveragePanel): Insight {
  const missing = panel.rows.filter((row) => !row.present).map((row) => row.label);

  return {
    key: "recordings",
    icon: "layers",
    title: `${String(panel.recordedCount)} of ${String(panel.totalCount)} recorded`,
    text:
      missing.length === 0
        ? "Every file this pool can carry exists, so no panel is empty for want of one."
        : `Missing: ${missing.join(", ")} — nobody took it, which is not a measurement of zero.`,
  };
}

/** How complete the hourly series is, in the unit it was recorded in. */
function seriesInsight(trend: CoverageTrend | null): Insight {
  if (trend === null) {
    return {
      key: "series",
      icon: "chart",
      title: "No hourly trend",
      text: "Fewer than two recorded days of hourly rows, so there is no shape to draw.",
    };
  }

  return {
    key: "series",
    icon: "chart",
    title: trend.missing === 0 ? "No missing hours" : `${formatNumber(trend.missing, 0)} hours missing`,
    text:
      `${formatNumber(trend.observed, 0)} rows across the ` +
      `${formatNumber(trend.spanHours, 0)} hours between the first and newest candle.`,
  };
}

/** The instant the file was fetched, and who decides what its age means. */
function fetchedInsight(snapshot: Snapshot): Insight {
  return {
    key: "fetched",
    icon: "clock",
    title: `Fetched ${snapshot.fetchedAt.slice(0, 10)}`,
    text: `${snapshot.fetchedAt.slice(11, 19)} UTC — freshness is the deployment's call, not this page's.`,
  };
}
