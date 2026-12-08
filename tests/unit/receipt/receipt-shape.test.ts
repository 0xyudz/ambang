import { describe, it, expect } from "vitest";

import {
  asAuthorization,
  describeAuthorizationProblems,
  hasExactlyKeys,
  ISSUED_RECEIPT_KEYS,
  LEGACY_RECEIPT_KEYS,
  readReceiptShape,
  RECEIPT_SCHEMA_V2,
} from "../../../core/receipt/receipt-shape.js";
import type { Authorization } from "../../../core/types/authorization.js";

/**
 * One reader, two shapes.
 *
 * ## Why this file carries most of the boundary's weight
 *
 * Phase 3.11 measured that `application/verify-result.ts` and `scripts/verify.mjs`
 * each decided for themselves what a valid receipt looked like, so "is this receipt
 * well formed" had two answers. This reader is now the only one, and both verifiers
 * call it. That makes its refusals the contract: if it accepted a hybrid, both
 * verifiers would accept it too.
 *
 * ## Why every refusal has its own name
 *
 * A hybrid — `schema` present but `authorization` missing, or the reverse — must be
 * `malformed`, never "legacy". If a dropped field could fall back to the legacy
 * shape, deleting two fields would downgrade a receipt, and the legacy path would
 * become an issuance path by another name.
 */

const AUTHORIZATION: Authorization = {
  mechanismId: "raydium-clmm",
  family: "clmm",
  registryVersion: "1.0.0",
  registryHash: `sha256:${"a".repeat(64)}`,
  classifiedAsOf: "2026-12-03T00:00:00.000Z",
};

const LEGACY = {
  resultId: "r-1",
  engineVersion: "1.0.0",
  snapshotHash: `sha256:${"b".repeat(64)}`,
  pool: "pool",
  date: "2026-12-02",
  params: {},
  resultHash: `sha256:${"c".repeat(64)}`,
  createdAt: "2026-12-03T00:00:00.000Z",
};

const ISSUED = { ...LEGACY, schema: RECEIPT_SCHEMA_V2, authorization: AUTHORIZATION };

describe("the key sets", () => {
  it("legacy is the eight keys every receipt has carried", () => {
    expect(LEGACY_RECEIPT_KEYS).toHaveLength(8);
    expect([...LEGACY_RECEIPT_KEYS].sort()).toEqual(Object.keys(LEGACY).sort());
  });

  it("issued is the legacy eight plus the two that make it an issuance", () => {
    expect(ISSUED_RECEIPT_KEYS).toHaveLength(10);
    expect([...ISSUED_RECEIPT_KEYS].sort()).toEqual(Object.keys(ISSUED).sort());
  });

  it("names the schema value the discriminator accepts", () => {
    expect(RECEIPT_SCHEMA_V2).toBe("receipt/v2");
  });
});

describe("reading a legacy receipt", () => {
  it("accepts exactly the eight keys", () => {
    expect(readReceiptShape(LEGACY)).toEqual({ kind: "legacy" });
  });

  it("refuses a legacy receipt carrying a stray authorization", () => {
    // The signature of a v2 receipt whose `schema` was stripped. Accepting it would
    // make the strip a way to move a receipt onto the weaker path.
    expect(readReceiptShape({ ...LEGACY, authorization: AUTHORIZATION })).toEqual({
      kind: "malformed",
      problems: ["legacy-with-authorization"],
    });
  });

  it("refuses a legacy receipt with a missing key", () => {
    const missing: Record<string, unknown> = { ...LEGACY };
    delete missing.resultHash;

    expect(readReceiptShape(missing)).toEqual({
      kind: "malformed",
      problems: ["legacy-key-set"],
    });
  });

  it("refuses a legacy receipt with an extra unknown key", () => {
    expect(readReceiptShape({ ...LEGACY, extra: 1 })).toEqual({
      kind: "malformed",
      problems: ["legacy-key-set"],
    });
  });
});

