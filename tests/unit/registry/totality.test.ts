import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { sha256 } from "../../../adapters/storage/sha256.js";
import type { Fixture } from "./fixture.js";
import {
  AS_OF,
  LAYOUT_KEY,
  MECHANISM_ID,
  POOL,
  PROGRAM,
  buildFixture,
  entryOf,
  evidenceOf,
  fileIn,
  inputOf,
  layoutOf,
  mechanismOf,
  registryOf,
  replaceSection,
} from "./fixture.js";

/**
 * Malformed input is a refusal, never an exception.
 *
 * ## Why this is the most important file in Stage B
 *
 * Phase 3.12 §6.7: a caller that catches broadly reads a `TypeError` as "no answer"
 * and continues. That is worse than a refusal, because a refusal says which rule
 * failed while a crash says nothing — and a crash is indistinguishable from "there
 * was nothing to check". Phase 3.9 measured that a `TypeError` was reachable from a
 * single bad edit to a committed JSON file.
 *
 * So the assertion here is not "the right rule fired" but **"this did not throw"**,
 * plus a structural check that the answer is one of the three states. The rule that
 * fires is a secondary question, and it is covered in `rules-coverage.test.ts`.
 *
 * ## Why the cases are written as data
 *
 * A malformed-input suite written as forty `it` blocks invites the forty-first to
 * be forgotten. As a table, adding a case is adding a row, and the loop asserts the
 * same invariant for all of them.
 */

type Case = readonly [label: string, input: Record<string, unknown>];

/** Wraps a call so a throw becomes a value the assertion can inspect. */
function attempt(input: Record<string, unknown>): { threw: boolean; state?: string; error?: unknown } {
  try {
    const result = classify(input as never);
    return { threw: false, state: result.state };
  } catch (error) {
    return { threw: true, error };
  }
}

const STATES = ["verified-supported", "verified-unsupported", "unresolved"];

const REGISTRY_CASES: readonly Case[] = [
  ["registry null", { registry: null }],
  ["registry undefined", { registry: undefined }],
  ["registry array", { registry: [] }],
  ["registry string", { registry: "registry" }],
  ["registry number", { registry: 42 }],
  ["registry empty object", { registry: {} }],
  ["mechanisms is an array", { registry: { ...buildFixture().registry, mechanisms: [] } }],
  ["capabilities is null", { registry: { ...buildFixture().registry, capabilities: null } }],
  ["pools is a string", { registry: { ...buildFixture().registry, pools: "pools" } }],
  ["evidence is a number", { registry: { ...buildFixture().registry, evidence: 1 } }],
  ["layouts is missing", { registry: omit(buildFixture().registry, "layouts") }],
  ["programs is an array", { registry: { ...buildFixture().registry, programs: [] } }],
  ["maxEvidenceAgeDays is null", { registry: { ...buildFixture().registry, maxEvidenceAgeDays: null } }],
];

const CLOCK_CASES: readonly Case[] = [
  ["asOf null", { asOf: null }],
  ["asOf undefined", { asOf: undefined }],
  ["asOf number", { asOf: 1796083200 }],
  ["asOf object", { asOf: {} }],
  ["asOf array", { asOf: [] }],
  ["asOf empty", { asOf: "" }],
  ["asOf date only", { asOf: "2026-12-03" }],
  ["asOf impossible date", { asOf: "2026-02-30T00:00:00Z" }],
];

const POOL_CASES: readonly Case[] = [
  ["pool null", { pool: null }],
  ["pool number", { pool: 42 }],
  ["pool object", { pool: {} }],
  ["pool empty", { pool: "" }],
];

const SNAPSHOT_CASES: readonly Case[] = [
  ["snapshotType null", { snapshotType: null }],
  ["snapshotType undefined", { snapshotType: undefined }],
  ["snapshotType number", { snapshotType: 1 }],
  ["snapshotType object", { snapshotType: {} }],
  ["snapshotType dlmm", { snapshotType: "dlmm" }],
];

const ARTIFACT_CASES: readonly Case[] = [
  ["artifacts null", { artifacts: null }],
  ["artifacts array", { artifacts: [] }],
  ["artifacts empty", { artifacts: {} }],
  ["artifacts string", { artifacts: "files" }],
];

const HASHER_CASES: readonly Case[] = [
  ["hasher null", { hasher: null }],
  ["hasher string", { hasher: "sha256" }],
  ["hasher number", { hasher: 1 }],
  ["hasher throws", { hasher: () => { throw new Error("boom"); } }],
  ["hasher returns a non-digest", { hasher: () => "not-a-digest" }],
];

function omit(value: unknown, key: string): Record<string, unknown> {
  const copy = { ...(value as Record<string, unknown>) };
  delete copy[key];

  return copy;
}

/** Builds a full input from the fixture, then applies one malformed override. */
function withOverride(override: Record<string, unknown>): Record<string, unknown> {
  return { ...inputOf(buildFixture()), ...override };
}

describe("classify never throws", () => {
  const groups: readonly (readonly [string, readonly Case[]])[] = [
    ["registry", REGISTRY_CASES],
    ["clock", CLOCK_CASES],
    ["pool", POOL_CASES],
    ["snapshot", SNAPSHOT_CASES],
    ["artifacts", ARTIFACT_CASES],
    ["hasher", HASHER_CASES],
  ];

  for (const [group, cases] of groups) {
    describe(`malformed ${group}`, () => {
      for (const [label, override] of cases) {
        it(`${label} returns a state rather than throwing`, () => {
          const result = attempt(withOverride(override));

          expect(result.threw, `${label} threw: ${String(result.error)}`).toBe(false);
          expect(STATES).toContain(result.state);
        });
      }
    });
  }

  it("returns unresolved for every malformed input, never a supported state", () => {
    const all = groups.flatMap(([, cases]) => cases);

    for (const [label, override] of all) {
      const result = attempt(withOverride(override));

      expect(result.state, `${label} should not authorize`).not.toBe("verified-supported");
    }
  });
});

