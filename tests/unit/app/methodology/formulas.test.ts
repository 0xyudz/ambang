import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { formulas, scoreExpression } from "../../../../app/src/pages/methodology/formulas.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The six published formulas.
 *
 * The one that must not be retyped is the score: its weights live in
 * `config/config.json`, and the page interpolates them. A test that only checked the
 * formula *exists* would pass on a page that had gone stale the moment a weight
 * moved, so the assertion here is that the published text contains the configured
 * numbers — and that changing the config changes the text.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const INPUT = {
  weights: CONFIG.score.weights,
  tvlBand: CONFIG.tvlBand,
} as const;

const FORMULAS = formulas(INPUT);

describe("the set of formulas", () => {
  it("publishes six, in the order of the computation", () => {
    expect(FORMULAS.map((formula) => formula.id)).toEqual([
      "constantProductIl",
      "concentratedIl",
      "fractionInRange",
      "feeRevenue",
      "costModel",
      "score",
    ]);
  });

  it("gives every formula a label, an expression and a note", () => {
    for (const formula of FORMULAS) {
      expect(formula.label.length).toBeGreaterThan(0);
      expect(formula.expression.length).toBeGreaterThan(0);
      expect(formula.note.length).toBeGreaterThan(0);
    }
  });

  it("states a formula in ASCII arithmetic, not typeset maths", () => {
    // The expressions are read in a mono font next to code and copied into a REPL.
    // A stacked fraction or a Unicode minus would not survive that.
    for (const formula of FORMULAS) {
      expect(formula.expression).not.toContain("−");
      expect(formula.expression).not.toContain("÷");
    }
  });
});

describe("the impermanent-loss formulas", () => {
  const cp = FORMULAS.find((formula) => formula.id === "constantProductIl")!;
  const clmm = FORMULAS.find((formula) => formula.id === "concentratedIl")!;

  it("states the constant-product closed form with its ratio defined", () => {
    expect(cp.expression).toContain("2·sqrt(k) / (1 + k) - 1");
    expect(cp.expression).toContain("k = priceNow / priceEntry");
  });

  it("says the loss is negative and never clamped, which is the common bug", () => {
    expect(cp.note).toContain("never clamped to zero");
  });

  it("states the three CLMM regions and the ratio it is measured against", () => {
    expect(clmm.expression).toContain("p < lower");
    expect(clmm.expression).toContain("p > upper");
    expect(clmm.expression).toContain("IL = (x·p + y) / V_hold - 1");
  });

  it("names the convergence, which is judge-lab check 2", () => {
    expect(clmm.note).toContain("converges to the constant-product formula");
    expect(clmm.note).toContain("judge lab");
  });
});

describe("the fee formula", () => {
  const fee = FORMULAS.find((formula) => formula.id === "feeRevenue")!;

  it("states the four factors and the share", () => {
    expect(fee.expression).toContain("fee_t = volumeUsd_t · feeTier · share · fractionInRange_t");
    expect(fee.expression).toContain("share = size / (tvl + size)");
  });

  it("carries the configured band factors, so the wording cannot drift from the maths", () => {
    expect(fee.note).toContain(`${CONFIG.tvlBand.lowFactor}×`);
    expect(fee.note).toContain(`${CONFIG.tvlBand.highFactor}×`);
  });

  it("says volume is not projected from width, which is the honest limit", () => {
    expect(fee.note).toContain("never projected from range");
  });
});

describe("the cost formula", () => {
  const cost = FORMULAS.find((formula) => formula.id === "costModel")!;

  it("charges two swap costs per rebalance, because a rebalance is an exit and an entry", () => {
    expect(cost.expression).toContain("rebalanceCost = swapCost · 2 · exits");
    expect(cost.note).toContain("exit followed by an entry");
  });

  it("says slippage is an estimate rather than a quote", () => {
    expect(cost.note).toContain("not a quote");
  });
});

describe("the fraction-in-range formula", () => {
  const fraction = FORMULAS.find((formula) => formula.id === "fractionInRange")!;

  it("states the overlap and the division by the day's span", () => {
    expect(fraction.expression).toContain("overlap = max(0, min(high, upper) - max(low, lower))");
    expect(fraction.expression).toContain("fraction = overlap / (high - low)");
  });

  it("calls itself the largest approximation in the product, which it is", () => {
    expect(fraction.note).toContain("largest approximation");
  });
});

describe("the score formula", () => {
  const score = FORMULAS.find((formula) => formula.id === "score")!;

  it("interpolates the configured weights rather than typing them", () => {
    const { weights } = CONFIG.score;

    expect(score.expression).toContain(`${weights.timeInRange}·timeInRange`);
    expect(score.expression).toContain(`${weights.feeCoversCost}·feeCoverage`);
    expect(score.expression).toContain(`${weights.drawdown}·drawdown`);
    expect(score.expression).toContain(`${weights.costRatio}·costRatio`);
  });

  it("states the maximum as the sum of the weights, not as a hardcoded 100", () => {
    const { weights } = CONFIG.score;
    const total = weights.timeInRange + weights.feeCoversCost + weights.drawdown + weights.costRatio;

    expect(score.expression).toContain(`(max ${total})`);
  });

  it("says a missing component makes the total incomplete rather than scoring zero", () => {
    expect(score.note).toContain("missing");
    expect(score.note).toContain("incomplete");
  });
});

describe("scoreExpression follows the config", () => {
  it("changes when a weight changes, which is the whole reason it is a function", () => {
    const reweighted = scoreExpression({
      timeInRange: 50,
      feeCoversCost: 20,
      drawdown: 20,
      costRatio: 10,
    });

    expect(reweighted).toContain("50·timeInRange");
    expect(reweighted).toContain("(max 100)");
    expect(reweighted).not.toEqual(scoreExpression(CONFIG.score.weights));
  });

  it("moves the published maximum when the weights no longer sum to 100", () => {
    const odd = scoreExpression({
      timeInRange: 30,
      feeCoversCost: 30,
      drawdown: 30,
      costRatio: 30,
    });

    expect(odd).toContain("(max 120)");
  });
});

describe("the formulas are English", () => {
  it("contains no Indonesian wording on the product surface", () => {
    const text = FORMULAS.map((formula) => `${formula.label} ${formula.note}`).join(" ");

    for (const word of ["dari", "atau", "tidak", "dengan", "adalah", "bukan", "jika"]) {
      expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
