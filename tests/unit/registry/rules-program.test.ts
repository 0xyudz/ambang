import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { decideOutcome } from "../../../core/registry/rules-program.js";
import type { ProgramContext } from "../../../core/types/registry.js";
import {
  MECHANISM_ID,
  PROGRAM,
  artifactsOf,
  buildFixture,
  capabilityOf,
  entryOf,
  evidenceOf,
  hashOf,
  inputOf,
  mechanismOf,
  programArtifact,
  programOf,
  registryOf,
  responseValueOf,
} from "./fixture.js";
import { ruleOf } from "./rule-helpers.js";

/**
 * R33–R35, then R41: the deployed bytes, and the three-state answer.
 *
 * ## Why the program data hash is a value that is read
 *
 * Phase 3.11 measured the defect precisely: the previous contract checked that
 * `programDataHash` was non-`null` and **no rule ever read its value**. So the
 * "upgrade detector" detected only a human remembering to null the field after an
 * upgrade — the same as not detecting an upgrade. R35 compares
 * `sha256(artifact.response.result.value.data)` to the recorded hash, so any change
 * to the account (an upgrade, a redeploy, a different loader) moves the digest.
 *
 * ## What R35 does not establish
 *
 * That the bytes the registry names are the bytes the artifact records. Not that the
 * artifact is a real chain observation — that is H1, and no hash can solve it
 * (Phase 3.12 §4.5). The claim is consistency, never authenticity.
 *
 * ## Why R41 is where the three-state answer is decided
 *
 * Everything up to here established *what the pool is*. R41 asks whether the engine
 * can calculate it, and the answer picks the variant:
 *
 *   - `modelAvailable === false` → `verified-unsupported`, carrying no authorization
 *   - family outside `ENGINE_MODELS` → `unresolved/R41`, because a capability claiming
 *     availability for a family with no model is contradictory and must fail closed
 *   - otherwise → `verified-supported`
 *
 * `decideOutcome` is the only place a `Classification` is constructed, so "only
 * `verified-supported` carries an authorization" is a property of one function rather
 * than a convention across several. It is tested directly at the bottom of this file,
 * because `classify` cannot reach one of its three branches.
 */
describe("R33 — the program record exists", () => {
  it("refuses an entry naming an absent program", () => {
    const fixture = buildFixture();
    delete registryOf(fixture).programs[PROGRAM];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R33");
  });

  it("refuses a program record that is a boolean", () => {
    const fixture = buildFixture();
    registryOf(fixture).programs[PROGRAM] = true;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R33");
  });
});

describe("R34 — a program-deployment artifact is recorded", () => {
  it("refuses a missing program artifact", () => {
    const fixture = buildFixture();
    delete artifactsOf(fixture)["ev-program.json"];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R34");
  });

  it("refuses a program artifact that is not a getAccountInfo response", () => {
    const fixture = buildFixture();
    const notAResponse = { request: { address: PROGRAM } };
    artifactsOf(fixture)["ev-program.json"] = notAResponse;
    evidenceOf(fixture, "ev-program").artifactDigest = hashOf(notAResponse);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R34");
  });

  it("refuses a program artifact whose data is not a string", () => {
    const fixture = buildFixture();
    const noData = programArtifact();
    responseValueOf(noData).data = 42;
    artifactsOf(fixture)["ev-program.json"] = noData;
    evidenceOf(fixture, "ev-program").artifactDigest = hashOf(noData);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R34");
  });

  it("refuses when the entry records no program evidence at all", () => {
    const fixture = buildFixture();
    entryOf(fixture).programEvidenceId = null;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R34");
  });
});

