import { describe, it, expect } from "vitest";

import { classify } from "../../../core/registry/classify.js";
import {
  artifactsOf,
  buildFixture,
  evidenceOf,
  inputOf,
  poolArtifact,
  PROGRAM,
  POOL,
  registryOf,
  responseValueOf,
} from "./fixture.js";
import { detailOf, ruleOf, usePoolArtifact, withAccount } from "./rule-helpers.js";

/**
 * R13–R19: the artifact bytes, and the account they describe.
 *
 * ## Why the digest is checked before the content
 *
 * The order is deliberate (Phase 3.12 §6.6): the digest proves the bytes are the
 * bytes the registry recorded, and only then is it worth asking what they say. A rule
 * that read `artifact.request.address` before R15 would be reading a value an
 * attacker controls and the registry never agreed to.
 *
 * ## Why R16 needs `request`
 *
 * A `getAccountInfo` response does not contain its own request. Without
 * `artifact.request.address`, pool A's artifact would satisfy pool B's entry whenever
 * the two happened to share a program and a layout — which is exactly the C1 attack.
 * The address in the request is what binds bytes to a pool.
 *
 * ## What the digest does not prove
 *
 * Consistency with a committed registry. Not authorship, and not that the bytes are
 * what the chain holds. A caller who can rewrite both the artifact and the registry
 * produces a self-consistent pair that passes every rule here (Phase 3.12 §4.7, H1
 * residual). Nothing in this file claims otherwise.
 *
 * ## Why each case re-records the digest
 *
 * Changing the artifact alone fails R15, so a test for R16 that only edited the
 * artifact would report `artifact-digest-mismatch` while claiming to test the pool
 * binding. `usePoolArtifact` re-records the digest so each rule is isolated.
 */
describe("R13 — the artifact is readable", () => {
  const unreadable: readonly (readonly [string, unknown])[] = [
    ["a directory", "DIRECTORY"],
    ["a zero-byte file", ""],
    ["invalid JSON", "{not json"],
    ["a JSON array", "[]"],
    ["a JSON scalar", "42"],
    ["a JSON null", "null"],
  ];

  for (const [label, value] of unreadable) {
    it(`refuses ${label}`, () => {
      const fixture = buildFixture();
      artifactsOf(fixture)["ev-pool.json"] = value;

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R13");
    });
  }

  it("refuses a missing artifact", () => {
    const fixture = buildFixture();
    delete artifactsOf(fixture)["ev-pool.json"];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R13");
  });

  it("refuses an artifact that parses but cannot be canonicalised", () => {
    const fixture = buildFixture();
    // A parsed object with an `undefined` field: JSON cannot produce this, but a
    // caller holding a parsed value can, and `canonicalize` throws on it.
    artifactsOf(fixture)["ev-pool.json"] = { ...poolArtifact(), extra: undefined };

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R13");
  });

  it("names the reason it could not read, so a reader knows what to fix", () => {
    const directory = buildFixture();
    artifactsOf(directory)["ev-pool.json"] = "DIRECTORY";
    const invalid = buildFixture();
    artifactsOf(invalid)["ev-pool.json"] = "{not json";

    expect(detailOf(classify(inputOf(directory)))).toContain("is-a-directory");
    expect(detailOf(classify(inputOf(invalid)))).toContain("not-json");
  });
});

/**
 * R14 — the declared digest is `sha256:<64 lowercase hex>`.
 *
 * ## Why the cases are JSON-valid values
 *
 * The digest comes out of `registry.json`, so every value a committed registry can
 * carry is representable here. `undefined` is deliberately absent: a registry
 * containing it cannot be canonicalised, so R01 refuses it first, and that is correct
 * rather than a gap — `undefined` is not JSON, so no committed file can hold it.
 *
 * The cases below are all things JSON *can* express, and each is refused by R14
 * specifically. That matters because the report previously justified R14's coverage
 * with the `undefined` case alone, which proved R01 rather than R14.
 */