describe("reading a v2 receipt", () => {
  it("accepts the ten keys with a valid authorization", () => {
    expect(readReceiptShape(ISSUED)).toEqual({ kind: "v2" });
  });

  it("refuses a schema it does not know", () => {
    expect(readReceiptShape({ ...ISSUED, schema: "receipt/v3" })).toEqual({
      kind: "malformed",
      problems: ["unknown-schema"],
    });
  });

  it("refuses a v2 receipt with no authorization", () => {
    const missing: Record<string, unknown> = { ...ISSUED };
    delete missing.authorization;

    expect(readReceiptShape(missing)).toEqual({
      kind: "malformed",
      problems: ["v2-missing-authorization"],
    });
  });

  it("refuses a v2 receipt with an extra unknown key", () => {
    expect(readReceiptShape({ ...ISSUED, extra: 1 })).toEqual({
      kind: "malformed",
      problems: ["v2-key-set"],
    });
  });

  it("refuses a v2 receipt whose authorization is not an object", () => {
    for (const value of [null, "authorization", 1, []]) {
      expect(readReceiptShape({ ...ISSUED, authorization: value })).toEqual({
        kind: "malformed",
        problems: ["authorization-not-an-object"],
      });
    }
  });

  it("refuses an authorization with a missing or extra key", () => {
    const partial: Record<string, unknown> = { ...AUTHORIZATION };
    delete partial.registryHash;

    expect(readReceiptShape({ ...ISSUED, authorization: partial })).toEqual({
      kind: "malformed",
      problems: ["authorization-key-set"],
    });
    expect(
      readReceiptShape({ ...ISSUED, authorization: { ...AUTHORIZATION, extra: 1 } }),
    ).toEqual({ kind: "malformed", problems: ["authorization-key-set"] });
  });
});

describe("values that are not receipts at all", () => {
  it("refuses null, arrays, strings and numbers", () => {
    for (const value of [null, undefined, [], "receipt", 1, true]) {
      expect(readReceiptShape(value).kind).toBe("malformed");
    }
  });

  it("refuses the empty object, naming the key set", () => {
    expect(readReceiptShape({})).toEqual({ kind: "malformed", problems: ["legacy-key-set"] });
  });
});

describe("authorization fields, one refusal per field", () => {
  const cases: readonly (readonly [string, unknown, string])[] = [
    ["mechanismId", "", "authorization.mechanismId"],
    ["mechanismId", 1, "authorization.mechanismId"],
    ["family", "dlmm", "authorization.family"],
    ["family", "unknown", "authorization.family"],
    ["family", null, "authorization.family"],
    ["registryVersion", 1, "authorization.registryVersion"],
    ["registryHash", "sha256:short", "authorization.registryHash"],
    ["classifiedAsOf", "2026-02-30T00:00:00Z", "authorization.classifiedAsOf"],
  ];

  it("names the exact field that failed", () => {
    for (const [field, value, expected] of cases) {
      const problems = describeAuthorizationProblems({ ...AUTHORIZATION, [field]: value });

      expect(problems).toEqual([expected]);
    }
  });

  it("reports every failing field at once, so a reader sees all of it", () => {
    const problems = describeAuthorizationProblems({
      mechanismId: "",
      family: "dlmm",
      registryVersion: 1,
      registryHash: "nope",
      classifiedAsOf: "not-a-date",
    });

    expect(problems).toHaveLength(5);
  });

  it("accepts a valid authorization with no problems", () => {
    expect(describeAuthorizationProblems(AUTHORIZATION)).toEqual([]);
  });

  it("refuses a family the engine cannot run, even though it is a mechanism family", () => {
    // `dlmm` is a real mechanism family and not an engine model. A receipt claiming
    // it would name a model that does not exist, so it must be unrepresentable.
    expect(describeAuthorizationProblems({ ...AUTHORIZATION, family: "dlmm" })).toEqual([
      "authorization.family",
    ]);
  });
});

describe("asAuthorization narrows only after validation", () => {
  it("returns the value unchanged when it is valid", () => {
    expect(asAuthorization(AUTHORIZATION)).toEqual(AUTHORIZATION);
  });

  it("throws when called on something that was not validated", () => {
    // The cast follows a check; it does not replace one. A caller that skipped the
    // check gets an error rather than an object typed as an authorization.
    expect(() => asAuthorization({})).toThrow(/not validated/);
    expect(() => asAuthorization(null)).toThrow(/not validated/);
  });
});

describe("hasExactlyKeys compares sets, not subsets", () => {
  it("accepts the same keys in any order", () => {
    expect(hasExactlyKeys({ b: 1, a: 2 }, ["a", "b"])).toBe(true);
  });

  it("refuses a missing key", () => {
    expect(hasExactlyKeys({ a: 1 }, ["a", "b"])).toBe(false);
  });

  it("refuses an extra key", () => {
    expect(hasExactlyKeys({ a: 1, b: 2, c: 3 }, ["a", "b"])).toBe(false);
  });
});
