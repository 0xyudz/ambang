import { describe, it, expect } from "vitest";

import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";
import type { Hasher } from "../../../core/hash/digest.js";

/**
 * Test 8 from `03-engine.md`: two runs over the same input produce
 * byte-identical output, regardless of how the object was built.
 *
 * A deterministic stub hasher is used throughout. The test must not depend on
 * Node, both because `core/` has to run in a browser and because a test that
 * fails when `node:crypto` changes its output is testing the wrong thing.
 */

/** Returns the text it was given, tagged. Proves the text reaches the hasher intact. */
const stubHasher: Hasher = (input) => `stub:${input}`;

describe("key order does not affect the hash", () => {
  it("serializes two objects with the same pairs in different order identically", () => {
    const a = { b: 2, a: 1 };
    const b = { a: 1, b: 2 };
    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it("sorts keys lexicographically", () => {
    expect(canonicalize({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });

  it("sorts at every level, not only the top", () => {
    const nested = { z: { d: 4, c: 3 }, a: { b: 2, a: 1 } };
    expect(canonicalize(nested)).toBe('{"a":{"a":1,"b":2},"z":{"c":3,"d":4}}');
  });

  it("sorts by UTF-16 code unit, not by locale", () => {
    // Uppercase sorts before lowercase in UTF-16; a locale-aware sort would
    // interleave them and produce a different hash on a different machine.
    expect(canonicalize({ b: 1, A: 2, a: 3 })).toBe('{"A":2,"a":3,"b":1}');
  });

  it("treats keys with different lengths by code unit, not by length", () => {
    expect(canonicalize({ ab: 1, a: 2 })).toBe('{"a":2,"ab":1}');
  });
});

describe("null and undefined are not interchangeable", () => {
  it("keeps null as null", () => {
    expect(canonicalize(null)).toBe("null");
    expect(canonicalize({ a: null })).toBe('{"a":null}');
  });

  it("throws when an object field is undefined", () => {
    expect(() => canonicalize({ a: undefined })).toThrow(TypeError);
  });

  it("names the field that was undefined", () => {
    expect(() => canonicalize({ widthPct: undefined })).toThrow(/"widthPct" is undefined/);
  });

  it("throws when an array element is undefined", () => {
    // JSON.stringify([undefined]) is "[null]", which invents a value.
    expect(() => canonicalize([1, undefined])).toThrow(/index 1 is undefined/);
  });

  it("distinguishes an absent key from a null value", () => {
    expect(canonicalize({ a: null })).not.toBe(canonicalize({}));
  });
});

describe("primitives", () => {
  it("serializes booleans as JSON literals", () => {
    expect(canonicalize(true)).toBe("true");
    expect(canonicalize(false)).toBe("false");
  });

  it("serializes numbers through the canonical formatter", () => {
    expect(canonicalize(1e-7)).toBe("0.0000001");
    expect(canonicalize(1e21)).toBe("1000000000000000000000");
    expect(canonicalize(-0)).toBe("0");
  });

  it("escapes strings the way JSON does, and keeps them verbatim otherwise", () => {
    expect(canonicalize("plain")).toBe('"plain"');
    expect(canonicalize('quote " inside')).toBe('"quote \\" inside"');
    expect(canonicalize("line\nbreak")).toBe('"line\\nbreak"');
    expect(canonicalize("tab\there")).toBe('"tab\\there"');
  });

  it("does not reorder or escape a string's characters", () => {
    expect(canonicalize("émile — ünïcode")).toBe('"émile — ünïcode"');
  });

  it("escapes a key containing a quote so the output stays parseable", () => {
    expect(canonicalize({ 'a"b': 1 })).toBe('{"a\\"b":1}');
  });
});

describe("arrays keep their order", () => {
  it("does not sort array elements", () => {
    expect(canonicalize([3, 1, 2])).toBe("[3,1,2]");
  });

  it("canonicalizes each element, including nested objects", () => {
    expect(canonicalize([{ b: 1, a: 2 }])).toBe('[{"a":2,"b":1}]');
  });

  it("serializes an empty array", () => {
    expect(canonicalize([])).toBe("[]");
  });

  it("serializes an empty object", () => {
    expect(canonicalize({})).toBe("{}");
  });
});

describe("types that have no deterministic form are rejected", () => {
  it("throws on a Date", () => {
    // A Date reaching the hasher means the caller never decided on a date
    // format. ISO string or nothing.
    expect(() => canonicalize(new Date(0))).toThrow(TypeError);
  });

  it("names Date in the message", () => {
    expect(() => canonicalize(new Date(0))).toThrow(/Date/);
  });

  it("throws on a function", () => {
    expect(() => canonicalize(() => 1)).toThrow(/function/);
  });

  it("throws on a symbol", () => {
    expect(() => canonicalize(Symbol("x"))).toThrow(/symbol/);
  });

  it("throws on a bigint", () => {
    expect(() => canonicalize(10n)).toThrow(/bigint/);
  });

  it("throws on undefined at the top level", () => {
    expect(() => canonicalize(undefined)).toThrow(/undefined/);
  });

  it("throws on a Map and a Set instead of serializing them as {}", () => {
    expect(() => canonicalize(new Map())).toThrow(/Map/);
    expect(() => canonicalize(new Set())).toThrow(/Set/);
  });

  it("throws on a class instance, which JSON.stringify would flatten to {}", () => {
    class Fee {
      readonly value = 0.003;
    }
    expect(() => canonicalize(new Fee())).toThrow(/Fee/);
  });

  it("throws on a typed array", () => {
    expect(() => canonicalize(new Uint8Array([1, 2]))).toThrow(TypeError);
  });

  it("accepts an object with a null prototype", () => {
    const bare = Object.create(null) as Record<string, unknown>;
    bare.a = 1;
    expect(canonicalize(bare)).toBe('{"a":1}');
  });
});

describe("determinism", () => {
  it("gives byte-identical output when called twice on the same object", () => {
    const value = { b: [1, { d: 4, c: 3 }], a: "x", n: 1e-7 };
    expect(canonicalize(value)).toBe(canonicalize(value));
  });

  it("gives byte-identical output for a value built in two different orders", () => {
    const first = { pool: "abc", params: { size: 1000, widthPct: 10 }, series: [[1, 2]] };
    const second = { series: [[1, 2]], params: { widthPct: 10, size: 1000 }, pool: "abc" };
    expect(canonicalize(first)).toBe(canonicalize(second));
  });

  it("adds no whitespace of its own", () => {
    // Whitespace inside a string value is data and must survive; whitespace
    // between tokens is what must never appear. Testing with a space-free value
    // is what makes this assertion about structure rather than about content.
    const text = canonicalize({ a: 1, b: [1, 2], c: { d: "xy" } });
    expect(text).toBe('{"a":1,"b":[1,2],"c":{"d":"xy"}}');
    expect(text).not.toMatch(/\s/);
  });

  it("preserves a space that is part of a string value", () => {
    expect(canonicalize({ d: "x y" })).toBe('{"d":"x y"}');
  });
});

describe("digestWith", () => {
  it("passes the canonical text to the hasher", () => {
    expect(digestWith(stubHasher, { b: 2, a: 1 })).toBe('stub:{"a":1,"b":2}');
  });

  it("returns exactly what the hasher returned", () => {
    expect(digestWith(() => "fixed", { a: 1 })).toBe("fixed");
  });

  it("canonicalizes before hashing, so key order cannot change the digest", () => {
    expect(digestWith(stubHasher, { a: 1, b: 2 })).toBe(digestWith(stubHasher, { b: 2, a: 1 }));
  });

  it("propagates a rejection instead of hashing an invalid value", () => {
    expect(() => digestWith(stubHasher, { a: undefined })).toThrow(TypeError);
    expect(() => digestWith(stubHasher, Number.NaN)).toThrow(RangeError);
  });

  it("calls the hasher exactly once per digest", () => {
    let calls = 0;
    const counting: Hasher = (input) => {
      calls += 1;
      return input;
    };
    digestWith(counting, { a: 1 });
    expect(calls).toBe(1);
  });
});
