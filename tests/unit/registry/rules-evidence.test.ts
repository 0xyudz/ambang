import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { buildFixture, entryOf, evidenceOf, fileIn, inputOf, registryOf } from "./fixture.js";
import { ruleOf } from "./rule-helpers.js";

/**
 * R08–R12: the evidence record that owns the bytes.
 *
 * ## Why the supersession walk runs before the liveness check
 *
 * A cycle exists only if every record in it points somewhere, so the starting record
 * of any cycle has `supersededBy !== null`. An R10-first order would refuse every
 * cycle as `superseded-evidence` and R11 would never run — which is exactly the defect
 * Phase 3.11 M4 measured in Phase 3.10. The walk therefore runs first, and the cases
 * below assert `R11` for every cycle shape.
 *
 * Phase 3.12 §5.7 is internally inconsistent here: its prose says a three-record cycle
 * "is caught **only** by R11", while the reference implementation's own §9 measurement
 * records all three cycle shapes as `unresolved/R10`. The prose states the intent and
 * the reference code contradicts it. Running the walk first is the smallest correction
 * that makes the implementation match the stated intent; the contract's numbering is
 * unchanged, because R03 already executes after R12 for the same reason — a rule
 * number is an identifier, not a position.
 *
 * ## Why the record, not the entry, is the unit of trust
 *
 * Phase 3.12 §4.1: **a record is a claim; only bytes are evidence.** The entry names
 * an evidence record; that record names an artifact and carries the digest, the kind
 * and the observation instant. There is no second field on the entry that could
 * disagree with it — which is the structural closure of C3 and C4.
 */
describe("R08 — the evidence record exists", () => {
  it("refuses an entry naming an absent record", () => {
    const fixture = buildFixture();
    entryOf(fixture).evidenceId = "ev-missing";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R08");
  });

  it("refuses an evidence section whose record is a string", () => {
    const fixture = buildFixture();
    fileIn(registryOf(fixture).evidence, "ev-pool", "evidence");

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R08");
  });

  it("does not refuse when the entry names no program evidence", () => {
    // A missing program record is R34's finding, not R08's: refusing here would
    // report a missing program as a missing pool record and send a reader to the
    // wrong file.
    const fixture = buildFixture();
    entryOf(fixture).programEvidenceId = null;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R34");
  });
});

describe("R09 — the evidence is committed", () => {
  for (const status of ["pending", "verified-external", "", null, 1]) {
    it(`refuses verificationStatus ${JSON.stringify(status)}`, () => {
      const fixture = buildFixture();
      evidenceOf(fixture).verificationStatus = status;

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R09");
    });
  }

  it("accepts verified-in-repo, the only status this contract consumes", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).verificationStatus = "verified-in-repo";

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});

/**
 * R11 then R10: the chain terminates, and the record is not superseded.
 *
 * ## Why the walk runs before the liveness check
 *
 * A supersession cycle exists only if every record in it points somewhere, so the
 * starting record of any cycle has `supersededBy !== null`. If R10 ran first it would
 * refuse every cycle as `superseded-evidence` and R11 could never fire — the check
 * Phase 3.12 §5.7 requires would be unreachable dead code.
 *
 * The contract numbers these R10 and R11, but a rule number is an identifier and not a
 * position: R03 already runs after R12 because it needs a record R08 produces. The
 * order asserted below is the smallest correction that makes the code match §5.7's
 * stated intent, which is that a cycle is reported as a cycle.
 *
 * These cases run through `classify`, so they prove reachability. `supersession.test.ts`
 * tests the walk in isolation, which is a different question and is not counted here.
 */
