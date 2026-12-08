import { describe, it, expect } from "vitest";

import { GUIDE_PARTS, PANEL_GUIDE } from "../../../../app/src/pages/intelligence/panel-guide.js";
import type { PanelId } from "../../../../app/src/pages/intelligence/panel-guide.js";

/**
 * The eight panels and their five explanations.
 *
 * ## Why completeness is asserted as data
 *
 * The brief requires each panel to explain what it measures, what the observation means, what
 * it does not prove, what data supports it, and what limitations apply. A missing part is not a
 * crash — it is a panel that renders with one of its caveats silently gone, which is the exact
 * failure this area exists to prevent. Asserting the whole table catches that at the table
 * rather than at the screens that render it.
 */

const IDS: readonly PanelId[] = [
  "exit",
  "basis",
  "hours",
  "coverage",
  "resolution",
  "venues",
  "fee-audit",
  "score",
];

const PART_KEYS = ["measures", "means", "doesNotProve", "data", "limits"] as const;

describe("the panel guide", () => {
  it("has an entry for every panel, and its id agrees with the key", () => {
    for (const id of IDS) {
      expect(PANEL_GUIDE[id].id).toBe(id);
    }
  });

  it("gives every panel all five parts, non-empty", () => {
    for (const id of IDS) {
      for (const key of PART_KEYS) {
        expect(PANEL_GUIDE[id][key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("phrases every panel as the question it answers", () => {
    for (const id of IDS) {
      expect(PANEL_GUIDE[id].question.trim().endsWith("?")).toBe(true);
    }
  });

  it("uses a distinct name and question per panel", () => {
    const names = new Set(IDS.map((id) => PANEL_GUIDE[id].name));
    const questions = new Set(IDS.map((id) => PANEL_GUIDE[id].question));

    expect(names.size).toBe(IDS.length);
    expect(questions.size).toBe(IDS.length);
  });

  it("renders the five parts in a fixed order", () => {
    expect(GUIDE_PARTS.map((part) => part.key)).toEqual(PART_KEYS);
  });

  it("keeps both caveats in Basic, and only the data part Advanced-only", () => {
    // A limitation behind a toggle is a limitation the reader will not meet. Only the file
    // behind the number may wait for the deeper view.
    const basic = GUIDE_PARTS.filter((part) => part.inBasic).map((part) => part.key);

    expect(basic).toContain("doesNotProve");
    expect(basic).toContain("limits");
    expect(basic).not.toContain("data");
  });
});
