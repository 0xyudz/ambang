import { describe, it, expect } from "vitest";

import { RULES, RULE_IDS, refusalOf } from "../../../core/registry/rules.js";

/**
 * The rule table, as a thing that can be wrong.
 *
 * ## Why the ids are asserted rather than assumed
 *
 * Phase 3.11 M6 measured three shared refusal ids and one id that collided with a
 * state name. The consequence was not cosmetic: a reader who saw `stale-evidence`
 * could not tell whether the record was old or corrupt, so they looked for the
 * wrong remedy. The repair gives all 41 rules distinct ids, and this file is what
 * keeps that true as the table grows.
 *
 * ## Why "no id equals a state name" is a separate assertion
 *
 * `unresolved` is a state, never a rule. If an id ever equalled a state name, a
 * consumer that switched on `classification.state` and a consumer that switched on
 * `refusal.rule` could not be distinguished by reading the value — and the
 * conflation would be invisible in every test that checked only one of them.
 */
describe("the 41-rule table", () => {
  it("has exactly 41 rules", () => {
    expect(RULE_IDS).toHaveLength(41);
  });

  it("numbers them R01 through R41 with no gap", () => {
    const expected = Array.from({ length: 41 }, (_, index) => `R${String(index + 1).padStart(2, "0")}`);

    expect([...RULE_IDS]).toEqual(expected);
  });

  it("gives every rule a distinct id", () => {
    expect(new Set(RULE_IDS).size).toBe(41);
  });

  it("gives every rule a distinct reason", () => {
    const reasons = RULE_IDS.map((id) => RULES[id]);

    expect(new Set(reasons).size).toBe(41);
  });

  it("uses no rule id as a state name", () => {
    const states = ["verified-supported", "verified-unsupported", "unresolved"];

    expect(RULE_IDS.filter((id) => states.includes(id))).toHaveLength(0);
  });

  it("uses no state name as a reason", () => {
    const states = ["verified-supported", "verified-unsupported", "unresolved"];
    const reasons = RULE_IDS.map((id) => RULES[id]);

    expect(reasons.filter((reason) => states.includes(reason))).toHaveLength(0);
  });
});

describe("refusalOf", () => {
  it("returns the rule id and its reason", () => {
    expect(refusalOf("R38")).toEqual({ rule: "R38", reason: "stale-evidence" });
  });

  it("appends a detail without changing the rule", () => {
    expect(refusalOf("R13", "missing")).toEqual({
      rule: "R13",
      reason: "artifact-unreadable:missing",
    });
  });

  it("keeps the rule id stable when a detail is added", () => {
    expect(refusalOf("R13", "not-json").rule).toBe(refusalOf("R13").rule);
  });
});
