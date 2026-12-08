import { describe, it, expect } from "vitest";

import { decodeBase64, hexPrefix } from "../../../core/registry/account-bytes.js";
import { poolAccountBytes } from "./fixture.js";

/**
 * A decoder that refuses, because R22 and R23 are measurements.
 *
 * ## Why not `atob` or `Buffer`
 *
 * `core/` may not import `node:buffer`, and `atob`'s leniency differs between
 * engines: some accept missing padding, some ignore whitespace, and none guarantees
 * the same byte count across versions. R22 compares a **length** and R23 compares
 * **eight bytes**, so a decoder that disagrees with another by one byte turns a
 * structural check into a coin flip.
 *
 * The round-trip cases below matter most: they prove the decoder agrees with the
 * encoder the fixture uses, which is the only way R22's length comparison can be
 * trusted.
 */
describe("decodeBase64", () => {
  it("decodes the empty string to zero bytes", () => {
    expect(decodeBase64("")).toEqual([]);
  });

  it("decodes the standard alphabet", () => {
    // "AAECAwQFBgc=" is bytes 0..7.
    expect(decodeBase64("AAECAwQFBgc=")).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("decodes the url-safe characters + and /", () => {
    expect(decodeBase64("+/+/")).toEqual([0xfb, 0xff, 0xbf]);
  });

  it("refuses unpadded input, because a byte count must not depend on padding", () => {
    // Solana RPC returns padded base64. Accepting an unpadded form would mean the
    // decoder has to infer a byte count from an ambiguous length, and R22 compares
    // exactly that count. Strict is the only reading that cannot be wrong.
    expect(decodeBase64("AAECAwQFBgc")).toBeNull();
  });

  it("round-trips a 1544-byte account payload", () => {
    const bytes = decodeBase64(poolAccountBytes(1544, "f7ede3f5d7c3de46"));

    expect(bytes).not.toBeNull();
    expect(bytes?.length).toBe(1544);
  });

  it("round-trips every length from 0 to 12", () => {
    for (let length = 0; length <= 12; length += 1) {
      const encoded = encode(new Array(length).fill(0).map((_, index) => index * 17));
      expect(decodeBase64(encoded)?.length).toBe(length);
    }
  });

  const invalid = ["!!!", "A", "AA A", "AA\nA", "-_-_", "AAAA=", "=AAA", "AAA==="];

  for (const text of invalid) {
    it(`refuses ${JSON.stringify(text)}`, () => {
      expect(decodeBase64(text)).toBeNull();
    });
  }
});

describe("hexPrefix", () => {
  it("renders the first eight bytes as lowercase hex", () => {
    expect(hexPrefix([0xf7, 0xed, 0xe3, 0xf5, 0xd7, 0xc3, 0xde, 0x46], 8)).toBe("f7ede3f5d7c3de46");
  });

  it("pads a byte below 0x10 to two characters", () => {
    expect(hexPrefix([0, 1, 2, 3, 4, 5, 6, 7], 8)).toBe("0001020304050607");
  });

  it("returns null when the account is shorter than the discriminator", () => {
    expect(hexPrefix([0xf7, 0xed], 8)).toBeNull();
  });

  it("reads only the first count bytes", () => {
    expect(hexPrefix([0xaa, 0xbb, 0xcc], 2)).toBe("aabb");
  });
});

/** The fixture's encoder, restated so the round-trip test does not import it twice. */
function encode(bytes: readonly number[]): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    out += alphabet.charAt(a >> 2);
    out += alphabet.charAt(((a & 3) << 4) | (b >> 4));
    out += index + 1 < bytes.length ? alphabet.charAt(((b & 15) << 2) | (c >> 6)) : "=";
    out += index + 2 < bytes.length ? alphabet.charAt(c & 63) : "=";
  }

  return out;
}