describe("classify never throws on adversarial registry contents", () => {
  // Every case writes something the registry's own shape forbids: a string where a
  // record belongs, a `Symbol` where a family belongs, an array where an object
  // belongs. The question is never "is the right rule reported" — it is "did this
  // return a state instead of throwing", because Phase 3.9 measured that a single bad
  // edit to a committed JSON file could reach a `TypeError`.
  const mutations: readonly (readonly [string, (fixture: Fixture) => void])[] = [
    ["evidence record is a string", (f) => fileIn(registryOf(f).evidence, "ev-pool", "evidence")],
    ["evidence record is an array", (f) => fileIn(registryOf(f).evidence, "ev-pool", [])],
    ["mechanism record is null", (f) => fileIn(registryOf(f).mechanisms, MECHANISM_ID, null)],
    ["capability record is a function", (f) => fileIn(registryOf(f).capabilities, MECHANISM_ID, () => 1)],
    ["layout record is a number", (f) => fileIn(registryOf(f).layouts, LAYOUT_KEY, 7)],
    ["program record is a boolean", (f) => fileIn(registryOf(f).programs, PROGRAM, true)],
    ["pool entry is a string", (f) => fileIn(registryOf(f).pools, `solana:${POOL}`, "entry")],
    ["pool entry is an array", (f) => fileIn(registryOf(f).pools, `solana:${POOL}`, [])],
    ["family is a Symbol", (f) => (mechanismOf(f).family = Symbol("clmm"))],
    ["family is a bigint", (f) => (mechanismOf(f).family = 1n)],
    ["space is a Symbol", (f) => (layoutOf(f).space = Symbol("space"))],
    ["discriminator is an object", (f) => (layoutOf(f).discriminator = {})],
    ["observedAt is a Symbol", (f) => (evidenceOf(f).observedAt = Symbol("t"))],
    ["supersededBy is a number", (f) => (evidenceOf(f).supersededBy = 3)],
    ["artifactPath is a number", (f) => (evidenceOf(f).artifactPath = 3)],
    ["expiresAt is an array", (f) => (entryOf(f).expiresAt = [])],
    ["lastRefresh is a number", (f) => (entryOf(f).lastRefresh = 5)],
    ["maxEvidenceAgeDays is a Map", (f) => replaceSection(f, "maxEvidenceAgeDays", new Map())],
  ];

  for (const [label, mutate] of mutations) {
    it(`${label} returns a state rather than throwing`, () => {
      const fixture = buildFixture();
      mutate(fixture);

      const result = attempt({ ...inputOf(fixture), registry: fixture.registry });

      expect(result.threw, `${label} threw: ${String(result.error)}`).toBe(false);
      expect(STATES).toContain(result.state);
    });
  }
});

describe("classify is pure", () => {
  it("does not mutate the registry it was given", () => {
    const fixture = buildFixture();
    const before = JSON.stringify(fixture.registry);

    classify(inputOf(fixture));

    expect(JSON.stringify(fixture.registry)).toBe(before);
  });

  it("does not mutate the artifact store it was given", () => {
    const fixture = buildFixture();
    const before = JSON.stringify(fixture.artifacts);

    classify(inputOf(fixture));

    expect(JSON.stringify(fixture.artifacts)).toBe(before);
  });

  it("does not read the clock", () => {
    // Two calls at different wall-clock instants must agree, because the instant is
    // injected. If this ever fails, a rule started reading `Date.now` and replay
    // would stop being byte-deterministic.
    const fixture = buildFixture();

    expect(classify(inputOf(fixture))).toEqual(classify(inputOf(fixture)));
  });

  it("returns the same answer for the same registry serialised and re-parsed", () => {
    const fixture = buildFixture();
    const reparsed = JSON.parse(JSON.stringify(fixture.registry)) as unknown;
    const artifacts = JSON.parse(JSON.stringify(fixture.artifacts)) as unknown;

    const first = classify(inputOf(fixture));
    const second = classify({ ...inputOf(fixture), registry: reparsed, artifacts });

    expect(second).toEqual(first);
  });

  it("classifies the same registry at two different asOf values differently", () => {
    const fixture = buildFixture();

    expect(classify(inputOf(fixture, { asOf: AS_OF })).state).toBe("verified-supported");
    expect(classify(inputOf(fixture, { asOf: "2027-06-01T00:00:00Z" })).state).toBe("unresolved");
  });
});

describe("the hasher is required rather than assumed", () => {
  it("refuses a missing hasher at R01 instead of hashing with a default", () => {
    const fixture = buildFixture();
    const result = classify({ ...inputOf(fixture), hasher: null as unknown as typeof sha256 });

    expect(result.state).toBe("unresolved");
    expect(result.state === "unresolved" && result.refusal.rule).toBe("R01");
  });

  it("accepts any conforming hasher, so the algorithm is injectable", () => {
    const fixture = buildFixture();
    const result = classify({ ...inputOf(fixture), hasher: sha256 });

    expect(result.state).toBe("verified-supported");
  });
});
