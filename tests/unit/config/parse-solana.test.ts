import { describe, it, expect } from "vitest";

import { loadConfig } from "../../../config/load-config.js";
import { parseSolana } from "../../../config/parse-solana.js";

/**
 * The Solana section is small, so every field is a place the on-chain format can
 * rot. The shipped value is tested for being read; each corruption is tested for
 * being rejected with a message that names the key.
 */

const SHIPPED = () => JSON.parse(JSON.stringify(loadConfig().solana));

describe("parseSolana", () => {
  it("reads the shipped memo settings", () => {
    const parsed = parseSolana(SHIPPED());

    expect(parsed.memoPrefix).toBe("ambang:v1");
    expect(parsed.commitment).toBe("confirmed");
    expect(parsed.minBalanceSol).toBe(0.01);
  });

  it("rejects an empty prefix", () => {
    expect(() => parseSolana({ ...SHIPPED(), memoPrefix: "" })).toThrow(/non-empty string/);
  });

  it("rejects whitespace in the prefix", () => {
    expect(() => parseSolana({ ...SHIPPED(), memoPrefix: "ambang v1" })).toThrow(
      /must not contain whitespace/,
    );
  });

  it("rejects a prefix that ends with a colon", () => {
    expect(() => parseSolana({ ...SHIPPED(), memoPrefix: "ambang:v1:" })).toThrow(
      /must not end with a colon/,
    );
  });

  it("rejects a commitment the writer cannot pass to the RPC", () => {
    expect(() => parseSolana({ ...SHIPPED(), commitment: "recent" })).toThrow(
      /must be one of processed, confirmed, finalized/,
    );
  });

  it("rejects a non-positive minimum balance", () => {
    expect(() => parseSolana({ ...SHIPPED(), minBalanceSol: 0 })).toThrow(/must be positive/);
  });

  it("rejects an unknown key", () => {
    expect(() => parseSolana({ ...SHIPPED(), retries: 3 })).toThrow(/unknown key\(s\): retries/);
  });

  it("rejects a missing key by name", () => {
    const raw = SHIPPED();
    delete raw.commitment;

    expect(() => parseSolana(raw)).toThrow(/solana is missing key\(s\): commitment/);
  });
});
