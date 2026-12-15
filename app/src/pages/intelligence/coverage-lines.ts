/**
 * What has actually been recorded about this pool, as data.
 *
 * ## Why this panel exists at all
 *
 * Seven other panels sit above it, and any of them can be absent for a reason the reader
 * cannot see: no hourly series, no exit scan, no wrapper scan, no tape. Without one place
 * that inventories the committed files, every absence reads as its own mystery. This is the
 * list that explains them, and it is what lets "not recorded" be told apart from "recorded
 * and found nothing".
 *
 * ## Why every row is a recorded fact and never a zero
 *
 * A pool with no hourly series has `hourly: false`, which is a fact about a file. A pool
 * with no exit scan has `exit: false`, which is a fact about a scan. Neither is a
 * measurement of the pool, and neither may render as "0 hours" or "0 routes" — the first
 * would claim a series was read and was empty, the second would claim a scan ran and found
 * nothing. Each row therefore carries a word for its state and a note for what that means.
 *
 * ## Why the snapshot row is not conditional
 *
 * This panel renders only for a pool with a committed snapshot, so the snapshot's depth and
 * date are always known. A branch for "no snapshot" here would be a state this component
 * can never be in, and dead honesty code is worse than none: it suggests the case is
 * handled somewhere it never occurs.
 */
import type { Recordings } from "./panel-access.js";

export type CoverageRow = {
  readonly key: string;
  readonly label: string;
  /** `true` when the recording exists. Decides the marker, not the wording. */
  readonly present: boolean;
  readonly value: string;
  readonly note: string;
};

export type CoveragePanel = {
  /**
   * The panel's question.
   *
   * It travels in the panel rather than being a constant in the view because a live
   * reading is not a set of *recorded* files: asking "what has actually been recorded
   * about this pool?" above a live response would assert a committed snapshot that does
   * not exist. Each builder therefore words its own question.
   */
  readonly heading: string;
  readonly rows: readonly CoverageRow[];
  /** How many of the four recordings exist. Stated, never used as a score. */
  readonly recordedCount: number;
  readonly totalCount: number;
  readonly finding: string;
  /** The table caption, worded by the builder for the same reason as `heading`. */
  readonly caption: string;
  readonly disclosure: string;
};

export const COVERAGE_HEADING = "What has actually been recorded about this pool?";

/**
 * The four recordings, each worded for both of its states.
 *
 * The absent sentences name the command that would create the file. "No exit scan" is
 * actionable only if the reader knows a scan is a thing someone runs, and this product's
 * answer to a gap is always the file that would close it.
 */
export function coveragePanel(input: {
  readonly recordings: Recordings;
  readonly historyDays: number;
  readonly date: string;
}): CoveragePanel {
  const rows: readonly CoverageRow[] = [
    {
      key: "snapshot",
      label: "Committed snapshot",
      present: true,
      value: `${String(input.historyDays)} days of daily candles`,
      note: `The newest committed file is ${input.date}. Every figure on this page reads that day.`,
    },
    hourlyRow(input.recordings.hourly),
    scanRow("exit", "Exit scan", input.recordings.exit, "npm run exit"),
    scanRow("basis", "Wrapper basis scan", input.recordings.basis, "npm run basis"),
  ];
  const recorded = rows.filter((row) => row.present).length;

  return {
    heading: COVERAGE_HEADING,
    rows,
    recordedCount: recorded,
    totalCount: rows.length,
    finding: `${String(recorded)} of ${String(rows.length)} recordings exist for this pool.`,
    // The caption names the table rather than restating the finding above it. A caption repeating
    // the sentence a reader has just read is noise on screen and, read aloud, two identical
    // announcements of the same fact. Its job is to say what the rows are.
    caption: "Each recording this pool can have, and whether it exists",
    disclosure:
      "A recording that exists is not a claim that it is complete. Each panel above states " +
      "its own coverage limits, and a missing recording means nobody took it — not that the " +
      "thing measured was zero.",
  };
}

function hourlyRow(present: boolean): CoverageRow {
  return {
    key: "hourly",
    label: "Hourly series",
    present,
    value: present ? "Recorded" : "Not recorded",
    note: present
      ? "Trading hours can be measured from it. Snapshots recorded before the hourly series existed carry none."
      : "Snapshots recorded before the hourly series existed carry none, so trading hours cannot be built from this file.",
  };
}

function scanRow(key: string, label: string, present: boolean, command: string): CoverageRow {
  return {
    key,
    label,
    present,
    value: present ? "Recorded" : "Not recorded",
    note: present
      ? "The panel above reads this scan and prints what it found."
      : `No scan was taken, so nothing is known here. Run ${command} to record one.`,
  };
}
