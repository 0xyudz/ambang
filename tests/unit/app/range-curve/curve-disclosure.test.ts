import { describe, it, expect } from "vitest";

import {
  CURVE_DISCLOSURE,
  skippedSentence,
} from "../../../../app/src/pages/range-curve/curve-disclosure.js";

/**
 * The two paragraphs that stop the rising curve from being read as advice.
 *
 * A rising line looks like a recommendation, and this particular rising line means
 * something narrower: the model has no capital-efficiency term, because tick-level
 * liquidity is not in the Coingecko API. So the curve rises because a wider range is
 * in range more often, not because the capital works harder. That distinction lives
 * in one constant, and these tests pin it.
 */

describe("CURVE_DISCLOSURE", () => {
  it("says the curve rises for a reason that is not a recommendation", () => {
    expect(CURVE_DISCLOSURE).toContain("in range for more of the window");
    expect(CURVE_DISCLOSURE).toContain("not because the position");
  });

  it("names the missing model term rather than leaving it implicit", () => {
    // Without this the disclosure is a mood; with it, it is a fact a reader can check
    // against the methodology page.
    expect(CURVE_DISCLOSURE).toContain("capital-efficiency term");
    expect(CURVE_DISCLOSURE).toContain("tick-level liquidity");
  });

  it("tells the reader where to look, which is where the curve stops rising", () => {
    expect(CURVE_DISCLOSURE).toContain("stops rising");
  });

  it("says the sweep is the same engine as the result page", () => {
    expect(CURVE_DISCLOSURE).toContain("same engine");
  });
});

describe("skippedSentence", () => {
  it("says every width was simulated when nothing was skipped", () => {
    expect(skippedSentence(0, 100)).toBe("Every width in the sweep was simulated.");
  });

  it("names the count, the reason and the configured maximum", () => {
    expect(skippedSentence(2, 100)).toBe(
      "2 widths could not be simulated and are not drawn. The sweep runs to ±100%, " +
        "and a 100% half-width would put the lower bound at zero, which is not a price.",
    );
  });

  it("uses the singular for one skipped width", () => {
    expect(skippedSentence(1, 100)).toContain("1 width could not be simulated and is not drawn.");
  });

  it("prints the configured maximum rather than a hardcoded 100", () => {
    // The bound comes from `config.curve.maxWidthPct`, so a config change must reach
    // the sentence. A literal here would go stale the day the bound moved.
    expect(skippedSentence(1, 80)).toContain("±80%");
    expect(skippedSentence(1, 80)).not.toContain("±100%");
  });

  it("formats the maximum the way the rest of the surface does", () => {
    expect(skippedSentence(1, 99)).toContain("±99%");
  });
});
