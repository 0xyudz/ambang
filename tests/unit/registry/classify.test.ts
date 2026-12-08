import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import { RULES } from "../../../core/registry/rules.js";
import { buildFixture, capabilityOf, evidenceOf, inputOf, mechanismOf } from "./fixture.js";
import { ruleOf } from "./rule-helpers.js";

/**
 * The pipeline: order, refusal propagation, and the shape of the answer.
 *
 * ## Why this file exists alongside the per-module rule suites
 *
 * The rule suites prove each check fires. This one proves the checks are **composed
 * correctly** — that the first failing rule is the one reported, that a refusal is
 * never swallowed by a later stage, and that the three variants carry exactly the
 * fields the contract says. Those are properties of `classify` itself rather than of
 * any single rule, and they would all survive a per-rule suite that passed.
 *
 * ## Why order is asserted rather than assumed
 *
 * Phase 3.12 §6.6 fixes the order: structural checks before byte checks, and
 * freshness before the bytes are trusted. A pipeline that ran the byte checks first
 * would still refuse every bad input — it would just report a different rule, and a
 * reader would be sent to the wrong file. The two-conflicts cases below make the
 * order observable.
 *
 * ## The one deliberate departure from the numbering
 *
 * R03 runs between R12 and R37 rather than at position 3. The contract numbers it R03
 * because it is about the clock, but it cannot run before R08 has produced an
 * evidence record whose timestamp it needs. The reference implementation places it
 * there too; the placement is stated in `classify.ts` rather than left for a reader to
 * notice.
 */
describe("the answer's shape", () => {
  it("returns verified-supported with an authorization for a coherent pool", () => {
    const result = classify(inputOf(buildFixture()));

    expect(result.state).toBe("verified-supported");
    expect(Object.keys(result).sort()).toEqual(["authorization", "state"]);
  });

  it("returns verified-unsupported with a finding and no authorization", () => {
    const fixture = buildFixture();
    capabilityOf(fixture).modelAvailable = false;

    const result = classify(inputOf(fixture));

    expect(Object.keys(result).sort()).toEqual(["family", "mechanismId", "refusal", "state"]);
  });

  it("returns unresolved with nothing but a refusal", () => {
    const result = classify(inputOf(buildFixture(), { pool: "unknown" }));

    expect(Object.keys(result).sort()).toEqual(["refusal", "state"]);
  });

  it("gives every refusal a rule id that exists in the table", () => {
    const fixture = buildFixture();
    delete mechanismOf(fixture).family;

    const result = classify(inputOf(fixture));

    expect(result.state).toBe("unresolved");
    expect(Object.keys(RULES)).toContain(result.state === "unresolved" ? result.refusal.rule : "");
  });
});

describe("the first failing rule is the one reported", () => {
  it("reports R01 rather than a later rule when the registry is malformed", () => {
    expect(ruleOf(classify({ ...inputOf(buildFixture()), registry: null }))).toBe("R01");
  });

  it("reports R02 rather than R04 when both the clock and the entry are wrong", () => {
    const result = classify({ ...inputOf(buildFixture(), { pool: "unknown" }), asOf: "not-a-date" });

    expect(ruleOf(result)).toBe("R02");
  });

  it("reports R04 rather than R07 when the entry is absent", () => {
    const fixture = buildFixture();
    fixture.registry.pools = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R04");
  });

  it("reports R08 rather than R13 when the evidence record is absent", () => {
    const fixture = buildFixture();
    fixture.registry.evidence = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R08");
  });

  it("reports R12 rather than R13 when the kind is wrong and the artifact is missing", () => {
    // Freshness before the bytes: the record's own validity is checked before the
    // artifact it names is read.
    const fixture = buildFixture();
    evidenceOf(fixture).kind = "account-layout";
    fixture.artifacts = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R12");
  });

  it("reports R38 rather than R13 when the evidence is stale and the artifact is missing", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2020-01-01T00:00:00Z";
    fixture.artifacts = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });

  it("reports R13 rather than R20 when the artifact is missing and the layout is absent", () => {
    const fixture = buildFixture();
    delete fixture.artifacts["ev-pool.json"];
    fixture.registry.layouts = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R13");
  });

  it("reports R24 rather than R31 when the mechanism is absent and the snapshot type is unknown", () => {
    const fixture = buildFixture();
    fixture.registry.mechanisms = {};

    expect(ruleOf(classify(inputOf(fixture, { snapshotType: "unknown" })))).toBe("R24");
  });

  it("reports R31 rather than R33 when the snapshot type is unknown and the program is absent", () => {
    const fixture = buildFixture();
    fixture.registry.programs = {};

    expect(ruleOf(classify(inputOf(fixture, { snapshotType: "unknown" })))).toBe("R31");
  });

  it("reports R33 rather than R34 when the program record is absent and its artifact is missing", () => {
    const fixture = buildFixture();
    fixture.registry.programs = {};
    delete fixture.artifacts["ev-program.json"];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R33");
  });
});

describe("a refusal is never swallowed", () => {
  it("does not proceed to the byte checks after a freshness refusal", () => {
    // The artifact is deliberately made unreadable as well. If a later stage ran
    // anyway, it would report R13; it must not.
    const fixture = buildFixture();
    evidenceOf(fixture).observedAt = "2020-01-01T00:00:00Z";
    fixture.artifacts = {};

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R38");
  });

  it("does not report a supported state for any single mutation of the baseline", () => {
    const mutations: readonly ((fixture: ReturnType<typeof buildFixture>) => void)[] = [
      (f) => (f.registry.pools = {}),
      (f) => (f.registry.evidence = {}),
      (f) => (f.registry.layouts = {}),
      (f) => (f.registry.mechanisms = {}),
      (f) => (f.registry.capabilities = {}),
      (f) => (f.registry.programs = {}),
      (f) => (f.registry.maxEvidenceAgeDays = {}),
      (f) => (f.artifacts = {}),
      (f) => (mechanismOf(f).family = "banana"),
      (f) => (capabilityOf(f).modelAvailable = false),
    ];

    for (const mutate of mutations) {
      const fixture = buildFixture();
      mutate(fixture);

      expect(classify(inputOf(fixture)).state).not.toBe("verified-supported");
    }
  });
});

describe("the three states are distinguishable without reading the reason", () => {
  it("distinguishes verified-unsupported from unresolved by state alone", () => {
    const unsupported = buildFixture();
    capabilityOf(unsupported).modelAvailable = false;

    const unresolved = buildFixture();
    mechanismOf(unresolved).family = "banana";

    const a = classify(inputOf(unsupported));
    const b = classify(inputOf(unresolved));

    expect(a.state).toBe("verified-unsupported");
    expect(b.state).toBe("unresolved");
    expect(a.state).not.toBe(b.state);
  });

  it("distinguishes verified-supported from the other two by the authorization field", () => {
    const supported = classify(inputOf(buildFixture()));
    const unsupportedFixture = buildFixture();
    capabilityOf(unsupportedFixture).modelAvailable = false;
    const unsupported = classify(inputOf(unsupportedFixture));
    const unresolved = classify(inputOf(buildFixture(), { pool: "unknown" }));

    expect(Object.hasOwn(supported, "authorization")).toBe(true);
    expect(Object.hasOwn(unsupported, "authorization")).toBe(false);
    expect(Object.hasOwn(unresolved, "authorization")).toBe(false);
  });
});
