import { describe, it, expect } from "vitest";

import { JUDGE_CHECKS, runLab } from "../../../../app/src/pages/judge-lab/checks.js";
import { FEE_CHECKS } from "../../../../app/src/pages/judge-lab/check-fee.js";
import { HASH_CHECKS } from "../../../../app/src/pages/judge-lab/check-hash.js";
import { IL_CHECKS } from "../../../../app/src/pages/judge-lab/check-il.js";
import { buttonLabel, summaryText } from "../../../../app/src/pages/judge-lab/lab-copy.js";
import { CONTEXT, EMPTY_CONTEXT } from "./fixture.js";
import type { LabReport } from "../../../../app/src/pages/judge-lab/checks.js";

/**
 * The runner, and the two strings the run bar says.
 *
 * ## Why the elapsed column is tested at all
 *
 * "Fast" is part of what the page claims, and it is the one claim a screenshot of
 * precomputed answers could not make. So the assertions are that every row carries a
 * number, that the numbers are finite and non-negative, and that the total is at least
 * as large as its largest row — a total that came out smaller would mean the clock was
 * read in the wrong order.
 *
 * The absolute values are deliberately not pinned: a slower machine must not fail the
 * suite. What is pinned is the shape.
 *
 * ## Why the copy lives in a module
 *
 * Before a run there must be no pass count on screen. `summaryText(null, …)` is the
 * only branch that can be reached before a report exists, and it says what was loaded
 * rather than how many checks passed.
 */

