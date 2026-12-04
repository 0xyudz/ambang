import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { StabilityCard } from "../../../../app/src/pages/stability/StabilityCard.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../../core/types/stability.js";

/**
 * The card, rendered to static markup.
 *
 * The card is where the product's claim is made, so the assertions are about what it
 * is allowed to say: the verdict names the range rather than the token, the width the
 * reader arrived with gets its own sentence, and the disclosure that this is history
 * rather than a forecast is always present.
 *
 * The figures are the **real** Orca SOL/USDC ±15% profile — 94, 88, 83, 82, 96 — the
 * shape that forced the redesign: it dips at 60 days and recovers, which the old
 * width-monotone curve could not show at all.
 */

const WIDTHS = [1, 10, 99];
const DAYS = [7, 14, 30, 60, 120];

function cellOf(widthPct: number, windowDays: number, survival: number | null): StabilityCell {
  return { widthPct, windowDays, survival, windows: survival === null ? 0 : 100, failures: 0 };
}

function rowOf(widthPct: number, shares: readonly (number | null)[]): StabilityRow {
  const measurable = shares.filter((share): share is number => share !== null);

  return {
    widthPct,
    cells: shares.map((share, index) => cellOf(widthPct, DAYS[index]!, share)),
    worstSurvival: measurable.length === 0 ? null : Math.min(...measurable),
    bestSurvival: measurable.length === 0 ? null : Math.max(...measurable),
  };
}

function gridOf(rows: readonly StabilityRow[], robustWidthPct: number | null): StabilityGrid {
  return { widthsPct: WIDTHS, windowDays: DAYS, rows, robustWidthPct, survivalTarget: 0.8 };
}

function render(grid: StabilityGrid, widthPct: number): string {
  return renderToStaticMarkup(
    <StabilityCard grid={grid} widthPct={widthPct} minWindows={10} />,
  );
}

const ROBUST = gridOf(
  [
    rowOf(1, [0.1, 0.12, 0.15, 0.11, 0.2]),
    rowOf(10, [0.94, 0.88, 0.83, 0.82, 0.96]),
    rowOf(99, [1, 1, 1, 1, 1]),
  ],
  10,
);

const NOTHING_HELD = gridOf(
  [rowOf(1, [0.5, 0.4, 0.45, 0.42, 0.48]), rowOf(10, [0.6, 0.5, 0.55, 0.52, 0.58])],
  null,
);

describe("the claim above the chart", () => {
  it("asks about the period, which is the screen's question", () => {
    expect(render(ROBUST, 10)).toContain("period you picked");
  });

  it("says the horizontal axis is time held, not a date", () => {
    // A reader who thinks the x axis is a date reads the line as a price history.
    const html = render(ROBUST, 10);

    expect(html).toContain("entered on every day the snapshot allows");
    expect(html).toContain("Each point is one length");
  });

  it("states the verdict for a width that held up", () => {
    expect(render(ROBUST, 10)).toContain("±10% held up in every period tested");
  });

  it("states the finding when no width held up", () => {
    expect(render(NOTHING_HELD, 10)).toContain("No width here held up in every period tested");
  });

  it("prints the best figure the grid reached when nothing cleared the target", () => {
    // 50% is the highest `worstSurvival` across the two rows — row ±10% bottoms out at
    // 0.5 while row ±1% bottoms out at 0.4 — reached at ±10%. The assertion is on the
    // verdict element itself, not on the document: 58% appears in the reader's own
    // profile sentence, so a document-wide match would pass even with the verdict's
    // figure deleted.
    const html = render(NOTHING_HELD, 10);
    const verdict = /class="stability__verdict">([^<]+)</.exec(html)?.[1] ?? "";

    expect(verdict).toContain("50%");
    expect(verdict).toContain("±10%");
    // The row that bottoms out lower must not be the one named.
    expect(verdict).not.toContain("±1%");
  });
});

