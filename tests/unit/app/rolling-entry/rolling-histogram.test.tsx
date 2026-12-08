import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RollingHistogram } from "../../../../app/src/pages/rolling-entry/RollingHistogram.js";
import { rollingRun } from "../../../../app/src/pages/rolling-entry/rolling-run.js";
import { parseConfig } from "../../../../config/parse-config.js";
import { authorizedGate } from "../../registry/gate.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { Distribution } from "../../../../core/engine/rolling/percentiles.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The histogram, rendered from the measured Raydium distribution.
 *
 * The bug this file exists to catch is a unit mismatch that no arithmetic test would
 * see: the bars are bins of `netPct` and the markers are the same distribution's
 * percentiles, so a marker has to be positioned at `value / size` — the same
 * division `assemble-summary.ts` used to derive `netPct`. Positioning the raw dollar
 * figure on the percent axis puts `-$83.30` at `-8,330%` and the marker lands outside
 * the viewBox with no error anywhere.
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

/** The measured run, or a hard failure: this fixture is not allowed to be unusable. */
function measured() {
  const run = rollingRun({
    pool: SNAPSHOT.pool,
    candles: SNAPSHOT.series.day,
    params: PARAMS,
    config: CONFIG,
    // Computed through the real `gateRun` over the synthetic registry in
    // `tests/unit/registry/fixture.ts`; see the note in `rolling-run.test.ts`. The
    // histogram itself has no gate — it draws a distribution that was already measured.
    gate: authorizedGate({ params: PARAMS }),
  });
  if (!run.ok) throw new Error(run.reason);

  return run;
}

const RUN = measured();

function render(distribution: Distribution = RUN.distribution, sizeUsd = 1000): string {
  return renderToStaticMarkup(
    <RollingHistogram
      outcomes={RUN.outcomes}
      distribution={distribution}
      sizeUsd={sizeUsd}
    />,
  );
}

describe("the histogram draws the measured distribution", () => {
  it("draws a bar for each bin the data produces", () => {
    // Eleven bins over the measured spread, which is what the committed snapshot
    // yields at twenty targets.
    expect(render().match(/class="chart__bar"/g)).toHaveLength(11);
  });

  it("marks p5, the median and p95, labelled in dollars", () => {
    const html = render();

    expect(html).toContain("p5 -$83.30");
    expect(html).toContain("median +$70.31");
    expect(html).toContain("p95 +$239.82");
  });

  it("places every marker inside the plot, which is the unit fix", () => {
    // A marker at -8,330% would be drawn far outside the viewBox and would simply
    // not appear — a silent failure that looks like "p5 was not marked".
    const xs = [...render().matchAll(/class="chart__stat-line" x1="(-?[\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );

    expect(xs).toHaveLength(3);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(72);
      expect(x).toBeLessThanOrEqual(736);
    }
  });

  it("orders the markers left to right as p5, median, p95", () => {
    // If the dollar figures were placed on the percent axis the ordering would be
    // arbitrary; if they were placed correctly it must follow the distribution.
    const xs = [...render().matchAll(/class="chart__stat-line" x1="(-?[\d.]+)"/g)].map((match) =>
      Number(match[1]),
    );

    expect(xs[0]).toBeLessThan(xs[1]!);
    expect(xs[1]).toBeLessThan(xs[2]!);
  });

  it("labels the value axis in percent, which is the unit the bars are in", () => {
    expect(render()).toContain("%");
  });

  it("names the sample count in the caption, so the shape cannot be over-read", () => {
    expect(render()).toContain("187 entry dates");
  });

  it("always draws the zero line, so the baseline is unambiguous", () => {
    expect(render()).toContain('class="chart__zero"');
  });

  it("labels both axes", () => {
    const html = render();

    expect(html).toContain("Net result per entry, as a share of the position");
    expect(html).toContain("Entry dates");
  });
});

describe("the histogram with an empty distribution", () => {
  const EMPTY: Distribution = {
    count: 0,
    failures: 0,
    winRate: null,
    median: null,
    p5: null,
    p95: null,
    worst: null,
    best: null,
  };

  it("draws no markers, because none were measured", () => {
    expect(render(EMPTY)).not.toContain('class="chart__stat"');
  });

  it("still renders the frame rather than a blank space", () => {
    expect(render(EMPTY)).toContain('class="chart__frame"');
  });

  it("says the count is zero instead of leaving the caption silent", () => {
    expect(render(EMPTY)).toContain("0 entry dates");
  });
});

describe("the histogram refuses an unusable size", () => {
  it("throws for a zero size, which would divide every marker by zero", () => {
    // A caller bug: the size came from the engine's own params. A silent `Infinity`
    // would draw the marker outside the viewBox where nobody would look for it.
    expect(() => render(RUN.distribution, 0)).toThrow(RangeError);
  });

  it("throws for a negative size", () => {
    expect(() => render(RUN.distribution, -1000)).toThrow(RangeError);
  });
});
