import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { DiagnosisPanel } from "../../../../app/src/pages/result/DiagnosisPanel.js";
import { diagnosisPanel } from "../../../../app/src/pages/result/diagnosis-lines.js";
import type {
  PositionDiagnosis,
  ScoreAudit,
  WidthSensitivity,
} from "../../../../core/types/diagnosis.js";

/**
 * The audit panel as it actually renders.
 *
 * ## What only a render can catch
 *
 * `diagnosis-copy.test.ts` proves the sentences exist and `diagnosis-lines.test.ts`
 * proves they reach the panel's data. This proves they reach the page — not inside a
 * `title`, not behind a toggle — and that they do not borrow the class the card's own
 * figure lines use. That last one matters because `result-card-render.test.tsx`
 * counts `.assumption` paragraphs to prove seven figures produce seven claims.
 *
 * ## The contract, asserted on the markup
 *
 * The panel's risk is drifting into advice. The rendered HTML is therefore checked
 * for recommendation wording as well as for its figures.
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

function render(diagnosis: PositionDiagnosis | null): string {
  return renderToStaticMarkup(<DiagnosisPanel panel={diagnosisPanel(diagnosis)} />);
}

describe("the audit panel renders", () => {
  it("shows its heading and its disclosure", () => {
    const html = render(DIAGNOSIS);

    expect(html).toContain("What this score is made of");
    expect(html).toContain("reweights nothing");
  });

  it("prints the redundancy as a share of the scale", () => {
    const html = render(DIAGNOSIS);

    expect(html).toContain("85 of 100 points rest on independent evidence");
  });

  it("names both components and the ratio behind them", () => {
    const html = render(DIAGNOSIS);

    expect(html).toContain("Fee covers cost");
    expect(html).toContain("Cost ratio");
    expect(html).toContain("fee/costs = 72.48");
  });

  it("prints the saturation finding", () => {
    const html = render(DIAGNOSIS);

    expect(html).toContain("Fee covers cost (30/30)");
    expect(html).toContain("absence of evidence");
  });

  it("prints the width span and the cause", () => {
    const html = render(DIAGNOSIS);

    expect(html).toContain("31.7 points of movement from width alone");
    expect(html).toContain("Capital efficiency");
  });

  it("does not use the figure class, so the card's own line count stays meaningful", () => {
    const html = render(DIAGNOSIS);

    expect(html).not.toContain('class="assumption"');
    expect(html).toContain("diagnosis__line");
  });

  it("says the audit could not run rather than rendering nothing", () => {
    const html = render(null);

    expect(html).toContain("Not measured");
    expect(html).toContain("gap in the audit");
    expect(html).toContain("diagnosis__line--missing");
  });

  it("labels the group for a screen reader", () => {
    expect(render(DIAGNOSIS)).toContain('aria-label="Score audit"');
  });
});

describe("the rendered panel never gives advice", () => {
  it("uses no recommendation wording", () => {
    const html = render(DIAGNOSIS);

    expect(html).not.toMatch(/\bshould\b|\bchoose\b|\bpick\b|\brecommend/i);
    expect(html).not.toMatch(/\btry a wider\b|\buse a wider\b/i);
  });

  it("states that the sweep is not advice, so its absence elsewhere is explicit", () => {
    expect(render(DIAGNOSIS)).toContain("not advice about which width to use");
  });
});
