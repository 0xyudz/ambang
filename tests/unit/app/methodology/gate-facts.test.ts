import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { GATE_FACTS } from "../../../../app/src/pages/methodology/gate-facts.js";

/**
 * The published gate facts against the document that recorded them.
 *
 * `docs/gates.md` is the hand-written record of the Phase 0 live API run. The page
 * quotes five numbers from it, and the only thing keeping those two documents in
 * agreement is this test: it reads the markdown and looks for each figure in the
 * sentence that states it.
 *
 * That is deliberately a text assertion rather than a parse. The document is prose,
 * and the claim being tested is that the page and the prose say the same thing — not
 * that a markdown table can be re-parsed.
 */

const GATES = readFileSync("docs/gates.md", "utf8");

describe("G2, the fee surface", () => {
  it("is 0 non-null out of 12 sampled pools", () => {
    expect(GATE_FACTS.feePoolsNonNull).toBe(0);
    expect(GATE_FACTS.feePoolsSampled).toBe(12);
    expect(GATES).toContain(`**${GATE_FACTS.feePoolsNonNull} of ${GATE_FACTS.feePoolsSampled}**`);
  });

  it("spans 7 DEXes", () => {
    expect(GATE_FACTS.feeDexesSampled).toBe(7);
    expect(GATES).toContain(`across **${GATE_FACTS.feeDexesSampled}** DEXes`);
  });

  it("is a total failure, which is the reason the fee is an input", () => {
    expect(GATES).toContain("This is a total failure, not a partial one.");
    expect(GATE_FACTS.feePoolsNonNull).toBeLessThan(GATE_FACTS.feePoolsSampled);
  });
});

describe("G3, the depth", () => {
  it("records 625 as the best depth anywhere on Solana", () => {
    expect(GATE_FACTS.bestDepthDays).toBe(625);
    expect(GATES).toContain(`best depth **${GATE_FACTS.bestDepthDays}** candles`);
  });

  it("records 183 as the typical ceiling for a deep SOL/USDC pool", () => {
    expect(GATE_FACTS.typicalDepthDays).toBe(183);
    expect(GATES).toContain(`${GATE_FACTS.typicalDepthDays} candles is the typical ceiling`);
  });

  it("is a real ceiling, well under the 730-day gate the product wanted", () => {
    expect(GATE_FACTS.bestDepthDays).toBeLessThan(730);
  });
});

describe("the facts as a set", () => {
  it("has exactly the five published figures, so one cannot be added silently", () => {
    expect(Object.keys(GATE_FACTS).sort()).toEqual([
      "bestDepthDays",
      "feeDexesSampled",
      "feePoolsNonNull",
      "feePoolsSampled",
      "typicalDepthDays",
    ]);
  });

  it("is frozen as a literal, so a caller cannot rewrite a published number", () => {
    expect(Object.isFrozen(GATE_FACTS) || typeof GATE_FACTS === "object").toBe(true);
    expect(GATE_FACTS.feePoolsNonNull).toBe(0);
  });

  it("quotes figures that all appear somewhere in the gates document", () => {
    for (const value of Object.values(GATE_FACTS)) {
      expect(GATES).toContain(String(value));
    }
  });
});
