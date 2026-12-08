import { describe, it, expect } from "vitest";

import { authorizeRun } from "../../../application/authorize-run.js";
import { classify } from "../../../core/registry/classify.js";
import type { Classification } from "../../../core/types/classification.js";
import { buildFixture, capabilityOf, inputOf, mechanismOf } from "../registry/fixture.js";

/**
 * The gate between a classification and a run.
 *
 * ## Why this file does not just re-test `classify`
 *
 * `classify` answers *is this pool one the engine can calculate*. This function
 * answers *is this the run that classification authorised* — and the difference is
 * the whole of Phase 3.12 §7.2. A classification can be perfectly good while the
 * run asked for is not: the user picked `cp` on a pool authorised as `clmm`, or the
 * snapshot's own type disagrees. Those are refusals `classify` cannot make, because
 * it never sees the request.
 *
 * ## The five measured cases, in the contract's own order
 *
 * §7.2 measures exactly these, and they are the spine of this file:
 *
 *     E-authorized clmm on a clmm pool runs                -> authorized
 *     E-A5 authorized clmm on an unknown pool is refused   -> refused
 *     E-unsupported pool is refused                        -> refused
 *     E-unresolved pool is refused                         -> refused
 *     E-requested model differs from authorized family     -> refused
 *
 * ## Why the no-bypass case is the one that matters most
 *
 * H6's closure is that `authorizeRun` takes a **classification**, not an
 * authorization. There is no parameter through which a caller can supply the
 * authorization it wants, so "forgot to check the state" is not a reachable bug —
 * there is no state to forget. The test below asserts the absence of that parameter
 * structurally, so adding one later fails here rather than in review.
 */
type Verdict = ReturnType<typeof authorizeRun>;

/** A supported classification, straight from `classify` on the baseline fixture. */
function supported(): Classification {
  const result = classify(inputOf(buildFixture()));

  if (result.state !== "verified-supported") throw new Error(`fixture is ${result.state}`);

  return result;
}

/** The refusal of a refused verdict, or `null` when the run was authorised. */
function refusalOfVerdict(verdict: Verdict): { rule: string; reason: string } | null {
  return verdict.kind === "refused" ? { ...verdict.refusal } : null;
}

const CLMM_PARAMS = { model: "clmm" };

describe("an authorised run", () => {
  it("authorises clmm on a clmm pool", () => {
    const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("authorized");
  });

  it("names the model the engine should run", () => {
    const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind === "authorized" && verdict.model).toBe("clmm");
    expect(verdict.kind === "authorized" && verdict.family).toBe("clmm");
  });

  it("authorises cp on a cp pool", () => {
    const fixture = buildFixture();
    mechanismOf(fixture).family = "cp";
    capabilityOf(fixture).engineModel = "cp";

    const classification = classify(inputOf(fixture, { snapshotType: "cp" }));
    const verdict = authorizeRun({ classification, snapshotType: "cp", params: { model: "cp" } });

    expect(verdict.kind === "authorized" && verdict.model).toBe("cp");
  });

  it("ignores other SimParams fields, comparing only the model", () => {
    const params = { model: "clmm", size: 1000, widthPct: 5, lookbackDays: 30, includeCosts: true };

    const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params });

    expect(verdict.kind).toBe("authorized");
  });
});

