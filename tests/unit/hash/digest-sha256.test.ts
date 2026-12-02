import { describe, it, expect } from "vitest";

import { sha256 } from "../../../adapters/storage/sha256.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";

/**
 * The two halves of the hashing path, wired together.
 *
 * `core/hash` is tested against a stub hasher so it never depends on Node.
 * `adapters/storage/sha256` is tested against the published FIPS vectors. But
 * neither test proves the halves fit: a stub that echoes its input would pass
 * every core test while the real pipeline produced a different string than the
 * one `scripts/verify.mjs` recomputes.
 *
 * The digest asserted below was computed independently with
 * `sha256(JSON.stringify(canonical text))` before this test was written. It is
 * not a value copied from this implementation's output.
 */

describe("the canonical text and the Node hasher fit together", () => {
  it("hashes a simple object to the independently computed digest", () => {
    const digest = digestWith(sha256, { b: 2, a: 1 });

    // canonical text is {"a":1,"b":2}
    expect(canonicalize({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
    expect(digest).toBe("sha256:43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777");
  });

  it("produces the same digest for the same pairs in a different order", () => {
    expect(digestWith(sha256, { a: 1, b: 2 })).toBe(digestWith(sha256, { b: 2, a: 1 }));
  });

  it("tags the digest so a stored hash names its algorithm", () => {
    expect(digestWith(sha256, { a: 1 }).startsWith("sha256:")).toBe(true);
  });

  it("is reproducible across separate calls", () => {
    const value = { pool: "Czfq", series: [[1, 2, 3]], n: 1e-7 };
    expect(digestWith(sha256, value)).toBe(digestWith(sha256, value));
  });

  it("changes the digest when a single value changes", () => {
    expect(digestWith(sha256, { size: 1000 })).not.toBe(digestWith(sha256, { size: 1001 }));
  });

  it("refuses to hash an unserializable value rather than hashing a placeholder", () => {
    expect(() => digestWith(sha256, { when: new Date(0) })).toThrow(/Date/);
    expect(() => digestWith(sha256, { n: Number.NaN })).toThrow(RangeError);
  });
});
