import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LabView } from "../../../../app/src/pages/judge-lab/LabView.js";
import { CheckRow } from "../../../../app/src/pages/judge-lab/CheckRow.js";
import { JUDGE_CHECKS, runLab } from "../../../../app/src/pages/judge-lab/checks.js";
import { CONTEXT } from "./fixture.js";
import type { LabReport } from "../../../../app/src/pages/judge-lab/checks.js";

/**
 * The judge lab, rendered — before a run and after one.
 *
 * ## What this file is really guarding
 *
 * The page's claim is that every number is produced by the click. So the assertions
 * before the click are all absences: no pass count, no percentage, no hash, no
 * elapsed time. Six grey rows with `—` in them would be the failure this page is
 * written to avoid, because a dash in a value column reads as a failed check rather
 * than as one that has not run.
 *
 * After the click the assertions are the opposite, and they come from a real run
 * against the committed snapshots — the same `runLab` the button calls.
 */

/** Text content with the entities React emits turned back into characters. */
function text(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

const noop = () => {
  /* the view is rendered, never clicked */
};

function render(report: LabReport | null, extra: Partial<Parameters<typeof LabView>[0]> = {}) {
  return renderToStaticMarkup(
    <LabView report={report} running={false} targetCount={2} skipped={[]} onRun={noop} {...extra} />,
  );
}

const BEFORE = render(null);
const BEFORE_TEXT = text(BEFORE);

describe("before the first run", () => {
  it("offers the button and nothing that looks like a result", () => {
    expect(BEFORE_TEXT).toContain("Run the six checks");
    expect(BEFORE).toContain("<button");
  });

  it("shows no pass count, because none has been computed", () => {
    expect(BEFORE_TEXT).not.toContain("passed");
    expect(BEFORE_TEXT).not.toMatch(/\d of \d/);
  });

  it("shows no elapsed time, which is the one thing a stored answer cannot fake", () => {
    expect(BEFORE_TEXT).not.toContain(" ms");
    expect(BEFORE_TEXT).not.toMatch(/\d+\.\d ms/);
  });

  it("shows no hash and no percentage", () => {
    expect(BEFORE_TEXT).not.toContain("sha256");
    expect(BEFORE_TEXT).not.toMatch(/-?\d+\.\d{2}%/);
  });

  it("renders no check rows, so there are no dashes in a value column", () => {
    // The em dash is a legitimate character in the prose above (it separates a clause).
    // What must not appear is one in a *value* column, where it would read as a check
    // that failed rather than one that has not run.
    expect(BEFORE).not.toContain("check__values");
    expect(BEFORE).not.toContain("check__actual");
    expect(BEFORE).not.toContain('data-passed');
  });

  it("says what was loaded rather than what was checked", () => {
    expect(BEFORE_TEXT).toContain("Ready. 2 committed snapshots loaded.");
  });

  it("says nothing is precomputed, which is the claim the button exists to make", () => {
    expect(BEFORE_TEXT).toContain("Nothing is precomputed");
    expect(BEFORE_TEXT).toContain("every number below is produced by this click");
  });

  it("names the engine the checks use, so the row is not anonymous arithmetic", () => {
    // The prose refers to the command by name, not to a specific file, so it says
    // `npm run verify` without the `--` separator a pasteable invocation needs.
    expect(BEFORE_TEXT).toContain("npm run verify");
    expect(BEFORE_TEXT).toContain("data/snapshots/");
  });

  it("says what the checks do not cover, and links to the page that does", () => {
    expect(BEFORE_TEXT).toContain("They do not tell you whether the model");
    expect(BEFORE).toContain('href="#/methodology"');
  });
});

describe("the running state", () => {
  it("disables the button, so a second click cannot start a second run", () => {
    const html = render(null, { running: true });

    expect(html).toContain("disabled");
    expect(text(html)).toContain("Running…");
  });
});

describe("the skipped snapshots", () => {
  it("says which files were dropped and why, rather than quietly checking fewer", () => {
    const html = render(null, {
      skipped: ["USDT / USDC (4sC7TFs m…) on 2026-12-02 has no known fee tier."],
    });

    expect(text(html)).toContain("USDT / USDC");
    expect(text(html)).toContain("has no known fee tier");
  });

  it("names the date, so two snapshots of one pool are two distinguishable sentences", () => {
    // PancakeSwap has no configured tier, and it is committed on two dates. Without
    // the date the panel prints the same sentence twice and the reader cannot tell
    // whether one file was skipped or two.
    const html = render(null, {
      skipped: [
        "USDT / USDC (4sC7TFs m…) on 2026-12-02 has no known fee tier.",
        "USDT / USDC (4sC7TFs m…) on 2026-12-04 has no known fee tier.",
      ],
    });

    expect(text(html)).toContain("2026-12-02");
    expect(text(html)).toContain("2026-12-04");
  });

  it("renders nothing when every snapshot was usable", () => {
    expect(BEFORE).not.toContain("lab__skipped");
  });
});

describe("after a run", () => {
  let report: LabReport;
  let html: string;
  let plain: string;

  // One real run, shared by this block: the same call the button makes.
  const ready = runLab(CONTEXT).then((next) => {
    report = next;
    html = render(next);
    plain = text(html);
  });

  it("renders one row per check, in the runner's order", async () => {
    await ready;

    expect(html.match(/class="check"/g) ?? []).toHaveLength(6);
    for (const check of JUDGE_CHECKS) {
      expect(plain).toContain(check.name);
    }
  });

  it("reports the pass count and the elapsed time in the summary", async () => {
    await ready;

    expect(plain).toContain(`${report.passed} of ${report.total} passed in`);
    expect(plain).toContain(" ms.");
  });

  it("shows every measured value as visible text, never behind a tooltip", async () => {
    await ready;

    for (const result of report.results) {
      expect(plain).toContain(result.outcome.actual);
      expect(plain).toContain(result.outcome.expected);
      expect(plain).toContain(result.outcome.detail);
    }
    expect(html).not.toContain("<title>");
  });

  it("times every row, because a stored answer could not", async () => {
    await ready;

    for (const result of report.results) {
      expect(plain).toContain(`${result.elapsedMs.toFixed(1)} ms`);
    }
  });

  it("marks each row with a word as well as a glyph, so colour is never the only cue", async () => {
    await ready;

    for (const result of report.results) {
      expect(html).toContain(
        `aria-label="${result.name}: ${result.outcome.passed ? "passed" : "failed"}"`,
      );
    }
  });

  it("offers a second run once a report exists", async () => {
    await ready;

    expect(plain).toContain("Run again");
    expect(plain).not.toContain("Run the six checks");
  });

  it("replaces the before-prose rather than stacking on it", async () => {
    await ready;

    expect(html).not.toContain("Nothing is precomputed");
    expect(html).toContain("lab__results");
  });
});

describe("a red row", () => {
  const failed: LabReport = {
    passed: 0,
    total: 1,
    elapsedMs: 1.2,
    results: [
      {
        id: "synthetic",
        name: "A check that failed",
        why: "Because it was asked to.",
        elapsedMs: 1.2,
        outcome: {
          passed: false,
          actual: "no such case",
          expected: "a real case",
          detail: "No width on any committed snapshot earned a positive net.",
        },
      },
    ],
  };

  it("says why it is red, in the sentence the check computed", () => {
    const plain = text(render(failed));

    expect(plain).toContain("No width on any committed snapshot");
    expect(plain).toContain("no such case");
  });

  it("marks the row as failed for a screen reader", () => {
    const html = render(failed);

    expect(html).toContain('data-passed="false"');
    expect(html).toContain('aria-label="A check that failed: failed"');
  });

  it("still shows the expected value, so the reader can see what was wanted", () => {
    expect(text(render(failed))).toContain("expected a real case");
  });
});

describe("CheckRow on its own", () => {
  const report: LabReport = {
    passed: 1,
    total: 1,
    elapsedMs: 2.4,
    results: [
      {
        id: "one",
        name: "A passing check",
        why: "To prove the row renders.",
        elapsedMs: 2.4,
        outcome: { passed: true, actual: "-5.72%", expected: "-5.72%", detail: "It matched." },
      },
    ],
  };

  it("renders the claim, the value, the expectation, the detail and the reason", () => {
    const plain = text(renderToStaticMarkup(<CheckRow result={report.results[0]!} />));

    expect(plain).toContain("A passing check");
    expect(plain).toContain("-5.72%");
    expect(plain).toContain("expected -5.72%");
    expect(plain).toContain("It matched.");
    expect(plain).toContain("To prove the row renders.");
    expect(plain).toContain("2.4 ms");
  });

  it("shows a tick and the word passed, so the glyph is not the only cue", () => {
    const html = renderToStaticMarkup(<CheckRow result={report.results[0]!} />);

    expect(html).toContain("✓");
    expect(html).toContain("passed");
  });
});

describe("the page is English", () => {
  it("carries no Indonesian wording anywhere on the surface", async () => {
    const after = text(render(await runLab(CONTEXT)));

    for (const word of [
      "dari",
      "atau",
      "tidak",
      "dengan",
      "adalah",
      "bukan",
      "jika",
      "kenapa",
      "uji",
    ]) {
      expect(`${BEFORE_TEXT} ${after}`.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