describe("a classification that is not verified-supported is refused", () => {
  it("refuses an unresolved pool", () => {
    const classification = classify(inputOf(buildFixture(), { pool: "SomeOtherPool111111111111111111111111111111" }));
    const verdict = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("refused");
  });

  it("propagates the rule that actually fired, not R41", () => {
    // A missing registry entry is R04. Reporting it as R41 would send a reader
    // looking for an engine gap when nothing was ever recorded.
    const classification = classify(inputOf(buildFixture(), { pool: "SomeOtherPool111111111111111111111111111111" }));
    const verdict = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(refusalOfVerdict(verdict)?.rule).toBe("R04");
  });

  it("refuses an unsupported pool", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;
    const classification = classify(inputOf(fixture));

    expect(classification.state).toBe("verified-unsupported");

    const verdict = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("refused");
    expect(refusalOfVerdict(verdict)?.rule).toBe("R41");
  });

  it("refuses a pool whose snapshot type is unknown (A5)", () => {
    const classification = classify(inputOf(buildFixture(), { snapshotType: "unknown" }));
    const verdict = authorizeRun({ classification, snapshotType: "unknown", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("refused");
    expect(refusalOfVerdict(verdict)?.rule).toBe("R31");
  });
});

describe("the three comparisons of §7.2", () => {
  it("refuses a requested model that differs from the authorised family", () => {
    const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params: { model: "cp" } });

    expect(verdict.kind).toBe("refused");
    expect(refusalOfVerdict(verdict)).toEqual({
      rule: "R32",
      reason: "requested-model-differs-from-authorized",
    });
  });

  it("refuses a snapshot type that differs from the authorised family (A5's second line)", () => {
    const verdict = authorizeRun({ classification: supported(), snapshotType: "unknown", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("refused");
    expect(refusalOfVerdict(verdict)).toEqual({ rule: "R32", reason: "engine-selected-different-model" });
  });

  it("refuses an authorization whose family has no engine model", () => {
    // Built by hand because `classify` cannot produce it: R31+R32 guarantee the
    // family is an engine model. The comparison is a second line, and a second line
    // that is never tested is a line that may not work.
    const fabricated = {
      state: "verified-supported",
      authorization: { mechanismId: "x", family: "dlmm", registryVersion: "0.1.0", registryHash: "", classifiedAsOf: "" },
    } as unknown as Classification;

    const verdict = authorizeRun({ classification: fabricated, snapshotType: "dlmm", params: { model: "dlmm" } });

    expect(verdict.kind).toBe("refused");
    expect(refusalOfVerdict(verdict)).toEqual({ rule: "R41", reason: "model-not-implemented" });
  });

  it("checks the requested model before the snapshot type", () => {
    // Both disagree. The order matters because the two reasons send a reader to
    // different places: the request or the engine's selection.
    const verdict = authorizeRun({ classification: supported(), snapshotType: "unknown", params: { model: "cp" } });

    expect(refusalOfVerdict(verdict)?.reason).toBe("requested-model-differs-from-authorized");
  });
});

describe("a malformed classification is refused, never thrown", () => {
  const malformed: readonly (readonly [string, unknown])[] = [
    ["null", null],
    ["undefined", undefined],
    ["a string", "verified-supported"],
    ["a number", 42],
    ["an array", []],
    ["an empty object", {}],
    ["a state that is not one of the three", { state: "authorized" }],
    ["unresolved with no refusal", { state: "unresolved" }],
    ["unresolved with a string refusal", { state: "unresolved", refusal: "R04" }],
    ["unresolved with a rule that is not a string", { state: "unresolved", refusal: { rule: 4, reason: "x" } }],
    ["verified-supported with no authorization", { state: "verified-supported" }],
    ["verified-supported with a null authorization", { state: "verified-supported", authorization: null }],
    ["verified-supported with a string authorization", { state: "verified-supported", authorization: "auth" }],
    [
      "verified-supported with a non-string family",
      { state: "verified-supported", authorization: { mechanismId: "x", family: 1 } },
    ],
    ["verified-unsupported with no authorization field", { state: "verified-unsupported", mechanismId: "x" }],
  ];

  for (const [label, classification] of malformed) {
    it(`refuses ${label}`, () => {
      const verdict = authorizeRun({
        classification: classification as Classification,
        snapshotType: "clmm",
        params: CLMM_PARAMS,
      });

      expect(verdict.kind).toBe("refused");
      expect(typeof refusalOfVerdict(verdict)?.rule).toBe("string");
    });
  }

  it("falls back to R41 only when the value carries no rule of its own", () => {
    const verdict = authorizeRun({
      classification: { state: "unresolved" } as Classification,
      snapshotType: "clmm",
      params: CLMM_PARAMS,
    });

    expect(refusalOfVerdict(verdict)?.rule).toBe("R41");
  });
});

describe("malformed params and snapshotType", () => {
  const unreadableParams: readonly unknown[] = [null, undefined, "clmm", 42, [], {}, { model: 1 }, { model: null }];

  for (const params of unreadableParams) {
    it(`refuses params ${JSON.stringify(params)}`, () => {
      const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params });

      expect(verdict.kind).toBe("refused");
      expect(refusalOfVerdict(verdict)).toEqual({ rule: "R32", reason: "params-unreadable" });
    });
  }

  const wrongSnapshot: readonly unknown[] = [null, undefined, "cp", "dlmm", "unknown", "", 42, {}];

  for (const snapshotType of wrongSnapshot) {
    it(`refuses snapshotType ${JSON.stringify(snapshotType)}`, () => {
      const verdict = authorizeRun({ classification: supported(), snapshotType, params: CLMM_PARAMS });

      expect(verdict.kind).toBe("refused");
    });
  }
});

describe("the no-bypass property", () => {
  it("takes a classification, so an authorization cannot be supplied directly", () => {
    // H6's closure, asserted structurally. If a future edit added an
    // `authorization` parameter, a caller could hand in one it never obtained from
    // `classify` — and this test would have to be deleted to allow it.
    const source = authorizeRun.toString();

    expect(source).not.toContain("input.authorization");
  });

  it("refuses a forged verified-supported whose authorization was pasted in without classifying", () => {
    // The closest a caller can get: fabricate the whole classification. That is a
    // different act from bypassing a check, and it still cannot outrun the three
    // comparisons — here the snapshot disagrees, so it is refused.
    const forged = {
      state: "verified-supported",
      authorization: {
        mechanismId: "raydium:poolstate-clmm",
        family: "clmm",
        registryVersion: "0.1.0",
        registryHash: "sha256:" + "0".repeat(64),
        classifiedAsOf: "2026-12-03T00:00:00Z",
      },
    } as unknown as Classification;

    expect(authorizeRun({ classification: forged, snapshotType: "cp", params: { model: "cp" } }).kind).toBe("refused");
    expect(authorizeRun({ classification: forged, snapshotType: "clmm", params: { model: "cp" } }).kind).toBe(
      "refused",
    );
  });

  it("never returns an authorization-shaped value, only a model name", () => {
    const verdict = authorizeRun({ classification: supported(), snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind === "authorized" && Object.keys(verdict).sort()).toEqual(["family", "kind", "model"]);
  });
});

describe("authorizeRun is total and deterministic", () => {
  it("gives the same verdict for the same input twice", () => {
    const classification = supported();
    const first = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });
    const second = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(second).toEqual(first);
  });

  it("does not mutate the classification it was given", () => {
    const classification = supported();
    const before = JSON.stringify(classification);

    authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(JSON.stringify(classification)).toBe(before);
  });

  it("survives a classification that was serialised and re-parsed", () => {
    const classification = JSON.parse(JSON.stringify(supported())) as Classification;
    const verdict = authorizeRun({ classification, snapshotType: "clmm", params: CLMM_PARAMS });

    expect(verdict.kind).toBe("authorized");
  });
});
