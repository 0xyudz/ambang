import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ResolutionPanel } from "../../../../app/src/pages/result/ResolutionPanel.js";
import { resolutionPanel } from "../../../../app/src/pages/result/resolution-lines.js";
import type { ResolutionGapOutcome } from "../../../../application/compute-resolution-gap.js";
import type { ResolutionArm, ResolutionGap } from "../../../../core/types/resolution-gap.js";
import type { Summary } from "../../../../core/types/simulate-io.js";

/**
 * The panel as it actually renders.
 *
 * ## What only a render can catch
 *
 * `resolution-lines.test.ts` proves the sentences exist. This proves they reach
 * the page: not inside a `title`, not behind a toggle, and not under the class the
 * card's own figure lines use. That last one matters because
 * `result-card-render.test.tsx` counts `.assumption` paragraphs to prove seven
 * figures produce seven claims; panel lines under the same class would make the
 * count meaningless at exactly the moment it is most useful.
 *
 * ## The finding is asserted verbatim
 *
 * Measured on PancakeSwap USDT/USDC at ±1%: the daily series reports **+$16.00**
 * and the hourly series reports **-$7.11**. A card that rendered the two numbers
 * without the sentence would leave the reader to notice the sign flip themselves.
 */

function summaryOf(feeMid: number, rebalanceCost: number): Summary {
  return {
    sizeUsd: 1000,
    fee: { low: feeMid, mid: feeMid, high: feeMid, tvlAssumed: { low: 1, mid: 1, high: 1 } },
    ilUsd: -10,
    ilPct: -0.01,
    entryCost: 1,
    exitCost: 1,
    rebalanceCount: 1,
    rebalanceCost,
    netUsd: 0,
    netPct: 0,
    netVsHodlUsd: 0,
    timeInRange: 0.5,
    breakEvenDay: null,
    exitCount: 1,
    daysSimulated: 30,
    interval: "day",
    costsIncluded: true,
  };
}

function arm(overrides: Partial<ResolutionArm> = {}): ResolutionArm {
  return {
    candles: 30,
    timeInRange: 0.873,
    exitCount: 0,
    rebalanceCost: 0,
    feeMid: 19.74,
    netUsd: 16,
    ...overrides,
  };
}

const FLIP: ResolutionGap = {
  bounds: { lower: 0.98484, upper: 1.00484 },
  entryPrice: 0.9947957756293659,
  openedAt: 1_793_833_200,
  endsAt: 1_793_833_200 + 679 * 3_600,
  daily: arm(),
  hourly: arm({
    candles: 679,
    timeInRange: 0.986,
    exitCount: 9,
    rebalanceCost: 26.95,
    feeMid: 23.58,
    netUsd: -7.11,
  }),
  timeInRangeGapPp: 11.3,
  missedExits: 9,
  netSignFlip: true,
  costsIncluded: true,
};

function render(outcome: ResolutionGapOutcome): string {
  return renderToStaticMarkup(
    <ResolutionPanel panel={resolutionPanel(outcome, summaryOf(23.58, 26.95))} />,
  );
}

/** The measured PancakeSwap flip, unshortened: a 30-day window fits the ceiling. */
const FLIP_OUTCOME: ResolutionGapOutcome = { kind: "gap", gap: FLIP, shortened: false };

describe("the resolution panel renders", () => {
  it("shows both halves under their own headings", () => {
    const html = render(FLIP_OUTCOME);

    expect(html).toContain("Resolution gap");
    expect(html).toContain("Rebalance tax");
  });

  it("states the limitation above the lines, not below them", () => {
    // The hourly arm is itself a lower bound. A reader who met the finding without
    // that sentence would take the hourly number as the truth.
    const html = render(FLIP_OUTCOME);

    expect(html.indexOf("lower bound")).toBeLessThan(html.indexOf("went unseen"));
  });

  it("prints the sign flip and the sentence that names it", () => {
    const html = render(FLIP_OUTCOME);

    expect(html).toContain("+$16.00");
    expect(html).toContain("-$7.11");
    expect(html).toContain("turns a profit into a loss");
  });

  it("prints the exit counts with the qualifier", () => {
    const html = render(FLIP_OUTCOME);

    expect(html).toContain("at least 9 exits went unseen");
  });

  it("prints the tax ratio and its disclosure", () => {
    const html = render(FLIP_OUTCOME);

    expect(html).toContain("114%");
    expect(html).toContain("does not cover the cost of staying in range");
    expect(html).toContain("slippage from a config coefficient");
  });

  it("says why when there is no hourly series", () => {
    const html = render({ kind: "unavailable", reason: "no-hourly-series" });

    expect(html).toContain("no hourly series");
    expect(html).toContain("resolution__line--missing");
  });

  it("does not use the figure class, so the card's own line count stays meaningful", () => {
    // `result-card-render.test.tsx` counts `.assumption` paragraphs. If panel
    // lines carried that class the count would be eight or twelve instead of
    // seven, and the assertion would have to be loosened exactly when it matters.
    const html = render(FLIP_OUTCOME);

    expect(html).not.toContain('class="assumption"');
    expect(html).toContain("resolution__line");
  });

  it("labels both groups for a screen reader", () => {
    const html = render(FLIP_OUTCOME);

    expect(html).toContain('aria-label="Same position, two resolutions"');
    expect(html).toContain('aria-label="Fee against the cost of staying in range"');
  });

  it("tells the reader when the compared span is shorter than the card above", () => {
    // The default 90-day position lands here. The panel compares 31 days, and a
    // reader who was not told would assume it had checked the whole 90.
    const html = render({ kind: "gap", gap: FLIP, shortened: true });

    expect(html).toContain("shorter than the card above");
  });
});
