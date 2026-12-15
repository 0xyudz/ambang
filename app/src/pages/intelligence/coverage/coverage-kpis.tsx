/**
 * Data Coverage's four headline figures, from the files that were actually committed.
 *
 * ## Why nothing here is a percentage of a market
 *
 * The mockup's lead figure is a *coverage percentage*: how much of the world Ambang sees. This
 * build cannot answer that. It knows which of four recordings exist for one pool, how deep the
 * snapshot's series is, and when the file was fetched. Those are counts of files and lengths of
 * series — facts about this deployment — and every card says so in its note, because a reader
 * who took "3 of 4" as a coverage score would be reading a claim nobody made.
 *
 * ## Why the confidence score is not here
 *
 * The mockup puts a confidence score beside the coverage. A score is a method: a defined
 * denominator, a set of cases it has been checked against, and a statement of what a high value
 * would mean. Ambang has none, so the score is an absence on the page (`Unavailable`) and these
 * four cards carry the measurements that do exist.
 *
 * ## Why the timestamps are printed rather than turned into an age
 *
 * "Fetched 3 days ago" needs a clock, and the clock that decides whether evidence is fresh is
 * the server's freshness policy — which the browser cannot read and which refuses runs on its
 * own schedule. Printing the recorded instant and the newest candle date states what the file
 * says; deriving an age here would be this screen's opinion about freshness, and the product
 * has exactly one authority for that.
 */
import { formatNumber } from "../../../../../core/format/usd.js";
import { Sparkline } from "../../../components/charts/Sparkline.js";
import { Icon } from "../../../components/Icon.js";
import { rowsPerDay } from "./coverage-trend.js";
import type { Kpi } from "../../../components/Kpi.js";
import type { CoveragePanel } from "../coverage-lines.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";

/** What every card is about, so none of them can be read as a market-wide measurement. */
const SCOPE = "Measured for this one pool, not across a market.";

export type CoverageInput = {
  readonly snapshot: Snapshot;
  /** The inventory of recordings, built by `coveragePanel` from the files that exist. */
  readonly panel: CoveragePanel;
};

export function coverageKpis(input: CoverageInput): readonly Kpi[] {
  return [
    recordingsCard(input.panel),
    depthCard(input.snapshot),
    hourlyCard(input.snapshot),
    fetchedCard(input.snapshot),
  ];
}

/**
 * How many of the four recordings exist.
 *
 * The figure is a count of files and the note names the ones that are missing, so the reader
 * does not have to count the table below to find out which. It is never used as a score, and
 * the panel's own disclosure says why.
 */
function recordingsCard(panel: CoveragePanel): Kpi {
  const missing = panel.rows.filter((row) => !row.present).map((row) => row.label);

  return {
    icon: <Icon name="layers" />,
    label: "Recordings present",
    value: `${String(panel.recordedCount)} of ${String(panel.totalCount)}`,
    note:
      missing.length === 0
        ? "Every recording this pool can have exists."
        : `Missing: ${missing.join(", ")}. A missing recording means nobody took it, not that the measurement was zero. ${SCOPE}`,
  };
}

/**
 * How many daily candles the snapshot holds.
 *
 * The span is printed with the count because the count alone is ambiguous: 513 candles could
 * be 513 consecutive days or a gappy series. The two endpoints are the file's own first and
 * newest candle timestamps.
 */
function depthCard(snapshot: Snapshot): Kpi {
  const days = snapshot.series.day.length;
  const first = dayOf(snapshot.series.day[0]?.[0]);
  const last = dayOf(snapshot.series.day[days - 1]?.[0]);

  if (days === 0 || first === null || last === null) {
    return {
      icon: <Icon name="calendar" />,
      label: "Daily candles",
      value: null,
      absent: "This snapshot records no daily candles, so there is no history to state.",
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="calendar" />,
    label: "Daily candles",
    value: formatNumber(days, 0),
    note: `From ${first} to ${last}. Every window and every range on the analysis screens is drawn from these.`,
  };
}

/**
 * The hourly series, counted in the unit it was recorded in.
 *
 * A snapshot recorded before the hourly series existed carries no `hour` key at all, and the
 * count is of **hourly rows** — never converted to days, because a 1,000-row hourly window is
 * about 42 days of coverage and calling it "1,000 days" would overstate the history by 24×.
 */
function hourlyCard(snapshot: Snapshot): Kpi {
  const rows = snapshot.series.hour?.length ?? 0;

  if (rows === 0) {
    return {
      icon: <Icon name="clock" />,
      label: "Hourly candles",
      value: null,
      absent:
        "This snapshot carries no hourly series, so trading hours cannot be measured from it. " +
        "Snapshots recorded before the hourly series existed carry none.",
      note: SCOPE,
    };
  }

  return {
    icon: <Icon name="clock" />,
    label: "Hourly candles",
    value: `${formatNumber(rows, 0)} rows`,
    note: `Hourly rows, not days. Trading hours are measured from these.`,
    // The glyph is the count's own series: the figure is the sum of these per-day row counts, so a
    // reader can see whether 1,000 rows are spread across 48 days or piled into a few. The other
    // three cards have no series behind their figures, so they draw no glyph rather than a shape
    // invented to fill the space.
    spark: <Sparkline points={rowsPerDay(snapshot.series.hour ?? [])} />,
  };
}

/**
 * When the file was fetched, and which day it is about.
 *
 * Both are recorded instants and neither is turned into an age: whether that age is acceptable
 * is the server's freshness policy to decide, and it decides by refusing a run rather than by
 * a colour on this card.
 */
function fetchedCard(snapshot: Snapshot): Kpi {
  const newest = dayOf(snapshot.series.day[snapshot.series.day.length - 1]?.[0]);

  return {
    icon: <Icon name="shield" />,
    label: "Snapshot fetched",
    value: snapshot.fetchedAt,
    mono: true,
    note:
      (newest === null
        ? "This file records no candles."
        : `Its newest candle is ${newest}.`) +
      " Age is decided by the deployment's freshness policy, not here.",
  };
}

/** A candle timestamp as `YYYY-MM-DD` in UTC, or `null` when there is no timestamp. */
function dayOf(seconds: number | undefined): string | null {
  if (seconds === undefined || !Number.isFinite(seconds)) return null;

  return new Date(seconds * 1000).toISOString().slice(0, 10);
}