describe("the check list", () => {
  it("has exactly six, in the order the brief lists them", () => {
    expect(JUDGE_CHECKS).toHaveLength(6);
    expect(JUDGE_CHECKS.map((check) => check.id)).toEqual([
      "il-constant-product",
      "il-converges",
      "fee-zero-out-of-range",
      "costs-flip-sign",
      "snapshot-hash",
      "recompute-hash",
    ]);
  });

  it("is the three modules concatenated, with nothing dropped or duplicated", () => {
    expect(JUDGE_CHECKS).toEqual([...IL_CHECKS, ...FEE_CHECKS, ...HASH_CHECKS]);

    const ids = JUDGE_CHECKS.map((check) => check.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("runLab", () => {
  it("produces one row per check, in order", async () => {
    const report = await runLab(CONTEXT);

    expect(report.results).toHaveLength(6);
    expect(report.results.map((result) => result.id)).toEqual(JUDGE_CHECKS.map((check) => check.id));
  });

  it("carries the claim and the reason onto every row", async () => {
    const report = await runLab(CONTEXT);

    for (const result of report.results) {
      expect(result.name.length).toBeGreaterThan(0);
      expect(result.why.length).toBeGreaterThan(0);
      expect(result.outcome.detail.length).toBeGreaterThan(0);
    }
  });

  it("times every row, to one decimal", async () => {
    const report = await runLab(CONTEXT);

    for (const result of report.results) {
      expect(Number.isFinite(result.elapsedMs)).toBe(true);
      expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
      // One decimal: a microsecond is not a claim anyone reads.
      expect(Math.round(result.elapsedMs * 10) / 10).toBe(result.elapsedMs);
    }
  });

  it("reports a total that is at least as large as its largest row", async () => {
    const report = await runLab(CONTEXT);
    const largest = Math.max(...report.results.map((result) => result.elapsedMs));

    expect(report.elapsedMs).toBeGreaterThanOrEqual(largest);
  });

  it("passes four of six, because the two rows that need the engine cannot run", async () => {
    // Every row is a claim about a real file; if one is red, either the engine or the
    // snapshot is wrong and the page must say so rather than be made green.
    //
    // Two rows reach the engine — the receipt row issues one, and the cost-flip row runs
    // `simulate` twice per width — and both require an `Authorization` that only
    // `classify()` can produce. No registry exists in this repository, so the gates the
    // page computes are all refusals and both rows report cannot run. That is the correct
    // state: a green tick there would claim a mechanism was identified when nothing was
    // checked.
    //
    // The other four are arithmetic over committed files — the two IL identities, the
    // out-of-range fee, and the snapshot hash — and they do not need an authorization
    // because they do not run the engine on a position.
    const report = await runLab(CONTEXT);

    expect(report.passed).toBe(4);
    expect(report.total).toBe(6);
  });

  it("says why the receipt row could not run, rather than leaving it unexplained", async () => {
    const report = await runLab(CONTEXT);
    const receiptRow = report.results.find((result) => result.id === "recompute-hash")!;

    expect(receiptRow.outcome.passed).toBe(false);
    expect(receiptRow.outcome.detail).toContain("R01");
    expect(receiptRow.outcome.detail).toContain("No receipt is minted without a classification");
  });

  it("says why the cost-flip row could not run, in the same terms", async () => {
    const report = await runLab(CONTEXT);
    const flipRow = report.results.find((result) => result.id === "costs-flip-sign")!;

    expect(flipRow.outcome.passed).toBe(false);
    expect(flipRow.outcome.detail).toContain("R01");
    expect(flipRow.outcome.detail).toContain("Cannot run the engine");
  });

  it("counts only the rows that passed", async () => {
    const report = await runLab(CONTEXT);

    expect(report.passed).toBe(report.results.filter((result) => result.outcome.passed).length);
  });

  it("turns a thrown check into a red row and keeps the others", async () => {
    // A page that showed nothing because one check hit an edge case would be worse
    // than one showing five greens and one red with the message.
    //
    // With the refusing gate the two engine rows report a refusal rather than reaching
    // the hasher, so only check 5 throws here. The property under test is unchanged: the
    // throw is contained, named, and the other rows keep their verdicts.
    const report = await runLab({
      ...CONTEXT,
      hasher: () => {
        throw new Error("hasher exploded on purpose");
      },
    });

    const broken = report.results.filter((result) => result.outcome.detail === "hasher exploded on purpose");

    expect(report.results).toHaveLength(6);
    expect(broken).toHaveLength(1);
    expect(report.passed).toBe(3);
    for (const result of broken) {
      expect(result.outcome.passed).toBe(false);
      expect(result.outcome.actual).toBe("—");
      expect(result.outcome.expected).toBe("a check that runs");
    }
  });

  it("keeps the rows that did not throw green, so one failure does not condemn the rest", async () => {
    const report = await runLab({
      ...CONTEXT,
      hasher: () => {
        throw new Error("hasher exploded on purpose");
      },
    });

    for (const result of report.results.filter((row) => row.id.startsWith("il-"))) {
      expect(result.outcome.passed).toBe(true);
    }
  });

  it("fails every row with a reason when nothing is loaded", async () => {
    const report = await runLab(EMPTY_CONTEXT);

    expect(report.passed).toBe(0);
    expect(report.total).toBe(6);
    for (const result of report.results) {
      expect(result.outcome.passed).toBe(false);
      expect(result.outcome.actual).toBe("—");
      expect(result.outcome.detail).toContain("No committed snapshot");
    }
  });

  it("is deterministic apart from the clock: two runs give the same verdicts", async () => {
    const first = await runLab(CONTEXT);
    const second = await runLab(CONTEXT);
    const verdicts = (report: LabReport) =>
      report.results.map((result) => `${result.id}:${String(result.outcome.passed)}`);

    expect(verdicts(second)).toEqual(verdicts(first));
    expect(second.passed).toBe(first.passed);
  });
});

describe("buttonLabel", () => {
  const report: LabReport = { results: [], passed: 0, total: 6, elapsedMs: 1 };

  it("invites the first run before anything has been run", () => {
    expect(buttonLabel(null, false)).toBe("Run the six checks");
  });

  it("says it is running while it is running", () => {
    expect(buttonLabel(null, true)).toBe("Running…");
  });

  it("offers a second run once a report exists", () => {
    expect(buttonLabel(report, false)).toBe("Run again");
  });

  it("prefers the running state over the report state, so a re-run reads as busy", () => {
    expect(buttonLabel(report, true)).toBe("Running…");
  });
});

describe("summaryText", () => {
  const report: LabReport = { results: [], passed: 5, total: 6, elapsedMs: 73.46 };

  it("states what was loaded before a run, never a pass count", () => {
    const text = summaryText(null, 2);

    expect(text).toBe("Ready. 2 committed snapshots loaded.");
    expect(text).not.toContain("passed");
    expect(text).not.toContain("0 of");
  });

  it("uses the singular for one snapshot, because the page can drop pools", () => {
    expect(summaryText(null, 1)).toBe("Ready. 1 committed snapshot loaded.");
  });

  it("reports the pass count and the elapsed time after a run", () => {
    expect(summaryText(report, 2)).toBe("5 of 6 passed in 73.5 ms.");
  });

  it("never prints an unrounded time", () => {
    expect(summaryText({ ...report, elapsedMs: 100 }, 2)).toBe("5 of 6 passed in 100.0 ms.");
  });

  it("is English, like the rest of the surface", () => {
    const text = `${buttonLabel(null, false)} ${summaryText(null, 2)} ${summaryText(report, 2)}`;

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah"]) {
      expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
