import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LineChart } from "../../../../app/src/components/charts/LineChart.js";
import { Histogram } from "../../../../app/src/components/charts/Histogram.js";
import { histogramBins } from "../../../../core/format/histogram-bins.js";
import type { ChartSeries } from "../../../../app/src/components/charts/chart-series.js";

/**
 * The drawing, rendered to static markup.
 *
 * These are the claims a screenshot has to carry: the two series are told apart by a
 * dash pattern as well as a colour, the optimum of each is labelled in visible text,
 * the readout is a paragraph rather than a `<title>`, and the histogram's markers
 * land inside the plot. A component that got any of these wrong would still pass
 * every arithmetic test in this repository.
 */

const SERIES: readonly ChartSeries[] = [
  {
    id: "costs-off",
    label: "Costs excluded",
    points: [
      { x: 1, y: -100 },
      { x: 50, y: 500 },
      { x: 99, y: 990 },
    ],
    colour: "var(--chart-series-1)",
    dash: "none",
  },
  {
    id: "costs-on",
    label: "Costs included",
    points: [
      { x: 1, y: -120 },
      { x: 50, y: 480 },
      { x: 99, y: 970 },
    ],
    colour: "var(--chart-series-2)",
    dash: "7 4",
  },
];

function render(overrides: Partial<Parameters<typeof LineChart>[0]> = {}): string {
  return renderToStaticMarkup(
    <LineChart
      series={SERIES}
      xDomain={{ min: 1, max: 99 }}
      yDomain={{ min: -120, max: 990 }}
      formatX={(value) => `±${String(Math.round(value))}%`}
      formatY={(value) => `$${String(Math.round(value))}`}
      xAxisLabel="Range width"
      yAxisLabel="Net result"
      guide={{ x: 50, label: "your width ±50%" }}
      markers={[
        { x: 99, seriesId: "costs-off", label: "best without costs", colour: "var(--chart-series-1)" },
        { x: 99, seriesId: "costs-on", label: "best with costs", colour: "var(--chart-series-2)" },
      ]}
      readout={(index) => `sample ${String(index)}`}
      summary="Net result against range width."
      {...overrides}
    />,
  );
}

describe("the line chart draws both series", () => {
  it("emits one path per series, keyed by series id", () => {
    const html = render();

    expect(html.match(/class="chart__line"/g)).toHaveLength(2);
    expect(html).toContain('data-series="costs-off"');
    expect(html).toContain('data-series="costs-on"');
  });

  it("gives each series a distinct dash pattern, so colour is not the only cue", () => {
    // The brief forbids telling the two curves apart by colour alone. A greyscale
    // print or a colour-blind reader must still be able to separate them.
    expect(htmlDashOf(render(), "costs-off")).not.toBe(htmlDashOf(render(), "costs-on"));
    expect(htmlDashOf(render(), "costs-on")).toBe("7 4");
  });

  it("builds the legend from the series rather than from a caption", () => {
    const html = render();

    expect(html).toContain("Costs excluded");
    expect(html).toContain("Costs included");
    expect(html.match(/class="chart__legend-item"/g)).toHaveLength(2);
  });

  it("draws a swatch with the series' own dash in the legend", () => {
    // A legend that drew every swatch solid would claim the two lines look alike.
    const legend = htmlOf(render(), /<ul class="chart__legend">[\s\S]*?<\/ul>/);

    expect(legend).toContain('stroke-dasharray="7 4"');
  });
});

describe("the optimum of each series is marked in visible text", () => {
  it("labels each marker with a <text> element, not a tooltip", () => {
    const html = render();

    expect(html).toContain("best without costs");
    expect(html).toContain("best with costs");
    expect(html).toContain('class="chart__marker-label"');
  });

  it("never uses a <title> for a value a reader needs", () => {
    // A `<title>` is invisible in a screenshot, invisible to a keyboard reader and
    // invisible to a screen reader that is not hovering.
    expect(render()).not.toContain("<title>");
  });

  it("draws coincident optima as nested rings, so both are visible", () => {
    // Both curves peak at ±99% on every committed snapshot. Two filled dots would
    // show as one and the reader would conclude the second optimum was not marked.
    const html = render();
    const radii = [...html.matchAll(/class="chart__marker"[^>]*r="([\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );

    expect(radii).toHaveLength(2);
    expect(new Set(radii).size).toBe(2);
  });

  it("staggers the two labels so they do not overlap", () => {
    const html = render();
    const ys = [...html.matchAll(/class="chart__marker-label"[^>]*y="([\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );

    expect(ys).toHaveLength(2);
    expect(ys[0]).not.toBe(ys[1]);
  });
});

describe("the readout is a paragraph", () => {
  it("starts idle, telling the reader the chart can be driven", () => {
    // Server rendering has no pointer, so the first paint is the idle state — which
    // is exactly what a reader arriving at the page sees.
    const html = render();

    expect(html).toContain('class="chart__readout chart__readout--idle"');
    expect(html).toContain("Use the arrow keys or hover the chart to read a value.");
  });

  it("is a <p>, so it is selectable and copyable", () => {
    expect(render()).toMatch(/<p class="chart__readout/);
  });

  it("is focusable, because the keyboard is how a non-mouse reader drives it", () => {
    expect(render()).toContain('tabindex="0"');
  });
});

describe("the chart states what it shows", () => {
  it("puts the summary in the caption and in the accessible name", () => {
    const html = render();

    expect(html).toContain('aria-label="Net result against range width."');
    expect(html).toContain("Net result against range width.");
  });

  it("draws the slider's guide as a labelled vertical line", () => {
    const html = render();

    expect(html).toContain("your width ±50%");
    expect(html).toContain('class="chart__guide-band"');
  });

  it("omits the guide when there is none, rather than drawing it at zero", () => {
    const html = render({ guide: null });

    expect(html).not.toContain("chart__guide-band");
  });

  it("labels both axes", () => {
    const html = render();

    expect(html).toContain("Range width");
    expect(html).toContain("Net result");
  });
});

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
});

const PLOT_LEFT = 72;
const PLOT_RIGHT = 736;

/** The `stroke-dasharray` on the path of one series. */
function htmlDashOf(html: string, seriesId: string): string {
  const path = htmlOf(html, new RegExp(`<path[^>]*data-series="${seriesId}"[^>]*>`));
  const dash = /stroke-dasharray="([^"]*)"/.exec(path);

  return dash?.[1] ?? "";
}

function htmlOf(html: string, pattern: RegExp): string {
  return pattern.exec(html)?.[0] ?? "";
}