describe("R35 — the recorded programDataHash matches the observed bytes", () => {
  it("refuses an upgraded program the registry was not told about", () => {
    const fixture = buildFixture();
    const upgraded = programArtifact();
    responseValueOf(upgraded).data = `AAADAAAA${"ff".repeat(64)}`;
    artifactsOf(fixture)["ev-program.json"] = upgraded;
    evidenceOf(fixture, "ev-program").artifactDigest = hashOf(upgraded);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R35");
  });

  it("refuses a programDataHash that is null", () => {
    const fixture = buildFixture();
    programOf(fixture).programDataHash = null;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R35");
  });

  it("refuses a programDataHash that is a malformed digest string", () => {
    const fixture = buildFixture();
    programOf(fixture).programDataHash = "sha256:short";

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R35");
  });

  it("hashes the data payload string, not the response object", () => {
    // The contract hashes `response.result.value.data` — the base64 text — so a
    // digest recorded over the whole response must be refused even though it is a
    // well-formed digest of *something* in the artifact.
    const fixture = buildFixture();
    programOf(fixture).programDataHash = hashOf(programArtifact().response);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R35");
  });
});

describe("R41 — the three-state answer", () => {
  it("is reachable through classify: a false capability reports model-not-implemented", () => {
    // This is the reachable half of R41, and it is the rule doing its job: an
    // identified mechanism the engine cannot calculate.
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    const result = classify(inputOf(fixture));

    expect(result.state).toBe("verified-unsupported");
    expect(result.state === "verified-unsupported" && result.refusal).toEqual({
      rule: "R41",
      reason: "model-not-implemented",
    });
  });

  it("carries no authorization on the unsupported variant", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    expect(Object.hasOwn(classify(inputOf(fixture)), "authorization")).toBe(false);
  });

  it("authorizes only the fully agreeing case", () => {
    const result = classify(inputOf(buildFixture()));

    expect(result.state).toBe("verified-supported");
    expect(result.state === "verified-supported" && result.authorization.family).toBe("clmm");
    expect(result.state === "verified-supported" && result.authorization.mechanismId).toBe(MECHANISM_ID);
  });
});

/**
 * The invariant that makes R41's contradiction branch unreachable.
 *
 * ## The theorem, asserted rather than argued
 *
 *   - R31 requires `snapshotType ∈ {clmm, cp}`
 *   - R32 requires `snapshotType === family`
 *   - therefore `family ∈ {clmm, cp}` = `ENGINE_MODELS` when `decideOutcome` runs
 *   - therefore `!isEngineModel(family)` cannot be true there
 *
 * The sweep below is the proof by exhaustion a reader can check: every mechanism
 * family crossed with every snapshot type, asserting that the contradiction reason is
 * never emitted. If a future edit widened R31's accepted set or relaxed R32, one of
 * these cells would start reporting `capability-contradicts-engine` and this test would
 * fail — which is the signal that the branch has become reachable and needs a
 * classifier-level case.
 *
 * ## Why the branch is kept anyway
 *
 * `decideOutcome` is exported and takes a `ProgramContext`, which a caller can build
 * without running R31/R32. In that situation it must fail closed rather than mint an
 * authorization for a family the engine has no model for — the same argument §7.2
 * makes for comparison 3 in `authorizeRun`. Deleting the branch would leave the
 * decision resting on rules in another file.
 */
describe("R41's contradiction branch is unreachable through classify", () => {
  const FAMILIES = ["clmm", "cp", "dlmm", "banana"] as const;
  const SNAPSHOTS = ["clmm", "cp", "unknown", "dlmm"] as const;

  it("never emits capability-contradicts-engine for any family and snapshot pair", () => {
    for (const family of FAMILIES) {
      for (const snapshotType of SNAPSHOTS) {
        const fixture = buildFixture();
        mechanismOf(fixture).family = family;
        capabilityOf(fixture).engineModel = null;
        capabilityOf(fixture).modelAvailable = true;

        const result = classify(inputOf(fixture, { snapshotType }));
        const reason = result.state === "unresolved" ? result.refusal.reason : "";

        expect(reason, `family=${family} snapshot=${snapshotType}`).not.toContain("capability-contradicts-engine");
      }
    }
  });

  it("refuses every non-engine family at an earlier rule, never authorizing it", () => {
    // The invariant's practical consequence: a dlmm mechanism cannot reach
    // `verified-supported`, and it is refused by R25/R31/R32 rather than by R41.
    for (const family of ["dlmm", "banana"] as const) {
      for (const snapshotType of SNAPSHOTS) {
        const fixture = buildFixture();
        mechanismOf(fixture).family = family;
        capabilityOf(fixture).engineModel = null;
        capabilityOf(fixture).modelAvailable = true;

        const result = classify(inputOf(fixture, { snapshotType }));

        expect(result.state, `family=${family} snapshot=${snapshotType}`).toBe("unresolved");
        expect(Object.hasOwn(result, "authorization")).toBe(false);
      }
    }
  });

  it("refuses an unknown snapshot at R31 rather than inventing a type", () => {
    // Phase 3.12 §6.2 (H2c): `PoolType` has no `dlmm`, so a DLMM pool's snapshot says
    // `unknown` and R31 refuses it. It must never be reported as a finding about a
    // mechanism the engine cannot calculate, because nothing identified it.
    const fixture = buildFixture();
    mechanismOf(fixture).family = "dlmm";
    capabilityOf(fixture).engineModel = null;
    capabilityOf(fixture).modelAvailable = true;

    const result = classify(inputOf(fixture, { snapshotType: "unknown" }));

    expect(result.state === "unresolved" && result.refusal).toEqual({
      rule: "R31",
      reason: "pool-type-unrecorded",
    });
  });
});