describe("R14 — the declared digest is well formed", () => {
  const malformed: readonly (readonly [string, unknown])[] = [
    ["an empty string", ""],
    ["no prefix at all", "a".repeat(64)],
    ["a wrong prefix", `sha512:${"a".repeat(64)}`],
    ["a capitalised prefix", `SHA256:${"a".repeat(64)}`],
    ["a truncated digest", `sha256:${"a".repeat(63)}`],
    ["an over-long digest", `sha256:${"a".repeat(65)}`],
    ["uppercase hex, which is a different string", `sha256:${"A".repeat(64)}`],
    ["a non-hex character in the body", `sha256:${"z".repeat(64)}`],
    ["hex of the right length with one bad char", `sha256:${"a".repeat(63)}g`],
    ["no body", "sha256:"],
    ["the prefix alone with a colon", "sha256"],
    ["a short body", "sha256:short"],
    ["a number", 42],
    ["a float", 1.5],
    ["null", null],
    ["a boolean", true],
    ["an object", {}],
    ["an array", []],
    ["an array of hex", [`sha256:${"a".repeat(64)}`]],
  ];

  for (const [label, digest] of malformed) {
    it(`refuses ${label} as R14`, () => {
      const fixture = buildFixture();
      evidenceOf(fixture).artifactDigest = digest;

      const result = classify(inputOf(fixture));

      expect(result.state === "unresolved" && result.refusal).toEqual({
        rule: "R14",
        reason: "artifact-digest-malformed",
      });
    });
  }

  it("refuses an absent digest, rather than reading absence as no-check", () => {
    const fixture = buildFixture();
    delete evidenceOf(fixture).artifactDigest;

    const result = classify(inputOf(fixture));

    expect(result.state === "unresolved" && result.refusal.rule).toBe("R14");
  });

  it("accepts a well-formed digest, so the rule is not refusing everything", () => {
    // The positive control. Without it, a rule that refused every input would pass
    // every case above.
    const fixture = buildFixture();
    evidenceOf(fixture).artifactDigest = `sha256:${"0".repeat(64)}`;

    const result = classify(inputOf(fixture));

    // The digest is well formed but does not match the bytes, so R15 is what fires.
    // That is the proof R14 passed: a malformed digest would have stopped at R14.
    expect(result.state === "unresolved" && result.refusal.rule).toBe("R15");
  });

  it("is reached only when the earlier structural rules pass", () => {
    // R14 sits behind R08–R13. A malformed digest on an absent record is R08, not R14,
    // and the test asserts the precedence rather than assuming it.
    const fixture = buildFixture();
    evidenceOf(fixture).artifactDigest = "abc";
    delete registryOf(fixture).evidence["ev-pool"];

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R08");
  });
});

describe("R15 — the artifact bytes hash to the declared digest", () => {
  it("refuses an artifact edited after recording", () => {
    const fixture = buildFixture();
    artifactsOf(fixture)["ev-pool.json"] = { ...poolArtifact(), extra: 1 };

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R15");
  });

  it("refuses a digest that the bytes do not produce", () => {
    const fixture = buildFixture();
    evidenceOf(fixture).artifactDigest = `sha256:${"0".repeat(64)}`;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R15");
  });

  it("refuses a one-byte edit to the account payload", () => {
    const fixture = buildFixture();
    const edited = poolArtifact();
    const value = responseValueOf(edited);
    value.data = `${String(value.data).slice(0, 4)}A${String(value.data).slice(5)}`;
    artifactsOf(fixture)["ev-pool.json"] = edited;

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R15");
  });
});

describe("R16 — the artifact names this pool", () => {
  it("refuses another pool's artifact with the digest updated", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, poolArtifact({ request: { address: "Other1111111111111111111111111111111111111" } }));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R16");
  });

  it("refuses an artifact with no request at all", () => {
    const fixture = buildFixture();
    const withoutRequest = { ...poolArtifact() };
    delete withoutRequest.request;
    usePoolArtifact(fixture, withoutRequest);

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R16");
  });

  it("refuses a request whose address is not a string", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, poolArtifact({ request: { address: 42 } }));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R16");
  });
});

describe("R17 — the response carries an account", () => {
  const malformed: readonly (readonly [string, Record<string, unknown>])[] = [
    ["no response", { request: { address: POOL } }],
    ["no result", { request: { address: POOL }, response: {} }],
    ["no value", { request: { address: POOL }, response: { result: {} } }],
    ["no owner", { request: { address: POOL }, response: { result: { value: { data: "AAAA" } } } }],
    ["no data", { request: { address: POOL }, response: { result: { value: { owner: PROGRAM } } } }],
    [
      "data that is not base64",
      { request: { address: POOL }, response: { result: { value: { owner: PROGRAM, data: "!!!" } } } },
    ],
    [
      "data that is unpadded base64",
      { request: { address: POOL }, response: { result: { value: { owner: PROGRAM, data: "AAECAwQFBgc" } } } },
    ],
  ];

  for (const [label, artifact] of malformed) {
    it(`refuses ${label}`, () => {
      const fixture = buildFixture();
      usePoolArtifact(fixture, artifact);

      expect(ruleOf(classify(inputOf(fixture)))).toBe("R17");
    });
  }
});

describe("R18 — the artifact's timestamp agrees with the record", () => {
  it("refuses a disagreeing timestamp", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, { ...poolArtifact(), observedAt: "2020-01-01T00:00:00Z" });

    const result = classify(inputOf(fixture));

    expect(ruleOf(result)).toBe("R18");
    expect(detailOf(result)).toBe("timestamp-disagreement");
  });

  it("accepts an agreeing timestamp", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, { ...poolArtifact(), observedAt: "2026-12-01T00:00:00Z" });

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });

  it("accepts an absent timestamp, because the record is the source of truth", () => {
    expect(classify(inputOf(buildFixture())).state).toBe("verified-supported");
  });
});

describe("R19 — the account is owned by the recorded program", () => {
  it("refuses a correct discriminator owned by another program", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1544, "f7ede3f5d7c3de46", "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc"));

    expect(ruleOf(classify(inputOf(fixture)))).toBe("R19");
  });

  it("accepts an account owned by the recorded program", () => {
    const fixture = buildFixture();
    usePoolArtifact(fixture, withAccount(1544, "f7ede3f5d7c3de46", PROGRAM));

    expect(classify(inputOf(fixture)).state).toBe("verified-supported");
  });
});
