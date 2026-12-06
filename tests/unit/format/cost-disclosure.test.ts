import { describe, it, expect } from "vitest";

import {
  conversionDisclosure,
  entryExitDisclosure,
  rebalanceDisclosure,
  selfRebateDisclosure,
} from "../../../core/format/cost-disclosure.js";
import type { CostDisclosure } from "../../../core/format/cost-disclosure.js";

/**
 * The four disclosures, checked as claims.
 *
 * Each of these sentences exists because a reader would otherwise infer something
 * false from a number that looks measured. So the tests assert the *inference
 * they prevent*, not just that a string is non-empty:
 *
 *   - entry/exit are one expression, not two measurements;
 *   - a rebalance is an assumption about conversion, not a calibrated count;
 *   - self-rebate is excluded, and the exclusion is conditional;
 *   - the conversion cost is an assumed conversion, not a deposit or withdrawal fee.
 *
 * The forbidden-framing checks are the load-bearing ones. The owner's
 * authorization names the exact phrases that must never appear, and a phrase is
 * the kind of thing that gets typed back in during a later edit.
 */

const FORBIDDEN_FRAMINGS: readonly { readonly pattern: RegExp; readonly why: string }[] = [
  { pattern: /deposit fee/i, why: "a deposit is not a swap on three of four venues" },
  { pattern: /withdrawal fee/i, why: "withdrawing liquidity is not a swap either" },
  { pattern: /actual swap execution cost/i, why: "nothing here is measured execution" },
  { pattern: /measured pool fee/i, why: "the rate is configured, not measured" },
];

/** Every disclosure the module can produce, so the checks cannot miss one. */
function allDisclosures(): readonly CostDisclosure[] {
  return [
    entryExitDisclosure(0.5, 1.3595010389298052),
    rebalanceDisclosure(3, 0.5),
    selfRebateDisclosure(),
    conversionDisclosure(),
  ];
}

function allTexts(): readonly string[] {
  return allDisclosures().map((item) => item.text);
}

/**
 * A sentence with its **required negations** removed.
 *
 * "not two independently measured execution costs" contains "execution cost", and
 * "not a measured network cost" contains "measured network cost". Both are the
 * honest wording, so a plain substring ban would forbid the very sentences the
 * owner asked for. Stripping the negated clause first means the ban applies only
 * to an *affirmative* use of the prohibited framing.
 */
function withoutNegations(text: string): string {
  return text
    .replace(/not two independently measured execution costs/gi, "")
    .replace(/not a measured network cost/gi, "")
    .replace(/not a quote/gi, "")
    .replace(/not the pool's own rate/gi, "");
}

describe("entry and exit are disclosed as one expression, not two measurements", () => {
  const disclosure = entryExitDisclosure(0.5, 1.3595010389298052);

  it("says the two legs share an expression and a fraction", () => {
    expect(disclosure.text).toContain("same expression");
    expect(disclosure.text).toContain("50.00%");
  });

  it("denies that they are independently measured execution costs", () => {
    expect(disclosure.text).toContain("not two independently measured execution costs");
  });

  it("states the amount once, because the card prints one combined figure", () => {
    expect(disclosure.text).toContain("$1.36");
    expect(disclosure.text).toContain("each");
  });
});

describe("the rebalance disclosure explains the transition count and the assumption", () => {
  const disclosure = rebalanceDisclosure(3, 0.5);

  it("says the count is range-exit transitions, not days outside", () => {
    expect(disclosure.text).toContain("3 range-exit transitions");
    expect(disclosure.text).toContain("not days outside the range");
  });

  it("says each transition assumes two conversion legs", () => {
    expect(disclosure.text).toContain("two conversion legs");
  });

  it("says the fraction is an assumption, and names what the real one depends on", () => {
    expect(disclosure.text).toContain("assumed 50.00% fraction");
    expect(disclosure.text).toContain("token composition");
    expect(disclosure.text).toContain("re-enters");
  });

  it("does not claim the estimate is calibrated or universally accurate", () => {
    expect(disclosure.text).toContain("neither calibrated nor universally accurate");
  });

  it("pluralizes a single transition correctly", () => {
    expect(rebalanceDisclosure(1, 0.5).text).toContain("1 range-exit transition,");
  });

  it("never presents the rebalance estimate as a measurement", () => {
    expect(disclosure.text).not.toMatch(/measured/i);
  });
});

describe("the self-rebate disclosure states an exclusion and its condition", () => {
  const disclosure = selfRebateDisclosure();

  it("says the rebate is excluded", () => {
    expect(disclosure.text).toContain("excluded");
  });

  it("says it depends on the route executing through the pool", () => {
    expect(disclosure.text).toContain("routes through that pool");
    expect(disclosure.text).toMatch(/only if/i);
  });

  it("does not promise the total is understated or overstated", () => {
    expect(disclosure.text).not.toMatch(/understated|overstated|too low|too high/i);
  });
});

describe("the conversion disclosure names the venues and the exception", () => {
  const disclosure = conversionDisclosure();

  it("says adding or removing liquidity pays no pool trading fee on three venues", () => {
    expect(disclosure.text).toContain("Orca");
    expect(disclosure.text).toContain("Raydium CLMM");
    expect(disclosure.text).toContain("PancakeSwap");
    expect(disclosure.text).toMatch(/no pool trading fee/i);
  });

  it("says the fee is charged in the swap instruction", () => {
    expect(disclosure.text).toContain("swap instruction");
  });

  it("names Meteora as the exception rather than claiming deposits are always free", () => {
    expect(disclosure.text).toContain("Meteora");
    expect(disclosure.text).toContain("exception");
    expect(disclosure.text).toContain("composition fee");
    expect(disclosure.text).toContain("does not represent");
  });
});

describe("no disclosure uses a framing the owner prohibited", () => {
  for (const { pattern, why } of FORBIDDEN_FRAMINGS) {
    it(`does not say ${String(pattern)} (${why})`, () => {
      for (const text of allTexts()) {
        expect(withoutNegations(text)).not.toMatch(pattern);
      }
    });
  }

  it("never affirms that a figure is a measured execution cost", () => {
    for (const text of allTexts()) {
      expect(withoutNegations(text)).not.toMatch(/execution cost/i);
    }
  });
});

describe("every disclosure carries a label and a non-empty claim", () => {
  it("has a short label that fits beside a value", () => {
    for (const disclosure of allDisclosures()) {
      expect(disclosure.label.trim().length).toBeGreaterThan(0);
      expect(disclosure.label.length).toBeLessThanOrEqual(20);
    }
  });

  it("has a claim long enough to be a claim, not a label repeated", () => {
    for (const disclosure of allDisclosures()) {
      expect(disclosure.text.trim().length).toBeGreaterThan(40);
      expect(disclosure.text.toLowerCase()).not.toBe(disclosure.label.toLowerCase());
    }
  });

  it("has a unique id, so the view can key the list", () => {
    const ids = allDisclosures().map((disclosure) => disclosure.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
