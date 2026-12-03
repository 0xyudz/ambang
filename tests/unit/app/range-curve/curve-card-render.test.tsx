import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { CurveCard } from "../../../../app/src/pages/range-curve/CurveCard.js";
import { CURVE_DISCLOSURE } from "../../../../app/src/pages/range-curve/curve-disclosure.js";
import { sweepCurves } from "../../../../app/src/pages/range-curve/sweep-curves.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The whole curve page, rendered from the measured Raydium snapshot.
 *
 * This is where the product rule bites hardest: a rising curve looks like a
 * recommendation, and the sentence above it must say what the rise does and does not
 * mean. So the assertions are about the sentences being present and about the chart
 * carrying both optima — not about the markup looking tidy.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const SNAPSHOT = JSON.parse(
  readFileSync(
    "data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
    "utf8",
  ),
);

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: CONFIG.costs.gasUsd,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

function render(): string {
  return renderToStaticMarkup(
    <CurveCard
      pool={SNAPSHOT.pool}
      candles={SNAPSHOT.series.day}
      params={PARAMS}
      config={CONFIG}
    />,
  );
}

/** Text content with the entities React emits turned back into characters. */
function text(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

describe("the headline states what the sweep measured", () => {
  it("says the curve rises at every step, rather than naming a peak to recommend", () => {
    expect(text(render())).toContain("rises at every step");
  });

  it("says costs do not move the best width on this data", () => {
    // The brief expected a shift. On every committed snapshot there is none, and the
    // manufactured sentence must not appear.
    const html = text(render());

    expect(html).toContain("Costs do not move the best width on this data.");
    expect(html).not.toMatch(/move[sd]? the best width (outward|by \d)/i);
  });

  it("reports where the rise is 90% complete, so the flat part is visible", () => {
    expect(text(render())).toContain("90% of the rise");
    expect(text(render())).toContain("±34%");
  });

  it("states the plateau instead of pretending the peak is exact", () => {
    expect(text(render())).toContain("Every width from ±85% to ±99%");
  });
});

describe("the chart carries both curves and both optima", () => {
  it("draws both series with distinct dash patterns", () => {
    const html = render();

    expect(html).toContain('data-series="costs-off"');
    expect(html).toContain('data-series="costs-on"');
    expect(html).toContain('stroke-dasharray="7 4"');
  });

  it("marks both optima, in visible text, even though they coincide", () => {
    // Both curves peak at ±99%, so the dots land on the same pixel. The nested rings
    // and staggered labels are what keep the second one visible.
    const html = render();

    expect(html).toContain("best without costs");
    expect(html).toContain("best with costs");
  });

  it("starts the slider at the width the link named", () => {
    // The link carries the user's width, so the marker starts where their position
    // actually is rather than at the minimum.
    expect(render()).toContain('value="10"');
  });

  it("shows the readout for the slider's width", () => {
    expect(text(render())).toContain("net with costs excluded");
  });
});

describe("the footnotes keep the chart from being read as advice", () => {
  it("carries the model's own disclosure", () => {
    expect(text(render())).toContain(CURVE_DISCLOSURE);
  });

  it("names the skipped widths and why they are missing", () => {
    expect(text(render())).toContain("2 widths could not be simulated and are not drawn.");
    expect(text(render())).toContain("which is not a price");
  });

  it("tells the reader to read where the curve stops rising", () => {
    expect(text(render())).toContain("stops rising");
  });
});

describe("the sweep module agrees with what the card renders", () => {
  const sweeps = sweepCurves({
    pool: SNAPSHOT.pool,
    candles: SNAPSHOT.series.day,
    params: PARAMS,
    config: CONFIG,
  });

  it("produces 99 measured widths and one skip per curve", () => {
    expect(sweeps.withoutCosts.points).toHaveLength(99);
    expect(sweeps.withCosts.points).toHaveLength(99);
    expect(sweeps.withoutCosts.skipped).toBe(1);
    expect(sweeps.withCosts.skipped).toBe(1);
  });

  it("renders exactly the finding the module computed", () => {
    const html = text(render());

    expect(html).toContain(sweeps.finding.withoutCosts);
    expect(html).toContain(sweeps.finding.withCosts);
    expect(html).toContain(sweeps.finding.shift);
    expect(html).toContain(sweeps.finding.flatten);
  });

  it("has a monotone curve on this data, which is why the headline says so", () => {
    // If the sweep ever produced an interior peak, the headline would name it and
    // this test would fail — which is the correct outcome: the assertion is about
    // the sentence matching the shape.
    const nets = sweeps.withCosts.points.map((point) => point.netUsd);
    const monotone = nets.every((value, index) => index === 0 || value >= nets[index - 1]!);

    expect(monotone).toBe(true);
    expect(sweeps.finding.withCosts).toContain("rises at every step");
  });
});
