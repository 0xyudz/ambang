import { describe, it, expect } from "vitest";

import { loadConfig } from "../../../config/load-config.js";
import { parsePoolTypeByDex } from "../../../config/parse-pool-types.js";

/**
 * The overlap check is the whole reason this parser is separate. A DEX listed
 * under both models would make `inferPoolType` depend on branch order, and every
 * IL figure would inherit that order.
 */

const SHIPPED = () => JSON.parse(JSON.stringify(loadConfig())).poolTypeByDex;

describe("parsePoolTypeByDex", () => {
  it("reads the two lists from the shipped config", () => {
    const parsed = parsePoolTypeByDex(SHIPPED());
    expect(parsed.clmm).toContain("orca");
    expect(parsed.cp).toContain("raydium");
  });

  it("accepts a DEX id in neither list, because unknown is a valid answer", () => {
    expect(() => parsePoolTypeByDex({ clmm: ["orca"], cp: ["raydium"] })).not.toThrow();
  });

  it("rejects an id that appears in both lists, naming it", () => {
    expect(() => parsePoolTypeByDex({ clmm: ["orca"], cp: ["orca"] })).toThrow(
      /orca appears in both clmm and cp/,
    );
  });

  it("explains why the overlap is fatal", () => {
    expect(() => parsePoolTypeByDex({ clmm: ["orca"], cp: ["orca"] })).toThrow(
      /mapping order-dependent/,
    );
  });

  it("rejects a missing list", () => {
    expect(() => parsePoolTypeByDex({ clmm: ["orca"] })).toThrow(/missing key\(s\): cp/);
  });

  it("rejects an unknown key", () => {
    expect(() => parsePoolTypeByDex({ clmm: [], cp: [], other: [] })).toThrow(/unknown key\(s\): other/);
  });

  it("rejects a non-array list", () => {
    expect(() => parsePoolTypeByDex({ clmm: "orca", cp: [] })).toThrow(/must be an array/);
  });

  it("rejects a non-string entry and names its position", () => {
    expect(() => parsePoolTypeByDex({ clmm: [1], cp: [] })).toThrow(/poolTypeByDex\.clmm\[0\]/);
  });

  it("rejects an empty-string entry", () => {
    expect(() => parsePoolTypeByDex({ clmm: [""], cp: [] })).toThrow(/non-empty string/);
  });

  it("accepts two empty lists, which simply means every DEX is unknown", () => {
    expect(parsePoolTypeByDex({ clmm: [], cp: [] })).toEqual({ clmm: [], cp: [] });
  });
});

describe("the shipped classification is defensible", () => {
  it("does not classify the ambiguous meteora id, whose model the id does not state", () => {
    // `meteora` could be the DLMM or the legacy AMM. Guessing would mislabel the
    // model and silently change every IL figure for those pools.
    const parsed = parsePoolTypeByDex(SHIPPED());
    expect(parsed.clmm).not.toContain("meteora");
    expect(parsed.cp).not.toContain("meteora");
  });

  it("classifies orca as clmm, which is what the venue is", () => {
    expect(parsePoolTypeByDex(SHIPPED()).clmm).toContain("orca");
  });

  it("classifies raydium-clmm and raydium separately", () => {
    // The two Raydium ids are different venues: one concentrated, one constant
    // product. Treating them as one would be wrong for half the pools.
    const parsed = parsePoolTypeByDex(SHIPPED());
    expect(parsed.clmm).toContain("raydium-clmm");
    expect(parsed.cp).toContain("raydium");
  });
});
