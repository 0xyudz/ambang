import { describe, it, expect } from "vitest";

import { sha256 } from "../../../adapters/storage/sha256.js";

/**
 * Unlike the `core/` hash tests, this one is allowed to use real crypto. It is
 * an adapter; `node:crypto` is the thing under test.
 *
 * The empty-string and "abc" digests below are the published SHA-256 test
 * vectors from FIPS 180-2. If these ever fail, the environment's crypto is not
 * SHA-256 and every stored hash is worthless — which is worth knowing before a
 * judge finds out.
 */

describe("sha256", () => {
  it("matches the FIPS 180-2 vector for the empty string", () => {
    expect(sha256("")).toBe(
      "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("matches the FIPS 180-2 vector for \"abc\"", () => {
    expect(sha256("abc")).toBe(
      "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("prefixes the algorithm so a stored hash says how it was made", () => {
    expect(sha256("anything").startsWith("sha256:")).toBe(true);
  });

  it("returns 64 lowercase hex characters after the prefix", () => {
    const hex = sha256("anything").slice("sha256:".length);
    expect(hex).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is deterministic", () => {
    expect(sha256("same input")).toBe(sha256("same input"));
  });

  it("changes when a single character changes", () => {
    expect(sha256("1000")).not.toBe(sha256("1001"));
  });

  it("hashes UTF-8 bytes, not UTF-16 code units", () => {
    // "é" is the single code point U+00E9, which is the two bytes c3 a9 in
    // UTF-8. Hashing those bytes gives this digest; hashing the UTF-16 code
    // unit instead would give something else, and nothing else in the suite
    // would notice.
    expect(sha256("é")).toBe(
      "sha256:4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c",
    );
  });

  it("does not normalize Unicode, so a composed and a decomposed form differ", () => {
    // U+00E9 versus "e" followed by U+0301: visually identical, different bytes.
    // Normalization is a decision the caller must make, not one the hasher
    // should make silently.
    expect(sha256("é")).not.toBe(sha256("e\u0301"));
  });
});
