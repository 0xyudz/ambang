import { describe, it, expect } from "vitest";

import { evidenceGap } from "../../../../app/src/state/evidence-gap.js";
import type { Capability } from "../../../../app/src/state/capability.js";

/**
 * The missing-evidence sentence, keyed by the classifier's own rule id.
 *
 * ## What this file has to prove
 *
 * `Research only` plus `rule R01` is traceable but not actionable: "registry-malformed"
 * reads to a non-author as a bug in a registry rather than as an absent file. The gap
 * sentence is the half that says what to go and record. Two failure modes matter and both
 * are asserted here: a known rule must describe the real gap, and an unknown rule must
 * *not* invent one — a reader can act on a gap sentence, so a plausible fabrication is
 * worse than a pointer to the reason already on screen.
 *
 * ## Why the table is exercised through the function
 *
 * The map is private on purpose. What a screen can print is `evidenceGap`, so that is what
 * a test should pin; asserting on the map's keys would let a rename pass while the screen
 * kept printing the old sentence.
 */

function capability(rule: string | null): Capability {
  return {
    state: rule === null ? "simulation-available" : "research-only",
    reason: rule === null ? "granted" : `Refused (rule ${rule}).`,
    rule,
  };
}

describe("evidenceGap: the rules a reader can act on", () => {
  it("names the missing registry file for R01, not a malformed one", () => {
    const gap = evidenceGap(capability("R01"));

    // The rule id says "malformed"; the gap has to say what is actually absent, because
    // that is the difference between a bug report and a to-do.
    expect(gap).toContain("data/registry/registry.json");
    expect(gap).toContain("No registry is committed");
  });

  it("distinguishes a missing pool entry (R04) from a missing registry (R01)", () => {
    const r01 = evidenceGap(capability("R01")) ?? "";
    const r04 = evidenceGap(capability("R04")) ?? "";

    expect(r04).toContain("no entry for this pool address");
    expect(r04).not.toBe(r01);
  });

  it("says the artifact's digest does not match for R15", () => {
    const gap = evidenceGap(capability("R15")) ?? "";

    expect(gap).toContain("does not hash to the digest");
  });

  it("says the gap is Ambang's for R41, not the pool's", () => {
    // R41 is the one rule where the mechanism *was* identified and the engine has no
    // model. Wording it as a pool defect would be the exact conflation the brief forbids.
    const gap = evidenceGap(capability("R41")) ?? "";

    expect(gap).toContain("This is a gap in Ambang, not a finding about the pool");
  });

  it("gives every described rule a sentence of its own", () => {
    const rules = ["R01", "R04", "R08", "R09", "R13", "R15", "R31", "R41"];
    const gaps = rules.map((rule) => evidenceGap(capability(rule)));

    for (const gap of gaps) expect(gap).not.toBeNull();
    expect(new Set(gaps).size).toBe(rules.length);
  });
});

describe("evidenceGap: the states where there is no gap to describe", () => {
  it("returns null for an authorised pool, because no rule fired", () => {
    expect(evidenceGap(capability(null))).toBeNull();
  });

  it("returns null for data-unavailable, whose reason is already the absence", () => {
    // `capabilityOf` sets `rule: null` when there is no snapshot: no classification ran,
    // so a second sentence would describe a check that never happened.
    expect(
      evidenceGap({
        state: "data-unavailable",
        reason: "The index names a snapshot that could not be read.",
        rule: null,
      }),
    ).toBeNull();
  });
});

describe("evidenceGap: a rule the table does not describe", () => {
  it("points at the reason above rather than inventing an explanation", () => {
    const gap = evidenceGap(capability("R99")) ?? "";

    expect(gap).toContain("rule R99");
    expect(gap).toContain("names what it found");
  });

  it("does not claim to know what R99's evidence is", () => {
    // The failure this guards: a fallback that guessed ("a missing artifact") would send a
    // reader to record something the classifier never asked for.
    const gap = evidenceGap(capability("R99")) ?? "";

    expect(gap).not.toContain("artifact");
    expect(gap).not.toContain("registry");
  });
});
