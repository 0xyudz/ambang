import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { Histogram } from "../../../../app/src/components/charts/Histogram.js";
import { histogramBins } from "../../../../core/format/histogram-bins.js";

/**
 * The histogram, rendered to static markup.
 *
 * These are the claims a screenshot has to carry: every bin draws one bar, the three
 * percentile markers are labelled in visible text, and every marker lands inside the
 * plot. A component that got any of these wrong would still pass every arithmetic
 * test in this repository.
 *
 * The line chart that used to live here went with the curve screen it was built for.
 * The heatmap that replaced it is drawn from rectangles rather than paths, so its
 * geometry is tested in `heatmap-layout.test.ts` and its markup in
 * `stability-heatmap-render.test.tsx`.
 */

describe("the histogram", () => {
  const bins = histogramBins([-0.15, -0.05, 0.02, 0.1, 0.3], 5);

  function renderHistogram(): string {
    return renderToStaticMarkup(
      <Histogram
        bins={bins}
        countDomain={{ min: 0, max: 2 }}
        valueDomain={{ min: -0.2, max: 0.4 }}
        formatValue={(value) => `${String(Math.round(value * 100))}%`}
        markers={[
          { value: -0.0833, label: "p5", text: "p5 -$83.30" },
          { value: 0.0703, label: "median", text: "median +$70.31" },
          { value: 0.2398, label: "p95", text: "p95 +$239.82" },
        ]}
        xAxisLabel="Net result per entry"
        yAxisLabel="Entry dates"
        summary="Distribution across entry dates."
      />,
    );
  }

  it("draws one bar per bin", () => {
    expect(renderHistogram().match(/class="chart__bar"/g)).toHaveLength(bins.length);
  });

  it("draws the three markers as labelled rules", () => {
    const html = renderHistogram();

    expect(html.match(/class="chart__stat"/g)).toHaveLength(3);
    expect(html).toContain("p5 -$83.30");
    expect(html).toContain("median +$70.31");
    expect(html).toContain("p95 +$239.82");
  });

  it("places every marker inside the plot, which is the bug the unit fix prevents", () => {
    // Before the fix the markers were positioned with raw dollars on a percent axis,
    // so `-$83.30` landed at -8,330% and the marker was drawn outside the viewBox
    // with no error anywhere. Every marker x must be within the frame.
    const html = renderHistogram();
    const xs = [...html.matchAll(/class="chart__stat-line" x1="(-?[\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );

    expect(xs).toHaveLength(3);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(PLOT_LEFT);
      expect(x).toBeLessThanOrEqual(PLOT_RIGHT);
    }
  });

  it("always draws the zero line, so the baseline is unambiguous", () => {
    expect(renderHistogram()).toContain('class="chart__zero"');
  });

  it("states what it shows in the accessible name", () => {
    expect(renderHistogram()).toContain('aria-label="Distribution across entry dates."');
  });
});

const PLOT_LEFT = 72;
const PLOT_RIGHT = 736;