describe("R11 — the supersession chain terminates at a head", () => {
  it("refuses a self-cycle as R11, not R10", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "ev-pool";

    const result = classify(inputOf(fixture));

    expect(result.state).toBe("unresolved");
    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:cycle",
    });
  });

  it("refuses a two-record cycle as R11", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "ev-pool-2";
    registryOf(fixture).evidence["ev-pool-2"] = {
      ...evidenceOf(fixture),
      evidenceId: "ev-pool-2",
      supersededBy: "ev-pool",
    };

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:cycle",
    });
  });

  it("refuses a three-record cycle behind a non-head start as R11", () => {
    // The case §5.7 says is caught *only* by the walk. Before this repair it was
    // reported as R10, because R10 ran first and short-circuited the walk.
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "b";
    registryOf(fixture).evidence["b"] = { ...evidenceOf(fixture), evidenceId: "b", supersededBy: "c" };
    registryOf(fixture).evidence["c"] = { ...evidenceOf(fixture), evidenceId: "c", supersededBy: "b" };

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:cycle",
    });
  });

  it("refuses a chain that points at an absent record", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "ev-nowhere";

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:record-absent",
    });
  });

  it("refuses a chain whose link is not null or a string", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "b";
    registryOf(fixture).evidence["b"] = { ...evidenceOf(fixture), evidenceId: "b", supersededBy: 42 };

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:supersededBy-malformed",
    });
  });

  it("does not fire on a record that is already a head", () => {
    const result = classify(inputOf(buildFixture()));

    expect(result.state).toBe("verified-supported");
  });
});

describe("R10 — the evidence is not superseded", () => {
  it("refuses a record superseded by a live head, naming R10 and not R11", () => {
    // A valid chain: R11 passes because the walk terminates, and R10 then refuses
    // because this record is not the head. The two rules must stay distinguishable —
    // "use the newer record" and "the registry is corrupt" are different remedies.
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "ev-pool-2";
    registryOf(fixture).evidence["ev-pool-2"] = {
      ...evidenceOf(fixture),
      evidenceId: "ev-pool-2",
      supersededBy: null,
    };

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R10",
      reason: "superseded-evidence",
    });
  });

  it("refuses a superseded record at the end of a two-hop chain, naming R10", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = "b";
    registryOf(fixture).evidence["b"] = { ...evidenceOf(fixture), evidenceId: "b", supersededBy: "c" };
    registryOf(fixture).evidence["c"] = { ...evidenceOf(fixture), evidenceId: "c", supersededBy: null };

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R10",
      reason: "superseded-evidence",
    });
  });

  it("refuses a record whose supersededBy is neither null nor a string, as R11", () => {
    // A non-string link is not a live head, so the walk refuses it before R10 can call
    // it "superseded". Reporting it as R11 is the more specific finding: the registry
    // is malformed, not merely out of date.
    const fixture = buildFixture();
    evidenceOf(fixture).supersededBy = 42;

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R11",
      reason: "supersession-cycle:supersededBy-malformed",
    });
  });

  it("never authorizes a superseded record, whether or not its chain is valid", () => {
    const valid = buildFixture();
    evidenceOf(valid).supersededBy = "ev-pool-2";
    registryOf(valid).evidence["ev-pool-2"] = { ...evidenceOf(valid), evidenceId: "ev-pool-2", supersededBy: null };

    const cyclic = buildFixture();
    evidenceOf(cyclic).supersededBy = "b";
    registryOf(cyclic).evidence["b"] = { ...evidenceOf(cyclic), evidenceId: "b", supersededBy: "b" };

    for (const fixture of [valid, cyclic]) {
      const result = classify(inputOf(fixture));

      expect(result.state).toBe("unresolved");
      expect(Object.hasOwn(result, "authorization")).toBe(false);
    }
  });
});

describe("R12 — the evidence kind is consumed by this contract", () => {
  for (const kind of ["pool-metadata", "account-layout", "", "POOL-SELECTOR", null, 1]) {
    it(`refuses kind ${JSON.stringify(kind)}`, () => {
      const fixture = buildFixture();
      evidenceOf(fixture).kind = kind;

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R12");
    });
  }

  for (const kind of ["pool-selector", "program-deployment"]) {
    it(`accepts kind ${kind}`, () => {
      const fixture = buildFixture();
      evidenceOf(fixture).kind = kind;

      expect(classify(inputOf(fixture)).state).toBe("verified-supported");
    });
  }
});

