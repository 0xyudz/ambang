import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RollingCard } from "../../../../app/src/pages/rolling-entry/RollingCard.js";
import { ROLLING_DISCLAIMER, ROLLING_SCOPE } from "../../../../app/src/pages/rolling-entry/rolling-disclosure.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The whole rolling card, rendered from the measured Raydium snapshot.
 *
 * The screen's failure modes are all about over-reading: a distribution that looks
 * like a backtest, a win rate read as evidence a strategy works, and a `null` drawn
 * as a zero. So the assertions here are about the sentences around the numbers — the
 * disclaimer must be present, the tail must be named, and the refusal must be a
 * paragraph rather than a blank screen.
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

function render(candles = SNAPSHOT.series.day): string {
  return renderToStaticMarkup(
    <RollingCard
      pool={SNAPSHOT.pool}
      candles={candles}
      params={PARAMS}
      config={CONFIG}
    />,
  );
}

function text(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

describe("the findings are counts of what was measured", () => {
  it("names the win count out of the dates that ran", () => {
    expect(text(render())).toContain("Entering on 124 of 187 dates produced a positive net.");
  });

  it("says every date could be simulated, rather than staying silent", () => {
    expect(text(render())).toContain("Every one of the 187 entry dates could be simulated.");
  });

  it("says nothing about a total loss, because the data contains wins", () => {
    expect(text(render())).not.toContain("lost money");
  });
});

describe("the five figures and their notes", () => {
  it("prints the measured statistics", () => {
    const html = text(render());

    expect(html).toContain("66.3%");
    expect(html).toContain("+$70.31");
    expect(html).toContain("-$83.30");
    expect(html).toContain("+$239.82");
    expect(html).toContain("-$146.39");
  });

  it("explains each figure in words, so the vocabulary is not a barrier", () => {
    const html = text(render());

    expect(html).toContain("the bad case: one entry in twenty did worse than this");
    expect(html).toContain("the middle outcome: half did better, half did worse");
  });

  it("names the sample count and the position size", () => {
    const html = text(render());

    expect(html).toContain("Computed over 187 entry dates.");
    expect(html).toContain("$1,000.00 position");
  });
});

describe("the disclosure is on the screen, not in a docs folder", () => {
  it("renders the disclaimer that says this is not a backtest", () => {
    expect(text(render())).toContain(ROLLING_DISCLAIMER);
  });

  it("renders the scope paragraph, which says nothing is rebalanced", () => {
    expect(text(render())).toContain(ROLLING_SCOPE);
  });

  it("points the reader at the tail rather than the average", () => {
    expect(text(render())).toContain("5th percentile");
  });
});

describe("the histogram is on the page", () => {
  it("draws bars and the three markers", () => {
    const html = render();

    expect(html).toContain('class="chart__bar"');
    expect(html).toContain('data-stat="p5"');
    expect(html).toContain('data-stat="median"');
    expect(html).toContain('data-stat="p95"');
  });
});

describe("a snapshot too short to answer renders a paragraph, not a blank page", () => {
  const html = render(SNAPSHOT.series.day.slice(0, 20));

  it("states the refusal with its four numbers", () => {
    expect(text(html)).toContain("20 days");
    expect(text(html)).toContain(`${CONFIG.rolling.horizonDays} days`);
  });

  it("offers a way forward instead of stopping at the refusal", () => {
    expect(html).toContain("#/pools");
  });

  it("still carries the disclaimer, because the screen is about this question either way", () => {
    expect(text(html)).toContain(ROLLING_DISCLAIMER);
  });

  it("renders no statistic at all, rather than a table of em dashes", () => {
    expect(html).not.toContain("rolling-stats");
  });
});
