import { describe, it, expect } from "vitest";

import { gateRun } from "../../application/gate-run.js";
import { requireRun, RunRefused } from "../../core/engine/gate/require-run.js";
import { authorizedGate } from "../unit/registry/gate.js";
import { AS_OF, POOL, buildFixture } from "../unit/registry/fixture.js";
import { sha256 } from "../../adapters/storage/sha256.js";
import { ATTACKS, PARAMS, gateFor } from "./stage-c-attacks.js";

/**
 * The adversarial gate battery: every way the evidence can be wrong.
 *
 * ## What this file proves, and what it cannot
 *
 * For each defect Phase 3.12's rule table names, the gate refuses with *that* rule and
 * carries no authorization. That is a claim about the classifier, and it is worth
 * asserting on its own because it is the claim the surfaces rely on: a surface can only
 * be correct about a refusal if the refusal is the classifier's.
 *
 * It does **not** prove that a surface consults the gate. A gate that refuses is
 * necessary and not sufficient, so `stage-c-surfaces.test.ts` drives every production
 * entry point with the same matrix and asserts that each one refuses too.
 *
 * ## Why the rules are literals
 *
 * See the header of `stage-c-attacks.ts`. A battery that accepted whatever rule came
 * back would be asserting "something refused", which is the assertion a broken boundary
 * also passes.
 *
 * ## Why the baseline is asserted first
 *
 * A fixture that refused for an unrelated reason would make all twenty-five cases pass
 * while proving nothing. The first case proves the unmutated fixture is granted, so each
 * refusal below is attributable to the mutation and not to the fixture.
 */
describe("the gate battery", () => {
  it("grants the unmutated fixture, so every refusal below is attributable", () => {
    const gate = authorizedGate({ params: PARAMS });

    expect(gate.ok).toBe(true);
    expect(gate.ok ? gate.authorization.family : null).toBe("clmm");
    expect(gate.ok ? gate.authorization.mechanismId : null).toBe("raydium:poolstate-clmm");
  });

  it("binds the authorization to the registry it classified, by digest", () => {
    // The digest is what makes "which registry said so" a checkable claim rather than a
    // version string. A gate whose hash did not move when the registry did would let a
    // receipt name evidence nobody read.
    const fixture = buildFixture();
    const before = gateRun({
      evidence: { registry: fixture.registry, artifacts: fixture.artifacts },
      pool: POOL,
      snapshotType: "clmm",
      params: PARAMS,
      asOf: AS_OF,
      hasher: sha256,
    });

    fixture.registry.registryVersion = "9.9.9";
    const after = gateRun({
      evidence: { registry: fixture.registry, artifacts: fixture.artifacts },
      pool: POOL,
      snapshotType: "clmm",
      params: PARAMS,
      asOf: AS_OF,
      hasher: sha256,
    });

    const hashOf = (gate: typeof before): string | null =>
      gate.ok ? gate.authorization.registryHash : null;

    expect(hashOf(before)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(hashOf(after)).not.toBe(hashOf(before));
  });

  for (const attack of ATTACKS) {
    describe(attack.name, () => {
      const gate = gateFor(attack);

      it(`refuses with ${attack.expected}`, () => {
        expect(gate.ok).toBe(false);
        expect(gate.ok ? null : gate.rule).toBe(attack.expected);
      });

      it("names a reason as well as a rule, so the refusal is actionable", () => {
        // A bare rule id is a code. The reason is the sentence a reader acts on, and
        // Phase 3.11 M6 exists to make sure no surface prints only the code.
        const reason = gate.ok ? null : gate.reason;

        expect(reason).not.toBeNull();
        expect((reason ?? "").length).toBeGreaterThan(0);
      });

      it("carries no authorization for a receipt builder to accept", () => {
        expect(gate).not.toHaveProperty("authorization");
      });

      it("makes requireRun throw, so no engine surface can proceed", () => {
        expect(() => requireRun(gate)).toThrow(RunRefused);
      });
    });
  }
});

describe("the refusal is the classifier's own, not a rewrite", () => {
  it("carries the same rule through gateRun, requireRun and the thrown error", () => {
    // Three places read the rule: the value, the throw, and the message. A rewrite in
    // any of them would make the row's sentence disagree with the receipt's absence.
    const gate = gateFor({ name: "stale", expected: "R38", over: { asOf: "2027-06-01T00:00:00Z" } });

    expect(gate.ok).toBe(false);
    if (gate.ok) return;

    expect(() => requireRun(gate)).toThrow(new RegExp(gate.rule));
    expect(() => requireRun(gate)).toThrow(new RegExp(gate.reason));
  });
});
