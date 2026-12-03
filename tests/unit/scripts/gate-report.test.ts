import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { renderSummary, renderTable } from "../../../scripts/lib/gate-report.mjs";

/**
 * The table a human reads to decide whether the product can be built.
 *
 * ## Why table layout is tested at all
 *
 * The output of `npm run gates` is pasted into `docs/gates.md` and read by
 * someone making a go/no-go decision. A table whose columns do not line up, or
 * whose PASS/FAIL word is truncated, is a table that gets misread. More
 * importantly, the verdict word is derived from `pass` in exactly one place, so
 * this file asserts that a failing gate never prints "PASS".
 *
 * ## Why trailing whitespace is asserted absent
 *
 * The output is pasted into a commit. Trailing spaces survive the paste, show up
 * in `git diff --check`, and make every subsequent line look changed.
 */

const PASSING = [
  { id: "G1", pass: true, evidence: "ratio 1.0340 inside 0.3–3" },
  { id: "G4", pass: true, evidence: "20 pools qualify" },
];

const MIXED = [
  { id: "G1", pass: true, evidence: "ratio 1.0340" },
  { id: "G2", pass: false, evidence: "0 of 12 non-null across 7 DEXes" },
];

describe("renderTable", () => {
  it("prints a header row naming the three columns", () => {
    const table = renderTable(MIXED);
    expect(table.split("\n")[0]).toContain("Gate");
    expect(table.split("\n")[0]).toContain("Verdict");
    expect(table.split("\n")[0]).toContain("Evidence");
  });

  it("prints PASS for a passing gate and FAIL for a failing one", () => {
    const lines = renderTable(MIXED).split("\n");

    expect(lines[1]).toContain("PASS");
    expect(lines[2]).toContain("FAIL");
  });

  it("never prints PASS for a failing gate, whatever the evidence says", () => {
    // The verdict word comes from `pass`, not from the evidence text. A gate whose
    // evidence happens to contain "PASS" must still print FAIL. Asserting
    // `toContain("PASS")` would be vacuous here, so the column is read by position.
    const table = renderTable([{ id: "G2", pass: false, evidence: "PASS was not earned" }]);
    const row = table.split("\n")[1]!;
    const [, verdictCell] = row.trim().split(/\s{2,}/);

    expect(verdictCell).toBe("FAIL");
  });

  it("carries the full evidence string, so nothing is truncated", () => {
    const long = "0 of 12 non-null across 7 DEXes, including humidifi and manifest";
    expect(renderTable([{ id: "G2", pass: false, evidence: long }])).toContain(long);
  });

  it("aligns the verdict column across rows", () => {
    const lines = renderTable(MIXED).split("\n").slice(1);
    const starts = lines.map((line) => line.search(/\b(?:PASS|FAIL)\b/));

    expect(starts[0]).toBe(starts[1]);
  });

  it("emits no trailing whitespace, which would show up in every later diff", () => {
    for (const line of renderTable(MIXED).split("\n")) {
      expect(line).toBe(line.trimEnd());
    }
  });

  it("renders a single row without a separator column artifact", () => {
    expect(renderTable(PASSING).split("\n")).toHaveLength(3);
  });

  it("returns just the header for no verdicts, rather than an empty string", () => {
    const table = renderTable([]);
    expect(table).toContain("Gate");
    expect(table.split("\n")).toHaveLength(1);
  });
});

describe("renderSummary", () => {
  it("says all five passed when they did", () => {
    const text = renderSummary({ passed: 5, failed: 0, allPassed: true }, 42);
    expect(text).toContain("All five gates passed");
    expect(text).toContain("42 API call(s)");
  });

  it("names a failure as a finding, not an error to hide", () => {
    // The Phase 0 run produced two genuine FAILs, and both narrowed the product.
    // Copy that treats that as a crash invites someone to "fix" it by weakening
    // the criterion.
    const text = renderSummary({ passed: 3, failed: 2, allPassed: false }, 63);
    expect(text).toContain("3 passed, 2 failed");
    expect(text).toContain("not an error to hide");
  });

  it("always states the call cost, so the monthly budget stays visible", () => {
    expect(renderSummary({ passed: 5, failed: 0, allPassed: true }, 7)).toContain("7 API call(s)");
  });
});

describe("the script's claims about itself", () => {
  const source = readFileSync("scripts/gates.mjs", "utf8");

  it("documents the command that runs it", () => {
    expect(source).toContain("npm run gates");
  });

  it("writes the evidence file the runbook tells the reader to open", () => {
    expect(source).toContain("gates.json");
  });

  it("distinguishes an unmeasurable gate from a failed one in its exit code", () => {
    // 1 means "measured, and the answer was no". 2 means "could not measure".
    // Conflating them would let a network error pass as a finding.
    expect(source).toContain("return 2");
    expect(source).toContain("return summary.allPassed ? 0 : 1");
  });

  it("refuses to spend API quota unless the run is asked for", () => {
    // A key in `.env` means an accidental invocation costs real budget. The dry
    // run is the default so that no import, test, or stray `npm run gates` can
    // spend a call.
    expect(source).toContain("--run");
    expect(source).toContain("printDryRun");
    expect(source).toContain("if (!shouldRun())");
  });

  it("loads the key from .env, because npm does not inherit the file", () => {
    expect(source).toContain("loadEnvFile");
  });

  it("sends the key in a header via the shared client, never in a URL", () => {
    expect(source).toContain("createClient");
    expect(source).not.toContain("x_cg_pro_api_key=");
  });

  it("caps the run so a paging bug cannot spend the monthly budget", () => {
    expect(source).toContain("maxCalls");
    expect(source).toContain("requestsPerSecond");
  });
});
