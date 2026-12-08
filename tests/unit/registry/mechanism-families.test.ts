import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { ENGINE_MODELS } from "../../../core/types/authorization.js";
import { MECHANISM_FAMILIES } from "../../../core/types/mechanism.js";
import {
  MECHANISM_ID,
  buildFixture,
  capabilityOf,
  inputOf,
  mechanismOf,
  registryOf,
} from "./fixture.js";

/**
 * The two unions, and why a DLMM mechanism is recognised rather than malformed.
 *
 * ## The distinction under test
 *
 * `MECHANISM_FAMILIES` is what a registry may **identify**. `ENGINE_MODELS` is what
 * the engine can **calculate**. `dlmm` is in the first and not the second, and that
 * asymmetry is the whole point: a DLMM pool is a real, identifiable mechanism whose
 * arithmetic this engine does not implement.
 *
 * If R25 validated against `ENGINE_MODELS`, a valid DLMM record would be refused as
 * `mechanism-record-malformed` — the record is not malformed. That is the
 * misclassification Phase 3.13 §1 forbids, and the test that catches it is
 * `a valid dlmm mechanism is recognised, not called malformed`.
 *
 * ## Why a DLMM pool is unresolved rather than verified-unsupported
 *
 * `PoolType` is `"clmm" | "cp" | "unknown"`, with no `dlmm` member. A DLMM pool's
 * snapshot therefore says `unknown`, and R31 refuses it before capability is
 * consulted. Phase 3.12 §6.2 states this as "H2c a dlmm pool is unresolved, never
 * verified-unsupported". It is a consequence of the snapshot type, not a choice the
 * classifier makes — which is why both states are asserted separately below, with a
 * `dlmm`-typed snapshot that `PoolType` cannot produce, to show what the capability
 * alone would answer.
 */
describe("the two unions are separate", () => {
  it("MECHANISM_FAMILIES is the wide union, including dlmm", () => {
    expect([...MECHANISM_FAMILIES]).toEqual(["clmm", "cp", "dlmm"]);
  });

  it("ENGINE_MODELS is the narrow union, excluding dlmm", () => {
    expect([...ENGINE_MODELS]).toEqual(["clmm", "cp"]);
  });

  it("every engine model is also a mechanism family", () => {
    expect(ENGINE_MODELS.every((model) => (MECHANISM_FAMILIES as readonly string[]).includes(model))).toBe(
      true,
    );
  });

  it("dlmm is a family and not a model", () => {
    expect((MECHANISM_FAMILIES as readonly string[]).includes("dlmm")).toBe(true);
    expect((ENGINE_MODELS as readonly string[]).includes("dlmm")).toBe(false);
  });
});

describe("a valid DLMM mechanism record", () => {
  /** A coherent registry whose mechanism is a real, well-formed DLMM record. */
  function dlmmFixture(): ReturnType<typeof buildFixture> {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "dlmm";
    capabilityOf(fixture).engineModel = null;

    return fixture;
  }

  it("is recognised by R25 rather than refused as malformed", () => {
    const result = classify(inputOf(dlmmFixture(), { snapshotType: "unknown" }));

    expect(result.state).toBe("unresolved");
    expect(result.state === "unresolved" && result.refusal.rule).not.toBe("R25");
  });

  it("is refused as R31 because PoolType has no dlmm member", () => {
    const result = classify(inputOf(dlmmFixture(), { snapshotType: "unknown" }));

    expect(result.state).toBe("unresolved");
    expect(result.state === "unresolved" && result.refusal.rule).toBe("R31");
  });

  it("cannot reach verified-supported for any snapshot type", () => {
    const fixture = dlmmFixture();
    for (const snapshotType of ["clmm", "cp", "unknown", "dlmm", "banana"]) {
      expect(classify(inputOf(fixture, { snapshotType })).state).not.toBe("verified-supported");
    }
  });

  it("cannot reach verified-unsupported either, because PoolType has no dlmm member", () => {
    // Phase 3.12 §6.2 (H2c). A DLMM pool's snapshot says `unknown`, so R31 refuses
    // it before capability is consulted — which means the engine never gets as far
    // as reporting "recognised but unsupported". The two states are distinct and
    // this is the case that shows which one a real DLMM pool lands in.
    const fixture = dlmmFixture();
    capabilityOf(fixture).modelAvailable = false;

    for (const snapshotType of ["clmm", "cp", "unknown", "dlmm"]) {
      expect(classify(inputOf(fixture, { snapshotType })).state).not.toBe("verified-unsupported");
    }
  });

  it("is never authorised even when the capability claims a model", () => {
    const fixture = dlmmFixture();
    capabilityOf(fixture).modelAvailable = true;

    for (const snapshotType of ["clmm", "cp", "unknown", "dlmm"]) {
      const result = classify(inputOf(fixture, { snapshotType }));

      expect(result.state).not.toBe("verified-supported");
      expect(Object.hasOwn(result, "authorization")).toBe(false);
    }
  });

  it("is recognised as a family even when no capability is recorded", () => {
    // R27 fires because the capability is absent, not R25 because the family is
    // unknown: the mechanism record itself was well formed.
    const fixture = dlmmFixture();
    delete registryOf(fixture).capabilities[MECHANISM_ID];

    const result = classify(inputOf(fixture, { snapshotType: "unknown" }));

    expect(result.state === "unresolved" && result.refusal.rule).toBe("R27");
  });
});

describe("a verified-unsupported mechanism", () => {
  it("carries no authorization and names what it identified", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    const result = classify(inputOf(fixture));

    expect(result.state).toBe("verified-unsupported");
    expect(Object.hasOwn(result, "authorization")).toBe(false);
    expect(result.state === "verified-unsupported" && result.mechanismId).toBe(MECHANISM_ID);
    expect(result.state === "verified-unsupported" && result.family).toBe("clmm");
  });

  it("reports R41 as the reason the engine cannot calculate it", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    const result = classify(inputOf(fixture));

    expect(result.state === "verified-unsupported" && result.refusal.rule).toBe("R41");
  });

  it("is distinguished from unresolved by its state, not by its refusal", () => {
    const unsupported = buildFixture();
    capabilityOf(unsupported).modelAvailable = false;

    const unresolved = buildFixture();
    mechanismOf(unresolved).family = "banana";

    const unsupportedResult = classify(inputOf(unsupported));
    const unresolvedResult = classify(inputOf(unresolved));

    expect(unsupportedResult.state).toBe("verified-unsupported");
    expect(unresolvedResult.state).toBe("unresolved");
  });
});

describe("a mechanism family outside the wide union", () => {
  const malformed = ["unknown", "banana", "", "CLMM", null, 1, undefined];

  for (const family of malformed) {
    it(`refuses family ${JSON.stringify(family)} as R25`, () => {
      const fixture = buildFixture();
      if (family === undefined) delete mechanismOf(fixture).family;
      else mechanismOf(fixture).family = family;

      const result = classify(inputOf(fixture));

      expect(result.state).toBe("unresolved");
      expect(result.state === "unresolved" && result.refusal.rule).toBe("R25");
    });
  }
});
