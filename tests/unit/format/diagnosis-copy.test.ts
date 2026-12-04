import { describe, expect, it } from "vitest";

import {
  auditLine,
  diagnosisLines,
  saturatedLine,
  widthCauseLine,
  widthLine,
} from "../../../core/format/diagnosis-copy.js";
import type {
  PositionDiagnosis,
  ScoreAudit,
  WidthSensitivity,
} from "../../../core/types/diagnosis.js";

/**
 * The audit's sentences.
 *
 * ## The line these tests draw
 *
 * Two things must be true of every sentence here and they pull in opposite
 * directions. It must be blunt enough to be worth printing — "45 of 100 points are
 * one quantity" is the actual size of the redundancy, and softening it to "some
 * components overlap" would be a footnote where a finding belongs. And it must never
 * turn into advice: the width sweep is a property of the *score*, and the sentence
 * has to say so, because a reader who took "the score rises with width" as "use a
 * wide range" would be acting on a model artefact.
 *
 * The banned-word test at the end is the guard on the second half.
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

function sensitivity(overrides: Partial<WidthSensitivity> = {}): WidthSensitivity {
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
    ...overrides,
  };
}

describe("auditLine", () => {
  it("states how much of the scale is independent, not just that two overlap", () => {
    const line = auditLine(audit());

    expect(line).toContain("85 of 100 points rest on independent evidence");
  });

  it("names both components and the ratio they share", () => {
    const line = auditLine(audit());

    expect(line).toContain("Fee covers cost");
    expect(line).toContain("Cost ratio");
    expect(line).toContain("fee/costs = 72.48");
  });

  it("says the two cannot disagree, which is the actual consequence", () => {
    expect(auditLine(audit())).toContain("cannot disagree");
  });

  it("reports the full scale when nothing is redundant", () => {
    // Printing "100 of 100" would read as a boast. The honest sentence says every
    // component measured something different.
    const line = auditLine(audit({ redundantPairs: [], redundantPoints: 0, independentPoints: 100 }));

    expect(line).toContain("every component");
    expect(line).toContain("different quantity");
    expect(line).not.toContain("100 of 100");
  });
});

describe("saturatedLine", () => {
  it("calls full marks an absence of evidence rather than a strength", () => {
    // "Fee covers cost 30/30" reads as a strength and is actually a constant. The
    // sentence has to say which one it is.
    const line = saturatedLine(audit());

    expect(line).toContain("Fee covers cost (30/30)");
    expect(line).toContain("absence of evidence, not a strength");
  });

  it("says the component could not separate two ranges", () => {
    expect(saturatedLine(audit())).toContain("could not separate two ranges");
  });

  it("returns null when nothing scored its ceiling", () => {
    // A line that printed for every run would be decoration.
    expect(saturatedLine(audit({ saturated: [] }))).toBeNull();
  });

  it("pluralises when several components are saturated", () => {
    const line = saturatedLine(
      audit({
        saturated: [
          { id: "feeCoversCost", points: 30, max: 30 },
          { id: "drawdown", points: 20, max: 20 },
        ],
      }),
    );

    expect(line).toContain("they could not separate");
  });
});

describe("widthLine", () => {
  it("reports the span, which is the size of the width effect", () => {
    const line = widthLine(sensitivity());

    expect(line).toContain("31.7 points of movement from width alone");
  });

  it("says where the score stops moving instead of naming a best width", () => {
    // The plateau is the honest shape: the score tops out once every close is in
    // range. Reporting the turning point as "best" would be a recommendation.
    const line = widthLine(sensitivity());

    expect(line).toContain("stops moving at ±40%");
    expect(line).toContain("92.2 at the widest width swept");
    expect(line).not.toContain("best");
  });

  it("says the score never falls when the sweep is monotone", () => {
    expect(widthLine(sensitivity())).toContain("never falls as the range widens");
  });

  it("does not claim monotonicity when the sweep is not monotone", () => {
    const line = widthLine(sensitivity({ monotone: false }));

    expect(line).toContain("does not rise evenly");
    expect(line).not.toContain("never falls");
  });

  it("reports a top-out when the maximum is the widest width", () => {
    const line = widthLine(
      sensitivity({ plateaus: false, bestAtWidest: true, max: { total: 92.2, widthPct: 99 } }),
    );

    expect(line).toContain("tops out at 92.2 at ±99%");
  });
});

describe("widthCauseLine", () => {
  it("names the missing capital-efficiency term as the cause", () => {
    const line = widthCauseLine();

    expect(line).toContain("Capital efficiency");
    expect(line).toContain("tick-level liquidity");
  });

  it("says the sweep is a property of the score, not advice", () => {
    // Without this the width line reads as "wider is better". It is not; it is a
    // statement about what the model can see.
    expect(widthCauseLine()).toContain("not advice about which width to use");
  });
});

describe("diagnosisLines", () => {
  it("puts the audit first, then saturation, then width", () => {
    // The order is the argument: the redundancy claim is what the rest qualifies.
    const lines = diagnosisLines({ audit: audit(), widthSensitivity: sensitivity() });

    expect(lines[0]).toContain("independent evidence");
    expect(lines[1]).toContain("absence of evidence");
    expect(lines[2]).toContain("width alone");
    expect(lines[3]).toContain("Capital efficiency");
  });

  it("omits the saturation line when nothing was saturated", () => {
    const lines = diagnosisLines({
      audit: audit({ saturated: [] }),
      widthSensitivity: sensitivity(),
    });

    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("width alone");
  });

  it("omits the width lines when the sweep could not run", () => {
    // A sweep that did not happen must not be described. The audit alone is still a
    // complete finding.
    const lines = diagnosisLines({ audit: audit(), widthSensitivity: null });

    expect(lines).toHaveLength(2);
    expect(lines.every((line) => !line.includes("width alone"))).toBe(true);
  });
});

describe("the audit never gives advice", () => {
  it("uses no recommendation wording in any sentence", () => {
    // The guard on the half of this feature most likely to drift. A "try a wider
    // range" sentence would pass every numeric test in this directory.
    const diagnosis: PositionDiagnosis = { audit: audit(), widthSensitivity: sensitivity() };
    const sentences = [
      ...diagnosisLines(diagnosis),
      auditLine(audit({ redundantPairs: [], independentPoints: 100 })),
      saturatedLine(audit({ saturated: [] })) ?? "",
    ];

    for (const sentence of sentences) {
      expect(sentence).not.toMatch(/\bshould\b|\bchoose\b|\bpick\b|\brecommend/i);
      expect(sentence).not.toMatch(/\btry\b|\buse a wider\b|\bbetter range\b/i);
    }
  });

  it("keeps its subject on the score, not on the position", () => {
    // The one-question contract: a verdict is about the range. This panel makes no
    // verdict at all, so it must not borrow the language of one.
    const sentences = diagnosisLines({ audit: audit(), widthSensitivity: sensitivity() });

    for (const sentence of sentences) {
      expect(sentence).not.toMatch(/your range is|this range is|the range is (good|bad)/i);
    }
  });
});
