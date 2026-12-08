import { describe, it, expect } from "vitest";

import { PANEL_GROUPS } from "../../../../app/src/pages/intelligence/panel-groups.js";

/**
 * The eight panels, grouped.
 *
 * ## Why the grouping is asserted rather than trusted
 *
 * The brief forbids a dashboard of unrelated metrics and requires the eight panels to be
 * organised into understandable groups. The failure mode is a panel that is listed in the table
 * but never rendered, or rendered twice, which a screenshots-only check would not catch. So the
 * assertions are about coverage: every panel appears exactly once, and a group's kind matches
 * the panels it holds.
 */

const RECORDED = ["exit", "basis", "hours", "coverage"];
const SIMULATED = ["resolution", "venues", "fee-audit", "score"];

describe("the panel groups", () => {
  it("gives every group a title and a lede", () => {
    for (const group of PANEL_GROUPS) {
      expect(group.title.trim().length).toBeGreaterThan(0);
      expect(group.lede.trim().length).toBeGreaterThan(0);
    }
  });

  it("lists every panel exactly once across the groups", () => {
    const listed = PANEL_GROUPS.flatMap((group) => group.panels);

    expect([...listed].sort()).toEqual([...RECORDED, ...SIMULATED].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("holds only recorded panels in the recorded groups and only simulated ones in the run group", () => {
    for (const group of PANEL_GROUPS) {
      const expected = group.kind === "simulated" ? SIMULATED : RECORDED;

      for (const id of group.panels) {
        expect(expected).toContain(id);
      }
    }
  });

  it("has exactly one group that needs an authorization, and it is the run group", () => {
    const gated = PANEL_GROUPS.filter((group) => group.kind === "simulated");

    expect(gated.map((group) => group.id)).toEqual(["run"]);
  });
});
