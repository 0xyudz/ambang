/**
 * "Coverage Overview": the four recordings this pool can have, drawn as one closed ring.
 *
 * ## Why a ring is honest here and a coverage score is not
 *
 * The mockup's ring is 99.2% of *the world*: how much of the market Ambang can see. That number
 * has no denominator in this build. What does have one is the set of four recordings a pool can
 * carry — a committed snapshot, an hourly series, an exit scan, a wrapper basis scan — because the
 * set is enumerated in `coveragePanel` and each member either exists on disk or does not. Three of
 * four is arithmetic a reader can check against the directory.
 *
 * That is still not a quality grade, and the card says so twice: in the centre label, which names
 * files rather than coverage, and in the sentence under the key, which refuses the reading a
 * percentage invites. A pool with four files is not a better pool; it is a pool with four files.
 *
 * ## Why the key repeats the state words rather than percentages
 *
 * A share per recording would be a fraction of a set of four, which is a count wearing a
 * percentage. The ring carries the count; the key carries the word that says what each member's
 * state means, and the sentence that says what a missing one does *not* mean.
 */
import { formatPct } from "../../../../../core/format/pct.js";
import type { CoveragePanel, CoverageRow } from "../coverage-lines.js";
import type { DonutSlice } from "../../../components/charts/Donut.js";

/** One line of the ring's key: a recording, its state, and what that state means. */
export type KeyRow = {
  readonly key: string;
  readonly label: string;
  readonly state: string;
  readonly present: boolean;
  readonly note: string;
};

export type OverviewReading = {
  readonly slices: readonly DonutSlice[];
  /** The ring's centre, split so the value can be set in display type and the label beneath it. */
  readonly centreValue: string;
  readonly centreLabel: string;
  readonly keyRows: readonly KeyRow[];
  /** The panel's own count sentence, printed under the key. */
  readonly finding: string;
  /**
   * The panel's disclosure: what "recorded" does not mean.
   *
   * This is the sentence that stops the ring being read as a grade, and it is the same text
   * `CoveragePanelView` prints beneath its table — the one place the product promises a count of
   * files will never be taken for a quality measure. It has to survive on this page.
   */
  readonly disclosure: string;
};

export function overviewOf(panel: CoveragePanel): OverviewReading {
  const present = panel.recordedCount;
  const absent = panel.totalCount - present;

  return {
    slices: [
      {
        key: "recorded",
        label: "Recorded",
        value: `${String(present)} ${present === 1 ? "file" : "files"}`,
        share: shareOf(present, panel.totalCount),
        fraction: panel.totalCount === 0 ? null : present / panel.totalCount,
      },
      {
        key: "missing",
        label: "Not recorded",
        value: `${String(absent)} ${absent === 1 ? "file" : "files"}`,
        share: shareOf(absent, panel.totalCount),
        fraction: panel.totalCount === 0 ? null : absent / panel.totalCount,
      },
    ],
    centreValue: `${String(present)} of ${String(panel.totalCount)}`,
    centreLabel: "recordings present",
    keyRows: panel.rows.map(keyRowOf),
    finding: panel.finding,
    disclosure: panel.disclosure,
  };
}

function keyRowOf(row: CoverageRow): KeyRow {
  return {
    key: row.key,
    label: row.label,
    state: row.value,
    present: row.present,
    note: row.note,
  };
}

/** A slice's share, or `null` when the set itself is empty. Never `0%` for "no denominator". */
function shareOf(count: number, total: number): string | null {
  return total === 0 ? null : formatPct(count / total, 0);
}
