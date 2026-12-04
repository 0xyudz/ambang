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
 */

const WIDTHS = [1, 10, 99];
const DAYS = [7, 30];

function cellOf(widthPct: number, windowDays: number, survival: number | null): StabilityCell {
  return { widthPct, windowDays, survival, windows: survival === null ? 0 : 50, failures: 0 };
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
  [rowOf(1, [0.5, 0.4]), rowOf(10, [0.9, 0.85]), rowOf(99, [1, 1])],
  10,
);

const NOTHING_HELD = gridOf(
  [rowOf(1, [0.5, 0.4]), rowOf(10, [0.6, 0.5]), rowOf(99, [0.7, 0.6])],
  null,
);

describe("the claim above the chart", () => {
  it("asks about the period, which is the screen's question", () => {
    expect(render(ROBUST, 10)).toContain("period you picked");
  });

  it("says what the two axes are, so the grid is not read as returns", () => {
    const html = render(ROBUST, 10);

    expect(html).toContain("Each column is a range width");
    expect(html).toContain("Each row is a period length");
  });

  it("states the verdict for a width that held up", () => {
    expect(render(ROBUST, 10)).toContain("±10% held up in every period tested");
  });

  it("states the finding when no width held up", () => {
    expect(render(NOTHING_HELD, 10)).toContain("No width here held up in every period tested");
  });
});

describe("the reader's own width", () => {
  it("gets its own sentence, naming the period that was worst", () => {
    // A reader arriving from a result page has a specific width in mind, and the
    // grid's headline is about the grid.
    const html = render(ROBUST, 10);

    expect(html).toContain("its worst period was");
  });

  it("says so when the reader's width is not one of the columns", () => {
    expect(render(ROBUST, 42)).toContain("±42% could not be measured in any period");
  });

  it("reports a failing width as failing rather than hiding it", () => {
    expect(render(ROBUST, 1)).toContain("±1%");
    expect(render(ROBUST, 1)).toContain("40%");
  });
});

describe("what the card refuses to say", () => {
  it("never tells the reader which width to use", () => {
    const text = render(ROBUST, 10);

    expect(text).not.toMatch(/\buse ±|\byou should\b|\brecommend/i);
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

describe("the grid and the readout", () => {
  it("renders the heatmap", () => {
    expect(render(ROBUST, 10)).toContain('class="chart__svg heatmap"');
  });

  it("starts on the reader's own column, so the readout describes their position", () => {
    // A reader arriving from a result page has a width in mind. The selection starts
    // there rather than on the first cell, which nobody chose.
    const html = render(ROBUST, 10);

    expect(html).toContain("heatmap__cell--selected");
    expect(html).toContain("±10% over 7 days");
  });

  it("starts idle when the reader's width is not a column in the grid", () => {
    // Server rendering has no pointer, so an unselected grid shows the instruction.
    expect(render(ROBUST, 42)).toContain('class="chart__readout chart__readout--idle"');
  });
});
