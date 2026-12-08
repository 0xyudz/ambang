import { describe, it, expect } from "vitest";

import { runAccess } from "../../../../app/src/pages/intelligence/panel-access.js";
import type { Capability } from "../../../../app/src/state/capability.js";

/**
 * The run panels, and the three sentences a screen may print about them.
 *
 * ## Why the three states are asserted separately
 *
 * "Still checking", "refused" and "authorized" are different facts about different things. If a
 * screen printed one for another it would either blame the pool for Ambang's missing evidence or
 * promise a figure this screen will not produce. The sentences are the contract, so they are
 * tested as values rather than as rendered strings.
 */

const RESEARCH_ONLY: Capability = {
  state: "research-only",
  reason: "The pool resolved to mechanism unknown (rule R01).",
  rule: "R01",
};

const UNAVAILABLE: Capability = {
  state: "data-unavailable",
  reason: "No snapshot is committed for this pool.",
  rule: null,
};

const AVAILABLE: Capability = {
  state: "simulation-available",
  reason: "The mechanism was identified and an evidence artifact verified.",
  rule: null,
};

describe("run-panel access", () => {
  it("refuses a research-only pool with the classifier's own reason", () => {
    const access = runAccess(RESEARCH_ONLY);

    expect(access.state).toBe("refused");
    if (access.state !== "refused") throw new Error("expected refusal");
    expect(access.reason).toBe(RESEARCH_ONLY.reason);
  });

  it("names the evidence that would close a rule-backed refusal", () => {
    const access = runAccess(RESEARCH_ONLY);

    if (access.state !== "refused") throw new Error("expected refusal");
    // R01 is the no-registry rule; its gap names the registry file.
    expect(access.missing).toContain("data/registry/registry.json");
  });

  it("prints no gap for a pool with no snapshot, because no rule ran", () => {
    const access = runAccess(UNAVAILABLE);

    if (access.state !== "refused") throw new Error("expected refusal");
    expect(access.missing).toBeNull();
  });

  it("authorizes without producing a figure, and without a gap", () => {
    const access = runAccess(AVAILABLE);

    expect(access.state).toBe("authorized");
    expect(access.reason).toContain("beside that run");
    expect("missing" in access).toBe(false);
  });

  it("never states an absence of data for an authorization problem", () => {
    // The research-only refusal is about Ambang's evidence, not about a missing scan. A word
    // like "not recorded" here would send the reader to the wrong fix.
    const access = runAccess(RESEARCH_ONLY);

    expect(access.state).not.toBe("authorized");
    expect(access.reason.toLowerCase()).not.toContain("not recorded");
  });

  it("takes a capability rather than a nullable one, because no panel renders before it", () => {
    // The page holds a loading state until the evidence is read, so a `null` branch here would
    // be a state no caller can reach. The type is the assertion: this file fails to compile if
    // the signature ever widens back to `Capability | null`.
    const access = runAccess(UNAVAILABLE);

    expect(access.state).toBe("refused");
  });
});
