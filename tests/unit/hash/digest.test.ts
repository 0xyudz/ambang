import { describe, it, expect } from "vitest";

import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";
import type { Hasher } from "../../../core/hash/digest.js";

/**
 * `digest.ts` is three lines of glue, and that is exactly why it needs a test.
 *
 * The whole safety property of the hashing path is "the hasher never sees
 * anything but canonical text". If someone later moves `canonicalize` out to
 * the caller, or hashes the object directly, every result hash changes and no
 * existing test would notice.
 */

describe("digestWith", () => {
  it("hands the hasher canonical text, not the raw value", () => {
    const seen: string[] = [];
    const recording: Hasher = (input) => {
      seen.push(input);
      return "digest";
    };

    digestWith(recording, { b: 2, a: 1 });

    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe('{"a":1,"b":2}');
  });

  it("passes exactly canonicalize(value) to the hasher", () => {
    const value = { series: [[1, 2]], pool: "abc", n: 1e-7 };
    let received = "";
    const recording: Hasher = (input) => {
      received = input;
      return "digest";
    };

    digestWith(recording, value);

    expect(received).toBe(canonicalize(value));
  });

  it("returns the hasher's output unchanged, tag included", () => {
    expect(digestWith(() => "sha256:deadbeef", { a: 1 })).toBe("sha256:deadbeef");
  });

  it("is indifferent to key insertion order", () => {
    const stub: Hasher = (input) => input;
    expect(digestWith(stub, { a: 1, b: 2 })).toBe(digestWith(stub, { b: 2, a: 1 }));
  });

  it("is indifferent to which values are equal but differently written", () => {
    const stub: Hasher = (input) => input;
    expect(digestWith(stub, { n: -0 })).toBe(digestWith(stub, { n: 0 }));
  });

  it("throws before calling the hasher when the value cannot be canonicalized", () => {
    let called = false;
    const stub: Hasher = (input) => {
      called = true;
      return input;
    };

    expect(() => digestWith(stub, { a: undefined })).toThrow(TypeError);
    expect(called).toBe(false);
  });

  it("throws before calling the hasher on a Date", () => {
    let called = false;
    const stub: Hasher = (input) => {
      called = true;
      return input;
    };

    expect(() => digestWith(stub, new Date(0))).toThrow(/Date/);
    expect(called).toBe(false);
  });

  it("rejects a non-finite number rather than hashing null", () => {
    const stub: Hasher = (input) => input;
    expect(() => digestWith(stub, { fee: Number.NaN })).toThrow(RangeError);
  });
});
