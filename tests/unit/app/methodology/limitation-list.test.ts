import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { limitations } from "../../../../app/src/pages/methodology/limitation-list.js";
import { GATE_FACTS } from "../../../../app/src/pages/methodology/gate-facts.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The limitations list.
 *
 * A limitations section is easy to write and easy to make useless: a list of gaps
 * with no consequence reads as boilerplate and gets skipped. So the assertions are
 * that every item names what it changes about the number on screen, and that the
 * figures quoted are the measured gate facts rather than a rounding of them.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const INPUT = {
  slippageCap: CONFIG.costs.slippageCap,
  maxLookbackDays: CONFIG.clamps.lookbackDays.max,
} as const;

const ITEMS = limitations(INPUT);

function item(id: string) {
  const found = ITEMS.find((candidate) => candidate.id === id);

  expect(found, `expected a limitation with id ${id}`).toBeDefined();
  return found!;
}

describe("the shape of the list", () => {
  it("publishes every item with a gap and a consequence", () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(6);

    for (const entry of ITEMS) {
      expect(entry.gap.length).toBeGreaterThan(0);
      expect(entry.consequence.length).toBeGreaterThan(0);
    }
  });

  it("uses unique ids", () => {
    const ids = ITEMS.map((entry) => entry.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every gap a consequence, which is the half a reader needs", () => {
    for (const entry of ITEMS) {
      expect(entry.consequence.length).toBeGreaterThan(entry.gap.length / 2);
    }
  });
});

describe("the fee-tier limit", () => {
  const fee = item("fee-tier");

  it("quotes the gate facts exactly: 0 of 12 across 7 DEXes", () => {
    expect(fee.gap).toContain(`${GATE_FACTS.feePoolsNonNull} of ${GATE_FACTS.feePoolsSampled}`);
    expect(fee.gap).toContain(`${GATE_FACTS.feeDexesSampled} DEXes`);
    expect(fee.gap).toContain("pool_fee_percentage");
  });

  it("says a few basis points move the whole result, which is why it is editable", () => {
    expect(fee.consequence).toContain("basis points");
  });
});

describe("the history-depth limit", () => {
  const depth = item("history-depth");

  it("quotes both measured depths", () => {
    expect(depth.gap).toContain(`${GATE_FACTS.bestDepthDays}`);
    expect(depth.gap).toContain(`${GATE_FACTS.typicalDepthDays}`);
  });

  it("refuses the multi-year claim", () => {
    expect(depth.consequence).toContain("multi-year");
  });
});

describe("the no-prediction limit", () => {
  const prediction = item("no-prediction");

  it("states the limit as a fact about the product, not as a disclaimer", () => {
    expect(prediction.gap).toContain("no price prediction");
  });

  it("says a surviving range is not a forecast, which is the honest reading", () => {
    expect(prediction.consequence).toContain("not a forecast");
  });
});

describe("the share limit", () => {
  const share = item("clmm-share");

  it("says the fee is understated rather than overstated", () => {
    expect(share.consequence).toContain("understated");
    expect(share.consequence).toContain("never overstated");
  });
});

describe("the slippage limit", () => {
  it("quotes the configured cap as a percentage", () => {
    expect(item("slippage-estimate").consequence).toContain("5%");
  });
});

describe("the wording", () => {
  it("is English throughout, with no Indonesian surface text", () => {
    const text = ITEMS.map((entry) => `${entry.gap} ${entry.consequence}`).join(" ");

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });

  it("does not promise anything the product cannot do", () => {
    for (const entry of ITEMS) {
      expect(entry.gap).not.toMatch(/\bwe guarantee\b/i);
    }
  });
});
