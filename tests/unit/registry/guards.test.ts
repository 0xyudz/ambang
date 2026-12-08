import { describe, it, expect } from "vitest";

import { sha256 } from "../../../adapters/storage/sha256.js";
import { digestOrNull, isDigest, isEngineModel, isRecord, unknownKeyOf } from "../../../core/registry/guards.js";

/**
 * The primitives every rule is built from.
 *
 * ## Why `digestOrNull` gets its own cases
 *
 * Phase 3.11 M7: `canonicalize` throws on `undefined` fields and on non-finite
 * numbers, and an artifact comes off a filesystem. The probe's **first draft of its
 * own receipt recomputation** crashed on exactly this, which is why the guard is at
 * every digest call rather than at one. Both boundaries are tested here: a value
 * `canonicalize` refuses, and a hasher that is not a function.
 */
describe("isRecord", () => {
  it("accepts a plain object", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
  });

  it("refuses null, arrays, and scalars", () => {
    expect(isRecord(null)).toBe(false);
    expect(isRecord([])).toBe(false);
    expect(isRecord("x")).toBe(false);
    expect(isRecord(42)).toBe(false);
    expect(isRecord(undefined)).toBe(false);
  });
});

describe("isDigest", () => {
  it("accepts sha256 followed by 64 lowercase hex characters", () => {
    expect(isDigest(`sha256:${"a".repeat(64)}`)).toBe(true);
    expect(isDigest(`sha256:${"0123456789abcdef".repeat(4)}`)).toBe(true);
  });

  const rejected = [
    "abc",
    "",
    `sha256:${"a".repeat(63)}`,
    `sha256:${"a".repeat(65)}`,
    `sha256:${"A".repeat(64)}`,
    `SHA256:${"a".repeat(64)}`,
    `sha256:${"g".repeat(64)}`,
    "a".repeat(64),
    42,
    null,
    undefined,
  ];

  for (const value of rejected) {
    it(`refuses ${JSON.stringify(value)}`, () => {
      expect(isDigest(value)).toBe(false);
    });
  }
});

describe("isEngineModel", () => {
  it("accepts the two models the engine can run", () => {
    expect(isEngineModel("clmm")).toBe(true);
    expect(isEngineModel("cp")).toBe(true);
  });

  it("refuses dlmm, which is a mechanism family with no model", () => {
    expect(isEngineModel("dlmm")).toBe(false);
  });

  it("refuses unknown, which is a pool type and not a model", () => {
    expect(isEngineModel("unknown")).toBe(false);
  });

  it("refuses case variants and non-strings", () => {
    for (const value of ["CLMM", "Cp", "", null, 42, undefined]) {
      expect(isEngineModel(value)).toBe(false);
    }
  });
});

describe("unknownKeyOf", () => {
  it("returns the first key outside the allowed set", () => {
    expect(unknownKeyOf({ a: 1, b: 2, z: 3 }, ["a", "b"])).toBe("z");
  });

  it("returns null when every key is allowed", () => {
    expect(unknownKeyOf({ a: 1, b: 2 }, ["a", "b", "c"])).toBeNull();
  });

  it("returns null for an empty object", () => {
    expect(unknownKeyOf({}, ["a"])).toBeNull();
  });
});

describe("digestOrNull", () => {
  it("hashes a canonicalisable value", () => {
    expect(digestOrNull(sha256, { b: 2, a: 1 })).toBe(sha256('{"a":1,"b":2}'));
  });

  it("returns null for a non-function hasher", () => {
    expect(digestOrNull(null, { a: 1 })).toBeNull();
    expect(digestOrNull("sha256", { a: 1 })).toBeNull();
  });

  it("returns null rather than throwing on an undefined field", () => {
    expect(digestOrNull(sha256, { a: undefined })).toBeNull();
  });

  it("returns null rather than throwing on a non-finite number", () => {
    expect(digestOrNull(sha256, { a: Number.NaN })).toBeNull();
    expect(digestOrNull(sha256, { a: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it("returns null rather than throwing on a Date", () => {
    expect(digestOrNull(sha256, new Date(0))).toBeNull();
  });

  it("returns null rather than throwing on a function", () => {
    expect(digestOrNull(sha256, () => 1)).toBeNull();
  });

  it("returns null rather than throwing on a circular reference", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(digestOrNull(sha256, circular)).toBeNull();
  });
});