describe("the reader's own width", () => {
  it("is described by the reading under the chart, not repeated above it", () => {
    // The card opens on the reader's own width, so the profile reading already
    // describes it. Printing the same sentence in the headline as well would state
    // one measurement twice, which reads as two that happen to agree.
    const html = render(ROBUST, 10);
    const headline = /class="stability__headline">(.*?)<\/div>/s.exec(html)?.[1] ?? "";

    expect(headline).not.toContain("ranges from");
    expect(html).toContain("±10% ranges from");
  });

  it("says so when the reader's width is not one of the grid's widths", () => {
    expect(render(ROBUST, 42)).toContain("±42% is not one of the widths this grid measured");
  });

  it("reports a failing width as failing rather than hiding it", () => {
    // ±1% is the width drawn, so its reading is the one under the chart.
    const html = render(ROBUST, 1);

    expect(html).toContain("±1% ranges from");
    expect(html).toContain("10%");
  });
});

describe("what the card refuses to say", () => {
  it("never tells the reader which width to use", () => {
    expect(render(ROBUST, 10)).not.toMatch(/\buse ±|\byou should\b|\brecommend/i);
  });

  it("never tells the reader which period to pick", () => {
    expect(render(ROBUST, 10)).not.toMatch(/\bchoose\b|\bprefer\b|\bbest period is\b/i);
  });

  it("never names the token as good or bad", () => {
    // The one-question contract: verdicts are about the position, never the token.
    expect(render(ROBUST, 10)).not.toMatch(/good pool|bad pool|strong token/i);
  });

  it("always carries the history-not-forecast disclosure", () => {
    // Asserted on the clause without the apostrophe, which React renders as `&#x27;`.
    expect(render(ROBUST, 10)).toContain("past survival is not a forecast");
    expect(render(ROBUST, 10)).toContain('class="stability__disclosure"');
  });
});

describe("the width selector", () => {
  it("renders one option per configured width", () => {
    const html = render(ROBUST, 10);

    expect(html).toContain('class="profile__select"');
    expect(html.match(/<option /g)).toHaveLength(3);
  });

  it("marks the reader's own width in the option text", () => {
    // So a reader who has moved away to compare can always find their way back
    // without remembering the number.
    expect(render(ROBUST, 10)).toContain("±10% (your position)");
  });

  it("opens on the reader's own width when the grid holds it", () => {
    expect(render(ROBUST, 10)).toContain('<option value="10" selected');
  });

  it("falls back to the narrowest width when the reader's width is not in the grid", () => {
    // Narrowest rather than widest: a card that opened on ±99% would open on the
    // position least likely to be the reader's and most likely to look safe.
    const html = render(ROBUST, 42);

    expect(html).toContain('<option value="1" selected');
    expect(html).not.toContain("(your position)");
  });
});

describe("the chart and the readout", () => {
  it("draws the profile rather than the heatmap", () => {
    const html = render(ROBUST, 10);

    expect(html).toContain('class="chart__svg profile"');
    expect(html).not.toContain("heatmap");
  });

  it("starts idle, because server rendering has no pointer", () => {
    expect(render(ROBUST, 10)).toContain('class="chart__readout chart__readout--idle"');
  });

  it("prints the spread the profile shows", () => {
    // 96 − 82 = 14 points across the periods tested.
    expect(render(ROBUST, 10)).toContain("14 point spread");
  });

  it("names the weakest period and what the best one reached", () => {
    const html = render(ROBUST, 10);

    expect(html).toContain("The weakest period is 60 days");
    expect(html).toContain("96%");
  });

  it("says the direction did not change when the profile only rises", () => {
    const rising = gridOf([rowOf(10, [0.82, 0.87, 0.89, 0.89, 0.98])], 10);

    expect(render(rising, 10)).toContain("not its direction");
  });

  it("keeps the reading in its own block, under the readout", () => {
    const html = render(ROBUST, 10);

    expect(html).toContain('class="profile__reading"');
    expect(html).toContain('class="profile__summary"');
    expect(html).toContain('class="profile__shape"');
  });
});
