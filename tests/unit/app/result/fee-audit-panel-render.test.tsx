import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FeeAuditPanel } from "../../../../app/src/pages/result/FeeAuditPanel.js";
import { feeAuditPanel } from "../../../../app/src/pages/result/fee-audit-lines.js";
import type { FeeAuditState } from "../../../../app/src/pages/result/useFeeAudit.js";
import type { FeeAudit, FeeAuditOutcome } from "../../../../core/types/fee-audit.js";

/**
 * The fee audit panel as it actually renders.
 *
 * ## What only a render can catch
 *
 * `fee-audit-copy.test.ts` proves the sentences exist and `fee-audit-lines.test.ts`
 * proves they reach the panel's data. This proves they reach the page — not inside a
 * `title`, not behind a toggle — and that they do not borrow the class the card's own
 * figure lines use. That last one matters because `result-card-render.test.tsx`
 * counts `.assumption` paragraphs to prove seven figures produce seven claims.
 *
 * ## The contract, asserted on the markup
 *
 * The panel's risk is drifting into advice about the range. The rendered HTML is
 * therefore checked for recommendation wording as well as for its figures.
 */

function audit(overrides: Partial<FeeAudit> = {}): FeeAudit {
  return {
    kind: "audit",
    gap: {
      estimatedUsd: 15.3942,
      measuredUsd: 10.9869,
      gapUsd: -4.4073,
      ratio: 0.7137,
      complete: false,
    },
    measured: {
      volumeInBandUsd: 78_092_340,
      volumeInBandShare: 0.5109,
      feeUsd: 10.9869,
      coverage: {
        cause: "prefix",
        ratio: 0.6937,
        clamped: 0.6937,
        exceededOne: false,
        excessFraction: 0,
        tapeVolumeUsd: 152_855_368,
        candleVolumeUsd: 220_380_839,
      },
      complete: false,
    },
    lower: 66.9148,
    upper: 124.2704,
    day: "2026-12-03",
    ...overrides,
  };
}

function ready(outcome: FeeAuditOutcome): FeeAuditState {
  return { status: "ready", outcome };
}

function render(state: FeeAuditState): string {
  return renderToStaticMarkup(<FeeAuditPanel panel={feeAuditPanel(state)} />);
}

describe("the fee audit panel renders", () => {
  it("shows its heading and its disclosure", () => {
    const html = render(ready(audit()));

    expect(html).toContain("Was this fee estimate right?");
    expect(html).toContain("one close per day");
  });

  it("names the day the tape covers, so the audited day is not taken for the window", () => {
    const html = render(ready(audit()));

    expect(html).toContain("2026-12-03");
  });

  it("prints both fees and declines to name a direction from a floor", () => {
    // The Orca ±30% case: the measured figure is a floor from 69.4% of the day, so a
    // ratio below 1 cannot establish which side of the model's figure the truth falls
    // on. The panel prints both amounts and says so.
    const html = render(ready(audit()));

    expect(html).toContain("$15.39");
    expect(html).toContain("$10.99");
    expect(html).not.toContain("overcharged");
    expect(html).toContain("cannot establish the direction");
  });

  it("hedges the measured figure, because the tape is a prefix", () => {
    expect(render(ready(audit()))).toContain("at least $10.99");
  });

  it("discloses the tape's coverage", () => {
    const html = render(ready(audit()));

    expect(html).toContain("69.4%");
    expect(html).toContain("a floor, not a total");
  });

  it("says it is reading the tape rather than rendering nothing", () => {
    const html = render({ status: "loading" });

    expect(html).toContain("Reading the recorded trades");
    expect(html).toContain("fee-audit__line--pending");
  });

  it("says the tape could not be read, and that the card's figure still stands", () => {
    const html = render({ status: "error", message: "HTTP 500" });

    expect(html).toContain("could not be read");
    expect(html).toContain("still the model&#x27;s estimate");
    expect(html).toContain("fee-audit__line--missing");
  });

  it("says no tape was recorded rather than showing an empty measurement", () => {
    const html = render(ready({ kind: "unavailable", reason: "no-tape" }));

    expect(html).toContain("no trade tape is recorded");
    expect(html).toContain("fee-audit__line--missing");
  });

  it("does not use the figure class, so the card's own line count stays meaningful", () => {
    const html = render(ready(audit()));

    expect(html).not.toContain('class="assumption"');
    expect(html).toContain("fee-audit__line");
  });

  it("labels the group for a screen reader", () => {
    expect(render(ready(audit()))).toContain('aria-label="Fee audit"');
  });

  it("ties its heading to the section, so the landmark is named", () => {
    const html = render(ready(audit()));

    expect(html).toContain('aria-labelledby="fee-audit-heading"');
    expect(html).toContain('id="fee-audit-heading"');
  });
});

describe("the rendered panel never gives advice", () => {
  it("uses no recommendation wording", () => {
    const html = render(ready(audit()));

    expect(html).not.toMatch(/\bshould\b|\bchoose\b|\bpick\b|\brecommend/i);
    expect(html).not.toMatch(/\btry a wider\b|\buse a wider\b/i);
  });

  it("states that it reports a number's worth, not whether the range is good", () => {
    expect(render(ready(audit()))).toContain("not whether the range is a good one");
  });

  it("never calls the range good or bad", () => {
    expect(render(ready(audit()))).not.toMatch(/the range is (good|bad)|your range is/i);
  });
});
