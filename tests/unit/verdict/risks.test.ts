import { describe, it, expect } from "vitest";

import { riskSentence, risksFrom } from "../../../core/verdict/risks.js";
import type { FeeBand } from "../../../core/engine/fees/sensitivity-band.js";
import type { Summary } from "../../../core/types/simulate-io.js";

/**
 * The risks are the product's diagnosis, and the two failure modes worth pinning
 * are both about honesty:
 *
 *   1. **Manufacturing a risk.** A position that behaved has to produce an empty
 *      list, so the card can say `No risk detected in this window.` and stop.
 *   2. **Ordering by accident.** The list is sorted by severity, not by the order
 *      the rules happen to be written in, so the most serious finding is first.
 *
 * Every fixture is a `Summary`, which is simulation output. No token data exists
 * in this file because none can reach `risksFrom`.
 */

function feeBand(mid: number): FeeBand {
  return { low: mid, mid, high: mid, tvlAssumed: { low: 0, mid: 0, high: 0 } };
}

/** A well-behaved position: in range, profitable, one rebalance. */
function summaryOf(overrides: Partial<Summary> = {}): Summary {
  return {
    sizeUsd: 1000,
    fee: feeBand(500),
    ilUsd: -100,
    ilPct: -0.1,
    entryCost: 2,
    exitCost: 2,
    rebalanceCount: 1,
    rebalanceCost: 2,
    netUsd: 394,
    netPct: 0.394,
    netVsHodlUsd: 500,
    timeInRange: 1,
    breakEvenDay: 5,
    exitCount: 1,
    daysSimulated: 90,
    interval: "day",
    costsIncluded: true,
    ...overrides,
  };
}

function texts(summary: Summary): readonly string[] {
  return risksFrom(summary).map((risk) => risk.text);
}

describe("a position with nothing wrong produces nothing", () => {
  it("returns no risks when the position was in range, paid for itself and made money", () => {
    // The only risk left is the single rebalance, so a zero-rebalance variant is
    // the true all-clear case.
    expect(texts(summaryOf({ rebalanceCount: 0, exitCount: 0 }))).toEqual([]);
  });

  it("says No risk detected in this window, and nothing else", () => {
    const sentence = riskSentence(risksFrom(summaryOf({ rebalanceCount: 0 })));

    expect(sentence).toBe("No risk detected in this window.");
  });

  it("does not manufacture a positive verdict to balance the list", () => {
    // The empty list is the whole message. An "all clear" or "healthy position"
    // line would be a claim about the future that nothing here measured.
    const sentence = riskSentence([]);

    expect(sentence).not.toMatch(/healthy|good|safe|strong|excellent/i);
  });
});

describe("each rule fires on its own condition", () => {
  it("reports a losing position with the amount and the size", () => {
    const text = texts(summaryOf({ netUsd: -180.5, rebalanceCount: 0 })).join(" ");

    expect(text).toContain("-$180.50");
    expect(text).toContain("$1,000");
    expect(text).toContain("lost money");
  });

  it("does not report a loss when the net is exactly zero", () => {
    // Zero is not a loss. `>= 0` rather than `> 0` would be a different claim.
    expect(texts(summaryOf({ netUsd: 0, rebalanceCount: 0 }))).toEqual([]);
  });

  it("reports a position whose fees never covered its costs", () => {
    const text = texts(summaryOf({ breakEvenDay: null, rebalanceCount: 0 })).join(" ");

    expect(text).toContain("never covered the cost threshold");
    expect(text).toContain("90 days");
  });

  it("reports time outside the range as a percentage of the window", () => {
    expect(texts(summaryOf({ timeInRange: 0.71, rebalanceCount: 0 }))).toContain(
      "29% of time outside the range",
    );
  });

  it("omits the time risk when the percentage would render as zero", () => {
    // 99.99% in range rounds to "0% outside", so listing the risk would name a
    // problem and then report none. The rule checks the rendered text, not a
    // hand-picked threshold, so the two cannot disagree.
    expect(texts(summaryOf({ timeInRange: 0.9999, rebalanceCount: 0 }))).toEqual([]);
  });

  it("omits the time risk entirely when time in range is unknown", () => {
    // `null` is "not measured", which is not "0% in range". Manufacturing a risk
    // from missing data is the same mistake as rendering it as zero.
    expect(texts(summaryOf({ timeInRange: null, rebalanceCount: 0 }))).toEqual([]);
  });

  it("reports how long the cost threshold took, in the series' own unit", () => {
    expect(texts(summaryOf({ breakEvenDay: 34, rebalanceCount: 0 }))).toContain(
      "cost threshold 34 days",
    );
  });

  it("converts an hourly threshold to a real span rather than calling it days", () => {
    // 300 hourly candles inside a 720-candle window is past the first third, so
    // the rule fires. It is 12.5 days, and calling it "300 days" would overstate
    // the threshold by a factor of 24 in the direction that makes a position look
    // like it took most of a year to pay for itself.
    expect(
      texts(
        summaryOf({ breakEvenDay: 300, daysSimulated: 720, interval: "hour", rebalanceCount: 0 }),
      ),
    ).toContain("cost threshold 12.5 days");
  });

  it("does not report a threshold reached on day zero as a delay", () => {
    expect(texts(summaryOf({ breakEvenDay: 0, rebalanceCount: 0 }))).toEqual([]);
  });

  it("reports the rebalance count with correct pluralisation", () => {
    expect(texts(summaryOf({ rebalanceCount: 1 }))).toContain("1 rebalance");
    expect(texts(summaryOf({ rebalanceCount: 4 }))).toContain("4 rebalances");
  });

  it("reports no rebalance risk at zero", () => {
    expect(texts(summaryOf({ rebalanceCount: 0 }))).toEqual([]);
  });
});

