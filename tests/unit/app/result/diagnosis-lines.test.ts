import { describe, expect, it } from "vitest";

import { diagnosisPanel } from "../../../../app/src/pages/result/diagnosis-lines.js";
import type {
  PositionDiagnosis,
  ScoreAudit,
  WidthSensitivity,
} from "../../../../core/types/diagnosis.js";

/**
 * The audit panel's lines, as data.
 *
 * ## What is being protected
 *
 * A panel that rendered nothing when the audit could not run would be
 * indistinguishable from one that ran and found no redundancy — and "this score has
 * no redundancy" is a real finding this product could otherwise be misread as
 * making. So the unavailable state carries a sentence, and it says plainly that the
 * gap is in the audit rather than in the position.
 */

function audit(overrides: Partial<ScoreAudit> = {}): ScoreAudit {
  return {
    total: 73.8,
    max: 100,
    redundantPairs: [
      { a: "feeCoversCost", b: "costRatio", ratio: 72.483, pointsTogether: 45 },
    ],
    saturated: [{ id: "feeCoversCost", points: 30, max: 30 }],
    redundantPoints: 15,
    independentPoints: 85,
    ...overrides,
  };
}

function sensitivity(): WidthSensitivity {
  return {
    points: [
      { widthPct: 1, total: 60.5 },
      { widthPct: 40, total: 92.2 },
      { widthPct: 99, total: 92.2 },
    ],
    min: { total: 60.5, widthPct: 1 },
    max: { total: 92.2, widthPct: 40 },
    widest: { total: 92.2, widthPct: 99 },
    monotone: true,
    bestAtWidest: false,
    plateaus: true,
    span: 31.7,
  };
}

const DIAGNOSIS: PositionDiagnosis = { audit: audit(), widthSensitivity: sensitivity() };

describe("the loaded panel", () => {
  it("carries every sentence the copy module produced, in order", () => {
    const panel = diagnosisPanel(DIAGNOSIS);

    expect(panel.lines).toHaveLength(4);
    expect(panel.lines[0]?.text).toContain("independent evidence");
    expect(panel.lines[3]?.text).toContain("Capital efficiency");
  });

  it("marks every line as a finding, so none is styled as missing", () => {
    const panel = diagnosisPanel(DIAGNOSIS);

    expect(panel.lines.every((line) => line.kind === "finding")).toBe(true);
  });

  it("gives each line a distinct key", () => {
    // Duplicate keys make React drop lines silently, and a dropped line here would
    // remove the caveat rather than a decoration.
    const keys = diagnosisPanel(DIAGNOSIS).lines.map((line) => line.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("still reports the audit when the width sweep could not run", () => {
    const panel = diagnosisPanel({ audit: audit(), widthSensitivity: null });

    expect(panel.lines).toHaveLength(2);
    expect(panel.lines[0]?.text).toContain("independent evidence");
  });
});

describe("the unavailable panel", () => {
  it("says the audit could not run rather than showing nothing", () => {
    const panel = diagnosisPanel(null);

    expect(panel.lines).toHaveLength(1);
    expect(panel.lines[0]?.text).toContain("Not measured");
  });

  it("says the gap is in the audit, not in the position", () => {
    // A reader who thought the failure was about their range would draw a conclusion
    // the tool never measured.
    const panel = diagnosisPanel(null);

    expect(panel.lines[0]?.text).toContain("gap in the audit");
  });

  it("marks the line as unavailable so it cannot be styled as a finding", () => {
    expect(diagnosisPanel(null).lines[0]?.kind).toBe("unavailable");
  });

  it("prints no figures at all", () => {
    expect(diagnosisPanel(null).lines[0]?.text).not.toContain("$");
    expect(diagnosisPanel(null).lines[0]?.text).not.toContain("points");
  });
});
