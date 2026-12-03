import { describe, it, expect } from "vitest";

import { LABEL_COLUMN, labelledLine } from "../../../core/format/labelled-line.js";

/**
 * The assumption lines are read as a block, one above the other, so the label
 * column is what makes them scannable. Two modules padding to different widths
 * would put one line half a character out of step with the rest, and the
 * misalignment would be the only visible symptom of a duplicated rule.
 *
 * The padding has to be in the string rather than in CSS because the lines are not
 * siblings — each sits under its own figure in a different part of the card.
 */

describe("labelledLine", () => {
  it("pads every label to the same column", () => {
    const cases = [
      ["Fee", "fee tier 0.25%"],
      ["IL", "CLMM model"],
      ["Net", "including costs"],
      ["Time", "90 daily closes"],
      ["Threshold", "|IL| $162.75"],
    ] as const;

    for (const [label, body] of cases) {
      // Every body starts at the same offset, which is the whole point.
      expect(labelledLine(label, body).slice(LABEL_COLUMN)).toBe(body);
    }
  });

  it("puts exactly one space after a label that fills the column", () => {
    // `Threshold` is nine characters, so it lands one short of the column and the
    // body starts at index 10 either way.
    expect(labelledLine("Threshold", "body")).toBe("Threshold body");
  });

  it("does not truncate a label that overruns the column", () => {
    // A label that does not fit is a naming problem to see, not to hide.
    const line = labelledLine("Extraordinarily long", "body");

    expect(line).toBe("Extraordinarily long body");
    expect(line).toContain("Extraordinarily long");
  });

  it("refuses a line with no label, which could not be scanned for", () => {
    expect(() => labelledLine("", "body")).toThrow(RangeError);
    expect(() => labelledLine("   ", "body")).toThrow(RangeError);
  });

  it("refuses a label with no claim, which would look like a figure with no assumption", () => {
    expect(() => labelledLine("Fee", "")).toThrow(RangeError);
    expect(() => labelledLine("Fee", "  ")).toThrow(RangeError);
  });

  it("states the column width, so a longer label is one edit", () => {
    expect(LABEL_COLUMN).toBe(10);
  });
});
