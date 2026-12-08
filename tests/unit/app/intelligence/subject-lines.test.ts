import { describe, it, expect } from "vitest";

import { subjectLines } from "../../../../app/src/pages/intelligence/subject-lines.js";
import { CAPABILITY_LABEL } from "../../../../app/src/state/capability.js";
import type { Capability } from "../../../../app/src/state/capability.js";
import type { Recordings } from "../../../../app/src/pages/intelligence/panel-access.js";
import type { SubjectLine } from "../../../../app/src/pages/intelligence/subject-lines.js";

/**
 * The three facts the page must keep apart.
 *
 * ## Why this is tested at all
 *
 * The brief is explicit that data availability, research capability and simulation authorization
 * are different facts and must not be conflated. The failure mode is subtle: a page that prints
 * "Research only" as its only summary of a pool that has three recorded scans reads as "there is
 * nothing here", and a page that prints the scan count without the authorization reads as "this
 * pool is fully analysable". Three labelled rows with three different kinds of fact is the fix,
 * so the shape and the wording are asserted.
 */

const ALL_RECORDED: Recordings = { hourly: true, exit: true, basis: true };
const NONE_RECORDED: Recordings = { hourly: false, exit: false, basis: false };

const RESEARCH_ONLY: Capability = {
  state: "research-only",
  reason: "The pool resolved to mechanism unknown (rule R01).",
  rule: "R01",
};

const INPUT = {
  capability: RESEARCH_ONLY,
  date: "2026-12-04",
  historyDays: 216,
  newestDate: "2026-12-04",
};

/** One line by key, so a missing line fails the assertion rather than the typecheck. */
function lineOf(recordings: Recordings, key: SubjectLine["key"]): SubjectLine {
  const line = subjectLines({ ...INPUT, recordings }).find((candidate) => candidate.key === key);
  if (line === undefined) throw new Error(`no ${key} line`);

  return line;
}

describe("the subject lines", () => {
  it("states the three facts as data, research and simulation, in that order", () => {
    const lines = subjectLines({ ...INPUT, recordings: ALL_RECORDED });

    expect(lines.map((line) => line.key)).toEqual(["data", "research", "simulation"]);
  });

  it("reports data availability from the committed snapshot, not from a score", () => {
    const line = lineOf(ALL_RECORDED, "data");

    expect(line.state).toBe("Committed snapshot");
    expect(line.detail).toContain("2026-12-04");
    expect(line.detail).toContain("216 days");
  });

  it("counts recorded panels without treating the count as quality", () => {
    const research = lineOf(ALL_RECORDED, "research");

    expect(research.state).toBe("4 of 4 recorded panels");
    // The sentence says what the count is a fact about, so it cannot be read as a verdict.
    expect(research.detail).toContain("run no simulation");
  });

  it("counts coverage as available even when the two scans and the hourly series are absent", () => {
    // Coverage inventories the snapshot itself, which exists whenever the page renders.
    expect(lineOf(NONE_RECORDED, "research").state).toBe("1 of 4 recorded panels");
  });

  it("states the authorization with the classifier's label and the evidence gap", () => {
    const simulation = lineOf(ALL_RECORDED, "simulation");

    expect(simulation.state).toBe(CAPABILITY_LABEL["research-only"]);
    expect(simulation.detail).toContain("data/registry/registry.json");
  });

  it("says newest when the link chose the newest file", () => {
    expect(lineOf(ALL_RECORDED, "data").detail).toContain("The newest recorded file");
  });

  it("stops claiming newest when a result link pinned an older day", () => {
    // The defect this guards: a result hands over the exact day its position ran on, so this
    // page can be reading 2026-12-02 while 2026-12-04 sits in the catalogue. Saying "the newest
    // recorded file is 2026-12-02" would be false, and falsely reassuring — the reader would
    // believe the figures came from the freshest evidence available.
    const older = subjectLines({
      ...INPUT,
      recordings: ALL_RECORDED,
      date: "2026-12-02",
      newestDate: "2026-12-04",
    })[0];
    if (older === undefined) throw new Error("expected a data line");

    expect(older.detail).not.toContain("The newest recorded file");
    expect(older.detail).toContain("2026-12-02 is the snapshot this link named");
    // The newer file is named, so the reader knows what they are not reading.
    expect(older.detail).toContain("2026-12-04");
  });
});