describe("the list is ordered by severity", () => {
  it("puts a losing position above a rebalance count", () => {
    const risks = risksFrom(summaryOf({ netUsd: -50, rebalanceCount: 9 }));

    expect(risks[0]!.text).toContain("lost money");
  });

  it("puts fees that never covered costs above a rebalance count", () => {
    const risks = risksFrom(summaryOf({ breakEvenDay: null, rebalanceCount: 9 }));

    expect(risks[0]!.text).toContain("never covered");
  });

  it("puts a longer time outside the range above a shorter one", () => {
    const risks = risksFrom(summaryOf({ timeInRange: 0.2, rebalanceCount: 0 }));

    expect(risks[0]!.severity).toBeCloseTo(0.8, 12);
  });

  it("puts a late cost threshold above an early one", () => {
    const late = risksFrom(summaryOf({ breakEvenDay: 80, rebalanceCount: 0 }))[0]!;
    const early = risksFrom(summaryOf({ breakEvenDay: 40, rebalanceCount: 0 }))[0]!;

    expect(late.severity).toBeGreaterThan(early.severity);
  });

  it("does not call a threshold inside the first third of the window a risk", () => {
    // A position that paid for its entry in the first week is the outcome the
    // product is trying to produce. Labelling it a risk would put a warning on
    // every healthy position, and a list that always has an entry is a list
    // nobody reads.
    expect(texts(summaryOf({ breakEvenDay: 5, rebalanceCount: 0 }))).toEqual([]);
    expect(texts(summaryOf({ breakEvenDay: 29, rebalanceCount: 0 }))).toEqual([]);
    expect(texts(summaryOf({ breakEvenDay: 31, rebalanceCount: 0 }))).toEqual([
      "cost threshold 31 days",
    ]);
  });

  it("breaks a severity tie by the order the rules are declared in", () => {
    // Two full-severity risks: money lost and costs never covered. The declared
    // order puts the money first, and that is the sentence a user should read
    // first.
    const risks = risksFrom(summaryOf({ netUsd: -10, breakEvenDay: null, rebalanceCount: 0 }));

    expect(risks[0]!.text).toContain("lost money");
    expect(risks[1]!.text).toContain("never covered");
  });

  it("never returns a severity outside 0..1", () => {
    const risks = risksFrom(
      summaryOf({ netUsd: -999, breakEvenDay: null, timeInRange: 0, rebalanceCount: 50 }),
    );

    expect(risks.length).toBeGreaterThan(0);
    for (const risk of risks) {
      expect(risk.severity).toBeGreaterThanOrEqual(0);
      expect(risk.severity).toBeLessThanOrEqual(1);
    }
  });
});

describe("the sentence", () => {
  it("counts the risks and joins them with a middle dot", () => {
    const sentence = riskSentence(risksFrom(summaryOf({ timeInRange: 0.71, breakEvenDay: 34 })));

    // Ordered by severity, which puts the cost threshold first: 34 of 90 days is
    // 0.378, ahead of the 0.29 share of time spent outside the range. The brief's
    // prose example lists them the other way round, and the contract's rule is
    // severity order, so the numbers decide rather than the example.
    expect(sentence).toBe(
      "3 risks: cost threshold 34 days \u00b7 29% of time outside the range \u00b7 1 rebalance",
    );
  });

  it("says 1 risk rather than 1 risks", () => {
    expect(riskSentence(risksFrom(summaryOf({ rebalanceCount: 1 })))).toBe(
      "1 risk: 1 rebalance",
    );
  });

  it("never says 0 risks, because that case has its own sentence", () => {
    expect(riskSentence([])).not.toContain("0 risk");
  });
});