/**
 * `decideOutcome` in isolation, where all three branches are reachable.
 *
 * The context is built by hand because the point is to exercise the decision rather
 * than the pipeline that normally feeds it. This is the only test of the
 * `capability-contradicts-engine` branch, which `classify` cannot reach.
 */
describe("decideOutcome — the only place a Classification is constructed", () => {
  function contextOf(over: { family: string; modelAvailable: boolean }): ProgramContext {
    const fixture = buildFixture();
    const base = classify(inputOf(fixture));
    if (base.state !== "verified-supported") throw new Error("fixture is not supported");

    return {
      registry: {
        network: "solana",
        registryVersion: "0.1.0",
        registryHash: "sha256:" + "0".repeat(64),
        mechanisms: {},
        capabilities: {},
        pools: {},
        evidence: {},
        layouts: {},
        programs: {},
        maxEvidenceAgeDays: {},
      },
      pool: "",
      asOf: "2026-12-03T00:00:00Z",
      snapshotType: "clmm",
      artifacts: {},
      hasher: () => "sha256:" + "0".repeat(64),
      entry: {},
      entryKey: "",
      evidenceId: "ev-pool",
      programEvidenceId: null,
      mechanismId: MECHANISM_ID,
      layoutKey: "",
      observedProgramId: PROGRAM,
      evidence: {},
      programEvidence: null,
      observedAt: "2026-12-01T00:00:00Z",
      expiresAt: null,
      artifact: {},
      account: { owner: PROGRAM, bytes: [] },
      layout: {},
      mechanism: { mechanismId: MECHANISM_ID, family: over.family as never },
      capability: { modelAvailable: over.modelAvailable },
      program: {},
    };
  }

  it("returns verified-unsupported with no authorization when no model is available", () => {
    const result = decideOutcome(contextOf({ family: "clmm", modelAvailable: false }));

    expect(result.state).toBe("verified-unsupported");
    expect(Object.hasOwn(result, "authorization")).toBe(false);
  });

  it("returns verified-supported with an authorization when a model is available", () => {
    const result = decideOutcome(contextOf({ family: "clmm", modelAvailable: true }));

    expect(result.state).toBe("verified-supported");
    expect(result.state === "verified-supported" && result.authorization.family).toBe("clmm");
  });

  it("returns unresolved/R41 when availability is claimed for a family with no engine model", () => {
    const result = decideOutcome(contextOf({ family: "dlmm", modelAvailable: true }));

    expect(result.state).toBe("unresolved");
    expect(result.state === "unresolved" && result.refusal.rule).toBe("R41");
    expect(result.state === "unresolved" && result.refusal.reason).toContain("capability-contradicts-engine");
  });

  it("reports the unsupported finding before the contradiction, because it is more specific", () => {
    // A `dlmm` mechanism whose capability says no model is available is a *finding*
    // ("we know what this is and cannot calculate it"), not a contradiction. The
    // order of the two checks is what makes that distinction.
    const result = decideOutcome(contextOf({ family: "dlmm", modelAvailable: false }));

    expect(result.state).toBe("verified-unsupported");
    expect(result.state === "verified-unsupported" && result.family).toBe("dlmm");
  });
});
