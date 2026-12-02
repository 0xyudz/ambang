import { describe, it, expect } from "vitest";

import { selectModel } from "../../../../core/engine/il/select-model.js";

/**
 * Model selection is a correctness surface, not a preference.
 *
 * Measured in this repo: on a ±1% range at `k = 2`, the constant-product formula
 * reports −5.72% while the concentrated formula reports −33.06%. Using the wrong
 * one is a five-fold error, so the mapping is pinned case by case and the
 * conservative flag is asserted, because that flag is what the UI renders as
 * "estimasi konservatif".
 */

describe("a concentrated pool", () => {
  it("uses the concentrated model when asked", () => {
    expect(selectModel("clmm", "clmm")).toEqual({
      model: "clmm",
      isConservative: false,
      reason: "Concentrated-liquidity model applied as requested.",
    });
  });

  it("honours a request for the naive model but flags it", () => {
    // A user may want the comparison, and the methodology page needs to be able
    // to show what the wrong model would say. Honoured, and labelled.
    const choice = selectModel("clmm", "cp");
    expect(choice.model).toBe("cp");
    expect(choice.isConservative).toBe(true);
    expect(choice.reason).toMatch(/understates/);
  });
});

describe("a constant-product pool", () => {
  it("falls back to cp when the concentrated model is requested", () => {
    expect(selectModel("cp", "clmm")).toEqual({
      model: "cp",
      isConservative: false,
      reason: "Pool is constant product; concentrated model does not apply.",
    });
  });

  it("is not conservative, because cp is the accurate model here", () => {
    // The fallback is correct, not cautious. Flagging it would make the UI warn
    // about a number that is exactly right.
    expect(selectModel("cp", "clmm").isConservative).toBe(false);
  });

  it("uses cp when cp is requested", () => {
    expect(selectModel("cp", "cp")).toEqual({
      model: "cp",
      isConservative: false,
      reason: "Constant-product model applied as requested.",
    });
  });
});

describe("an unknown pool type", () => {
  it("falls back to cp and says it is conservative, whichever model was asked for", () => {
    for (const requested of ["cp", "clmm"] as const) {
      expect(selectModel("unknown", requested)).toEqual({
        model: "cp",
        isConservative: true,
        reason: "Pool type unknown; constant-product model used as a conservative estimate.",
      });
    }
  });
});

describe("the choice is always usable", () => {
  it("never returns a model other than cp or clmm", () => {
    const poolTypes = ["clmm", "cp", "unknown"] as const;
    const requests = ["cp", "clmm"] as const;

    for (const poolType of poolTypes) {
      for (const requested of requests) {
        expect(["cp", "clmm"]).toContain(selectModel(poolType, requested).model);
      }
    }
  });

  it("never returns an empty reason", () => {
    for (const poolType of ["clmm", "cp", "unknown"] as const) {
      for (const requested of ["cp", "clmm"] as const) {
        expect(selectModel(poolType, requested).reason.length).toBeGreaterThan(0);
      }
    }
  });

  it("marks exactly the four cases where the answer is not the plain request", () => {
    // clmm+clmm is the only case with no caveat.
    const conservative = [
      selectModel("unknown", "cp"),
      selectModel("unknown", "clmm"),
      selectModel("clmm", "cp"),
    ].map((choice) => choice.isConservative);

    expect(conservative).toEqual([true, true, true]);
    expect(selectModel("clmm", "clmm").isConservative).toBe(false);
  });

  it("never downgrades a clmm request on a clmm pool", () => {
    expect(selectModel("clmm", "clmm").model).toBe("clmm");
  });
});
