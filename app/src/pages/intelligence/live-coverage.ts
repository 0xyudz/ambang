/**
 * The coverage panel for a live reading, worded so it cannot be mistaken for a file inventory.
 *
 * ## Why this is not `coveragePanel`
 *
 * `coveragePanel` inventories *committed* recordings: it always has a snapshot row, and it
 * counts a daily series whose length is days. A live reading has neither. Reusing that builder
 * meant the live page rendered
 *
 *     Committed snapshot | 20 days of daily candles
 *     The newest committed file is 2026-12-09. Every figure on this page reads that day.
 *
 * over a 20-row **hourly** `ohlcv` array and a pool with no committed file at all. That is two
 * separate falsehoods in one row: an hourly row count presented as days of daily history
 * (C-8), and a committed snapshot claimed for a pool that has none. The row count is a real
 * measurement, so the panel keeps it — as rows, under the series that produced it.
 *
 * ## Why the origin is the first row
 *
 * C-10: every figure states its origin in the four-word vocabulary of `core/market/origin.ts`,
 * and `cached-live` may never print "Live". The label comes from `ORIGIN_LABEL`, so a cached
 * reading is worded by the module that owns the vocabulary rather than by this file.
 *
 * ## Why an absent series is not zero
 *
 * `ohlcv` can be absent (the API was not asked, or the request failed) or present and empty
 * (the API answered with no rows). Those are different findings about different things, so the
 * row states which one it is and never renders `0` for either.
 */
import { ORIGIN_DETAIL, ORIGIN_LABEL } from "../../../../core/market/origin.js";
import type { DataOrigin } from "../../../../core/types/market-data.js";
import type { CoveragePanel, CoverageRow } from "./coverage-lines.js";

export const LIVE_COVERAGE_HEADING = "What does this live reading actually contain?";

/**
 * The hourly series as the record reported it.
 *
 * Three states rather than a number: "the API sent no candles" and "the API sent an empty
 * list" are different answers, and a bare `0` would merge them with "we did not look".
 */
export type LiveCandleSeries =
  | { readonly status: "present"; readonly rows: number }
  | { readonly status: "absent"; readonly reason: string };

export type LiveCoverageInput = {
  readonly origin: DataOrigin;
  readonly candles: LiveCandleSeries;
  /** When the record was read, or `null` when the payload carried no provenance. */
  readonly retrievedAt: string | null;
};

export function liveCoveragePanel(input: LiveCoverageInput): CoveragePanel {
  const rows: readonly CoverageRow[] = [
    originRow(input.origin, input.retrievedAt),
    candleRow(input.candles),
    unavailableRow("exit", "Exit scan"),
    unavailableRow("basis", "Wrapper basis scan"),
  ];
  const present = rows.filter((row) => row.present).length;

  return {
    heading: LIVE_COVERAGE_HEADING,
    rows,
    recordedCount: present,
    totalCount: rows.length,
    finding: `${String(present)} of ${String(rows.length)} sources are present in this reading.`,
    // Names the rows rather than restating the finding above them; see `coverage-lines.ts`.
    caption: "Each source this reading can carry, and whether it came back",
    disclosure:
      "A live reading is one response from CoinGecko, not a set of committed files. A source " +
      "marked not available cannot be taken from live data at all — that is not a measurement " +
      "that came back empty, and it is not a zero.",
  };
}

/** Where these bytes came from, and when they were read. */
function originRow(origin: DataOrigin, retrievedAt: string | null): CoverageRow {
  return {
    key: "origin",
    label: "Data origin",
    present: true,
    value: ORIGIN_LABEL[origin],
    note:
      retrievedAt === null
        ? `${ORIGIN_DETAIL[origin]} The payload recorded no retrieval time, so the age of this reading is unknown.`
        : `${ORIGIN_DETAIL[origin]} Retrieved ${retrievedAt}.`,
  };
}

/**
 * The hourly series, counted in the unit it was measured in.
 *
 * The count is of **hourly rows**. It is never converted to days: a 20-row hourly window is
 * most of one day of coverage, and calling it "20 days of daily candles" would overstate the
 * history by a factor of about 24.
 */
function candleRow(candles: LiveCandleSeries): CoverageRow {
  if (candles.status === "absent") {
    return {
      key: "hourly",
      label: "Hourly candles",
      present: false,
      value: "Not reported",
      note: `${candles.reason} No hourly series came back, so trading hours cannot be measured from this reading.`,
    };
  }

  if (candles.rows === 0) {
    return {
      key: "hourly",
      label: "Hourly candles",
      present: false,
      value: "Reported empty",
      note: "The API answered with an empty candle list, so there is no series to measure. An empty list is a finding about the response, not a measurement of zero volume.",
    };
  }

  return {
    key: "hourly",
    label: "Hourly candles",
    present: true,
    value: `${String(candles.rows)} hourly rows`,
    note: "Trading hours are measured from these rows. This is a live window of hours, not a record of daily candles, and it is not a committed snapshot.",
  };
}

/**
 * A source that live data cannot supply at all.
 *
 * The note says *cannot be taken from live data*, not "was not recorded": a reader told the
 * latter would conclude a scan had been skipped and could be re-run, when in fact the scan
 * reads a committed snapshot this pool does not have.
 */
function unavailableRow(key: string, label: string): CoverageRow {
  return {
    key,
    label,
    present: false,
    value: "Not available from live data",
    note: `${label} reads a committed snapshot. This pool has none, so the scan cannot be taken here — no scan ran and no result is being withheld.`,
  };
}
