import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";

import { sha256 as pureSha256 } from "../../../core/hash/sha256.js";
import { sha256 as nodeSha256 } from "../../../adapters/storage/sha256.js";
import { canonicalize } from "../../../core/hash/canonicalize.js";
import { digestWith } from "../../../core/hash/digest.js";

/**
 * The pure implementation has to be the same function as the Node one.
 *
 * A test against published vectors alone would be weak here: an implementation
 * can be right on `""` and `"abc"` and wrong on everything that needs more than
 * one block, or on the exact byte where padding no longer fits in the final
 * block. So the FIPS vectors are the floor and `node:crypto` is the ceiling —
 * every input below is hashed by both and compared.
 *
 * `node:crypto` is allowed in a test. It is the reference, not the thing under
 * test.
 */

/** One reference digest, computed by the platform rather than by this repo. */
function reference(input: string): string {
  return `sha256:${createHash("sha256").update(input, "utf8").digest("hex")}`;
}

/**
 * Inputs chosen at the boundaries, not at random.
 *
 * SHA-256 pads a message with `0x80` and an eight-byte length, so the block count
 * changes at 55, 56, 63, 64 and 119 bytes. An off-by-one in the padding shows up
 * at exactly those lengths and nowhere else.
 */
const CORPUS: readonly (readonly [label: string, input: string])[] = [
  ["empty", ""],
  ["one ascii byte", "a"],
  ["abc", "abc"],
  ["55 bytes, the last length that fits one block", "x".repeat(55)],
  ["56 bytes, the first length that needs a second block", "x".repeat(56)],
  ["63 bytes", "x".repeat(63)],
  ["64 bytes, exactly one block of message", "x".repeat(64)],
  ["119 bytes", "x".repeat(119)],
  ["120 bytes", "x".repeat(120)],
  ["two-byte UTF-8", "\u00e9"],
  ["four-byte UTF-8", "\u{1f600}"],
  ["mixed scripts", "Ambang \u2014 \u00b110% \u00b7 \u20ac1,234.56"],
  ["a canonical snapshot payload", canonicalize({ series: { day: [[1, 2, 3]] }, pool: { a: "b" } })],
  ["a long string", "ambang".repeat(5_000)],
];

describe("the pure sha256 matches node:crypto", () => {
  for (const [label, input] of CORPUS) {
    it(`agrees on ${label}`, () => {
      expect(pureSha256(input)).toBe(reference(input));
    });
  }
});

describe("the pure sha256 matches the FIPS 180-2 vectors", () => {
  it("hashes the empty string", () => {
    expect(pureSha256("")).toBe(
      "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("hashes \"abc\"", () => {
    expect(pureSha256("abc")).toBe(
      "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("hashes the 448-bit two-block vector", () => {
    // "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq" — FIPS 180-2,
    // the first vector that exercises the multi-block path.
    expect(
      pureSha256("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
    ).toBe("sha256:248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  });
});

describe("the two hashers are interchangeable", () => {
  it("produces the same digest for the same payload", () => {
    const payload = { b: 2, a: 1 };

    expect(digestWith(pureSha256, payload)).toBe(digestWith(nodeSha256, payload));
  });

  it("rebuilds a real receipt hash, which is the claim the result page makes", () => {
    // The browser hashes with the pure implementation; a judge's machine hashes
    // with `node:crypto` through `dist/engine.mjs`. If those two disagreed, the
    // page would display a hash the verifier could never reproduce — and both
    // would look perfectly valid on their own.
    const payload = {
      engineVersion: "1.0.0",
      snapshotHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
      params: { size: 1000, widthPct: 10, feeTier: 0.003 },
      result: { spot: 72.54385429203911, netUsd: 184.2 },
    };

    expect(digestWith(pureSha256, payload)).toBe(digestWith(nodeSha256, payload));
  });
});

describe("the pure sha256 keeps the properties the Node one is tested for", () => {
  it("tags the digest so a stored hash names its algorithm", () => {
    expect(pureSha256("anything").startsWith("sha256:")).toBe(true);
  });

  it("returns 64 lowercase hex characters after the prefix", () => {
    expect(pureSha256("anything").slice("sha256:".length)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes UTF-8 bytes, not UTF-16 code units", () => {
    // U+00E9 is the two bytes c3 a9. Hashing the code unit instead gives a
    // different digest, and no vector test would notice.
    expect(pureSha256("\u00e9")).toBe(
      "sha256:4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c",
    );
  });

  it("does not normalize Unicode", () => {
    expect(pureSha256("\u00e9")).not.toBe(pureSha256("e\u0301"));
  });

  it("is deterministic across calls", () => {
    expect(pureSha256("same input")).toBe(pureSha256("same input"));
  });

  it("changes when a single character changes", () => {
    expect(pureSha256("1000")).not.toBe(pureSha256("1001"));
  });
});
