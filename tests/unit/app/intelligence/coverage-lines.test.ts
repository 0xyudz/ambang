import { describe, it, expect } from "vitest";

import { COVERAGE_HEADING, coveragePanel } from "../../../../app/src/pages/intelligence/coverage-lines.js";
import type { Recordings } from "../../../../app/src/pages/intelligence/panel-access.js";

/**
 * The coverage inventory.
 *
 * ## Why every absent row must name its command
 *
 * "No exit scan" is only actionable if the reader knows a scan is something someone runs. This
 * product's answer to a gap is always the file that would close it, so an absent row that does
 * not name `npm run exit` is a dead end. The assertions pin the commands and, more importantly,
 * that a missing recording never renders as a zero.
 */

const PRESENT: Recordings = { hourly: true, exit: true, basis: true };
const ABSENT: Recordings = { hourly: false, exit: false, basis: false };

const INPUT = { historyDays: 216, date: "2026-12-04" };

/** A row that must exist, so a missing one fails the assertion rather than the typecheck. */
function rowAt(recordings: Recordings, key: string) {
  const row = coveragePanel({ ...INPUT, recordings }).rows.find((candidate) => candidate.key === key);
  if (row === undefined) throw new Error(`no ${key} row`);

  return row;
}

describe("the coverage panel", () => {
  it("inventories the snapshot, the hourly series and the two scans", () => {
    const panel = coveragePanel({ ...INPUT, recordings: PRESENT });

    expect(panel.rows.map((row) => row.key)).toEqual(["snapshot", "hourly", "exit", "basis"]);
  });

  it("states the snapshot's real depth rather than a placeholder", () => {
    const snapshot = rowAt(PRESENT, "snapshot");

    expect(snapshot.present).toBe(true);
    expect(snapshot.value).toBe("216 days of daily candles");
    expect(snapshot.note).toContain("2026-12-04");
  });

  it("names the command that would create a missing scan", () => {
    expect(rowAt(ABSENT, "exit").note).toContain("npm run exit");
    expect(rowAt(ABSENT, "basis").note).toContain("npm run basis");
  });

  it("says Not recorded rather than a number for an absent recording", () => {
    for (const row of coveragePanel({ ...INPUT, recordings: ABSENT }).rows.slice(1)) {
      expect(row.value).toBe("Not recorded");
    }
  });

  it("counts recordings without turning the count into a score", () => {
    const panel = coveragePanel({ ...INPUT, recordings: { hourly: true, exit: false, basis: true } });

    expect(panel.finding).toBe("3 of 4 recordings exist for this pool.");
    expect(panel.disclosure).toContain("not a claim that it is complete");
  });

  it("asks a question as its heading", () => {
    expect(COVERAGE_HEADING.endsWith("?")).toBe(true);
  });
});
