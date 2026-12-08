import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RollingCard } from "../../../../app/src/pages/rolling-entry/RollingCard.js";
import { ROLLING_DISCLAIMER, ROLLING_SCOPE } from "../../../../app/src/pages/rolling-entry/rolling-disclosure.js";
import { parseConfig } from "../../../../config/parse-config.js";
import { authorizedGate, refusedGate } from "../../registry/gate.js";
import type { AmbangConfig } from "../../../../core/types/config.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The whole rolling card, rendered from the measured Raydium snapshot.
 *
 * The screen's failure modes are all about over-reading: a distribution that looks
 * like a backtest, a win rate read as evidence a strategy works, and a `null` drawn
 * as a zero. So the assertions here are about the sentences around the numbers — the
 * disclaimer must be present, the tail must be named, and the refusal must be a
 * paragraph rather than a blank screen.
 *
 * ## Why the card takes a gate, and where the tests get one
 *
 * The card runs `rollingRun`, which reads the gate before the engine, so a card
 * rendered without one would be a distribution nobody authorised. The gate here is
 * `authorizedGate()`, computed through the real `gateRun` over the synthetic registry in
 * `tests/unit/registry/fixture.ts` — not a hand-written authorization, and not a claim
 * about the committed pool. `data/registry/` remains absent, every committed pool is
 * still `unresolved` in production, and nothing is written to `data/`. The refused path
 * has its own block at the end.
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

const GATE = authorizedGate({ params: PARAMS });

function render(candles = SNAPSHOT.series.day, gate: RunGate = GATE): string {
  return renderToStaticMarkup(
    <RollingCard
      pool={SNAPSHOT.pool}
      candles={candles}
      params={PARAMS}
      config={CONFIG}
      gate={gate}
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
    expect(html).toContain("#/discover");
  });

  it("still carries the disclaimer, because the screen is about this question either way", () => {
    expect(text(html)).toContain(ROLLING_DISCLAIMER);
  });

  it("renders no statistic at all, rather than a table of em dashes", () => {
    expect(html).not.toContain("rolling-stats");
  });
});

describe("a refused gate renders the refusal, not a distribution", () => {
  const html = render(SNAPSHOT.series.day, refusedGate());

  it("says the pool is not authorized, naming the rule", () => {
    // The card's own refusal. `rollingRun` returns `{ ok: false, reason }` and the card
    // prints it through the same `Unavailable` paragraph it uses for a short series.
    expect(text(html)).toContain("registry-malformed");
    expect(text(html)).toContain("R01");
  });

  it("draws no histogram and no statistics", () => {
    // The whole point: a refused gate must not leave a table of numbers on screen that
    // a reader could mistake for a measurement.
    expect(html).not.toContain("rolling-stats");
    expect(html).not.toContain('class="chart__bar"');
  });

  it("still carries the disclaimer, because the screen is about this question either way", () => {
    expect(text(html)).toContain(ROLLING_DISCLAIMER);
  });

  it("offers a way forward instead of stopping at the refusal", () => {
    expect(html).toContain("#/discover");
  });
});
