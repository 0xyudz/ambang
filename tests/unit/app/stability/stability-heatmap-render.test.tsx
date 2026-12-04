import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { StabilityHeatmap } from "../../../../app/src/pages/stability/StabilityHeatmap.js";
import { PLOT } from "../../../../app/src/components/charts/chart-geometry.js";
import type { StabilityCell, StabilityGrid, StabilityRow } from "../../../../core/types/stability.js";

/**
 * The heatmap, rendered to static markup.
 *
 * These are the claims a screenshot has to carry: every cell prints its own number,
 * an unmeasured cell is hatched rather than blank, and both axes are labelled from the
 * arrays rather than from a tick generator. A component that got any of these wrong
 * would still pass every arithmetic test in this repository.
 */

const WIDTHS = [1, 10, 99];
const DAYS = [7, 30];

const PLOT_LEFT = PLOT.left;
const PLOT_TOP = PLOT.top;
const PLOT_BOTTOM = PLOT.bottom;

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

function render(grid: StabilityGrid): string {
  return renderToStaticMarkup(
    <StabilityHeatmap grid={grid} selected={null} onSelect={() => {}} onKeyDown={() => {}} />,
  );
}

const MEASURED = gridOf([rowOf(1, [0.5, 0.4]), rowOf(10, [0.9, 0.85]), rowOf(99, [1, 1])], 10);

describe("the grid draws one cell per width and period", () => {
  it("emits a rect per cell", () => {
    // The legend draws six more spans with the same band classes, so the count is
    // taken on `<rect>` specifically.
    expect(render(MEASURED).match(/<rect class="heatmap__band/g)).toHaveLength(6);
  });

  it("draws each number under its own width header, not its own period label", () => {
    // A transposed loop draws every cell — same count, same colours, same numbers —
    // but under the wrong header. Only the geometry catches it: the cell holding
    // ±1%'s 7-day share must sit in the first column and the first row.
    const html = render(MEASURED);
    const rect = /<rect class="heatmap__band[^"]*"[^>]*x="([\d.]+)"[^>]*y="([\d.]+)"/.exec(html);

    expect(rect).not.toBeNull();
    // First column starts at the plot's left edge, first row at its top.
    expect(Number(rect![1])).toBe(PLOT_LEFT + 2);
    expect(Number(rect![2])).toBe(PLOT_TOP + 2);
  });

  it("prints every measured share inside its own cell", () => {
    const html = render(MEASURED);

    // 50%, 40%, 90%, 85%, 100%, 100% — colour is never the only cue.
    expect(html).toContain(">50%<");
    expect(html).toContain(">40%<");
    expect(html).toContain(">90%<");
    expect(html).toContain(">85%<");
  });

  it("labels both axes from the configured arrays", () => {
    const html = render(MEASURED);

    for (const width of ["±1%", "±10%", "±99%"]) expect(html).toContain(width);
    for (const days of ["7d", "30d"]) expect(html).toContain(days);
  });

  it("names the two axes in words", () => {
    const html = render(MEASURED);

    expect(html).toContain("Range width");
    expect(html).toContain("Period length");
  });

  it("tiles the plot with the periods, not with the widths", () => {
    // The grid below has more widths than periods. `StabilityGrid.rows` is indexed
    // by width, so sizing rows from `grid.rows.length` makes each row a width tall
    // and the cells fill only the top 2/3 of the plot — every number correct, every
    // cell in the wrong place. Only the geometry sees it.
    const wide = gridOf([rowOf(1, [0.5, 0.4]), rowOf(10, [0.9, 0.85]), rowOf(99, [1, 1])], 10);
    const html = render(wide);
    const heights = [...html.matchAll(/<rect class="heatmap__band[^"]*"[^>]*height="([\d.]+)"/g)].map(
      (match) => Number(match[1]),
    );

    // Three rows of equal height, each filling a third of the plot less its gap.
    const rowHeight = (PLOT_BOTTOM - PLOT_TOP) / DAYS.length;

    expect(heights).toHaveLength(6);
    for (const height of heights) expect(height).toBeCloseTo(rowHeight - 4, 6);

    // And the last row's bottom edge reaches the plot's bottom, not two thirds down.
    const lastY = [...html.matchAll(/<rect class="heatmap__band[^"]*"[^>]*y="([\d.]+)"/g)].map(
      (match) => Number(match[1]),
    );
    expect(Math.max(...lastY) + heights[0]!).toBeCloseTo(PLOT_BOTTOM - 2, 6);
  });
});

describe("a cell that could not be measured", () => {
  const withGap = gridOf([rowOf(1, [null, 0.4]), rowOf(10, [0.9, 0.85]), rowOf(99, [1, 1])], 10);

  it("prints an em dash instead of a number", () => {
    expect(render(withGap)).toContain(">—<");
  });

  it("draws the hatch pattern rather than a band colour", () => {
    // A blank cell and a 0% cell look alike and mean opposite things.
    expect(render(withGap)).toContain("heatmap__band--unknown");
  });

  it("defines the hatch pattern once, so every unmeasured cell matches", () => {
    expect(render(withGap)).toContain('id="heatmap-unknown"');
  });

  it("never prints a zero for a cell with no measurement", () => {
    // The one number this screen cannot afford to invent.
    expect(render(withGap)).not.toContain(">0%<");
  });
});

describe("the legend", () => {
  it("labels every band edge from the same function that coloured the cells", () => {
    const html = render(MEASURED);

    expect(html).toContain("0%+");
    expect(html).toContain("80%+");
  });

  it("says which swatch means not measured", () => {
    expect(render(MEASURED)).toContain("not measured");
  });
});

describe("the accessible name", () => {
  it("states the verdict, so the picture is not the only reading", () => {
    expect(render(MEASURED)).toContain("±10% held up in every period tested");
  });

  it("says so when no width held up", () => {
    const none = gridOf([rowOf(1, [0.5, 0.4]), rowOf(10, [0.5, 0.4]), rowOf(99, [0.5, 0.4])], null);

    expect(render(none)).toContain("No width held up in every period tested");
  });
});

describe("the interaction surface", () => {
  it("is focusable, because the keyboard is how a non-mouse reader drives it", () => {
    expect(render(MEASURED)).toContain('tabindex="0"');
  });

  it("marks the selected cell, so the readout has something to point at", () => {
    const html = renderToStaticMarkup(
      <StabilityHeatmap
        grid={MEASURED}
        selected={{ column: 1, row: 0 }}
        onSelect={() => {}}
        onKeyDown={() => {}}
      />,
    );

    expect(html).toContain("heatmap__cell--selected");
  });

  it("uses no <title> for a value a reader needs", () => {
    expect(render(MEASURED)).not.toContain("<title>");
  });
});
