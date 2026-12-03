import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { MethodologyPage } from "../../../../app/src/pages/methodology/MethodologyPage.js";
import { Formula } from "../../../../app/src/pages/methodology/Formula.js";
import { limitations } from "../../../../app/src/pages/methodology/limitation-list.js";
import { assumptions } from "../../../../app/src/pages/methodology/assumptions-table.js";
import { CASE_COUNT_NOTE, factRows } from "../../../../app/src/pages/methodology/fact-rows.js";
import { GATE_FACTS } from "../../../../app/src/pages/methodology/gate-facts.js";
import { BUILD_FACTS } from "../../../../app/src/state/build-facts.js";
import { parseConfig } from "../../../../config/parse-config.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The methodology page, rendered.
 *
 * This is the one page whose job is to be checkable, so the assertions are about the
 * claims being present and in order: the formulas, the assumption table, the
 * refusals, the counts with their check commands, the attribution and the limits. A
 * page that rendered beautifully and omitted the limitations would be the worst
 * possible outcome for this screen.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

/** Text content with the entities React emits turned back into characters. */
function text(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

const HTML = renderToStaticMarkup(<MethodologyPage />);
const PLAIN = text(HTML);

describe("the sections, in order", () => {
  it("opens with a heading and a lede", () => {
    expect(PLAIN).toContain("<h1>Methodology</h1>");
    expect(PLAIN).toContain("comes out of one pure function over a committed");
  });

  it("states what it computes, assumes, refuses, counts, and cannot do", () => {
    const headings = [
      "What Ambang computes",
      "What Ambang assumes",
      "What Ambang does not do",
      "How big it is",
      "Where the data comes from",
      "What Ambang cannot do",
    ];

    const positions = headings.map((heading) => PLAIN.indexOf(heading));

    for (const [index, position] of positions.entries()) {
      expect(position, `missing section: ${headings[index]}`).toBeGreaterThan(-1);
    }
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("gives every section an id, so it can be linked and labelled", () => {
    for (const id of [
      "computes-heading",
      "assumes-heading",
      "refuses-heading",
      "counts-heading",
      "attribution-heading",
      "limitations-heading",
    ]) {
      expect(HTML).toContain(`id="${id}"`);
    }
  });
});

describe("what the page says the engine does", () => {
  it("says the range is centred on the entry price, not on today's price", () => {
    expect(PLAIN).toContain("<strong>entry price</strong>");
    expect(PLAIN).toContain("not today's price");
  });

  it("publishes all six formulas as code", () => {
    for (const fragment of [
      "2·sqrt(k) / (1 + k) - 1",
      "IL = (x·p + y) / V_hold - 1",
      "fraction = overlap / (high - low)",
      "fee_t = volumeUsd_t · feeTier · share · fractionInRange_t",
      "rebalanceCost = swapCost · 2 · exits",
      `${CONFIG.score.weights.timeInRange}·timeInRange`,
    ]) {
      expect(PLAIN).toContain(fragment);
    }
  });
});

describe("the assumption table", () => {
  it("renders three columns with the header a reader needs", () => {
    expect(PLAIN).toContain("<th scope=\"col\">Assumption</th>");
    expect(PLAIN).toContain("<th scope=\"col\">Why it exists</th>");
    expect(PLAIN).toContain("<th scope=\"col\">If it is wrong</th>");
  });

  it("renders every row the module produced", () => {
    const rows = assumptions({
      tvlBand: CONFIG.tvlBand,
      slippageCap: CONFIG.costs.slippageCap,
    });

    for (const entry of rows) {
      expect(PLAIN).toContain(entry.assumption);
      expect(PLAIN).toContain(entry.consequence);
    }
  });
});

describe("the refusals", () => {
  it("states the one-question contract", () => {
    expect(PLAIN).toContain("It never scores a token.");
    expect(PLAIN).toContain("There is no token price, market cap or holder count");
  });

  it("states that no APR is aggregated, and says what replaces it", () => {
    expect(PLAIN).toContain("It does not aggregate an APR.");
    expect(PLAIN).toContain("spread of outcomes");
  });

  it("states that nothing is routed or signed", () => {
    expect(PLAIN).toContain("It does not route a trade");
    expect(PLAIN).toContain("It does not sign anything");
  });
});

describe("the published counts", () => {
  it("renders every row with its number and its check command", () => {
    for (const entry of factRows(BUILD_FACTS)) {
      expect(PLAIN).toContain(entry.label);
      expect(PLAIN).toContain(String(entry.value));
      expect(PLAIN).toContain(entry.check);
    }
  });

  it("says where the numbers came from", () => {
    expect(PLAIN).toContain("npm run facts");
    expect(PLAIN).toContain("not typed");
  });

  it("explains why test cases are not published", () => {
    expect(PLAIN).toContain(CASE_COUNT_NOTE);
  });
});

describe("the attribution", () => {
  it("links to Coingecko and names the committed directory", () => {
    expect(HTML).toContain('href="https://www.coingecko.com/en/api"');
    expect(PLAIN).toContain("Coingecko Onchain API");
    expect(PLAIN).toContain("data/snapshots/");
  });

  it("says every derived figure is Ambang's, not a Coingecko field", () => {
    expect(PLAIN).toContain("None of them is a Coingecko field.");
  });
});

describe("the limitations", () => {
  it("renders every item with its consequence", () => {
    const items = limitations({
      slippageCap: CONFIG.costs.slippageCap,
      maxLookbackDays: CONFIG.clamps.lookbackDays.max,
    });

    for (const entry of items) {
      expect(PLAIN).toContain(entry.gap);
      expect(PLAIN).toContain(entry.consequence);
    }
  });

  it("quotes the gate facts rather than rounding them", () => {
    expect(PLAIN).toContain(
      `${GATE_FACTS.feePoolsNonNull} of ${GATE_FACTS.feePoolsSampled} sampled pools`,
    );
    expect(PLAIN).toContain(`${GATE_FACTS.bestDepthDays}`);
    expect(PLAIN).toContain(`${GATE_FACTS.typicalDepthDays}`);
  });

  it("says the consequence is what changes about the numbers, not a disclaimer", () => {
    expect(PLAIN).toContain("not a disclaimer");
  });
});

describe("the figure", () => {
  const figure = renderToStaticMarkup(<Formula />);

  it("is an SVG with an accessible name", () => {
    expect(figure).toContain('role="img"');
    expect(figure).toContain("Concentrated position value and held value against price");
  });

  it("draws both curves as paths", () => {
    expect(figure).toContain("formula__curve--position");
    expect(figure).toContain("formula__curve--hold");
  });

  it("labels both range bounds and the entry in visible text", () => {
    // A bound behind a hover is a bound the reader comparing the flat region against
    // the axis cannot see. The labels carry cents because a price axis cannot round:
    // `$0.80` and `$1.25` would both print as `$1` at whole-dollar precision.
    expect(text(figure)).toContain("lower $0.80");
    expect(text(figure)).toContain("upper $1.25");
    expect(text(figure)).toContain("entry");
  });

  it("labels the price axis with distinct prices, never two ticks wearing one label", () => {
    const labels = [...figure.matchAll(/text-anchor="middle">([^<]+)</g)].map((match) => match[1]);

    expect(labels.length).toBeGreaterThan(1);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("$1.00");
  });

  it("names both axes", () => {
    expect(text(figure)).toContain("position value");
    expect(text(figure)).toContain("price");
  });

  it("carries a legend with text, so colour is never the only cue", () => {
    expect(text(figure)).toContain("position value");
    expect(text(figure)).toContain("held value");
  });

  it("says the gap is zero only at the entry price", () => {
    expect(text(figure)).toContain("zero only at the entry price");
  });

  it("carries no tooltip element, which would hide a number", () => {
    expect(figure).not.toContain("<title>");
  });
});

describe("the page is English", () => {
  it("carries no Indonesian wording anywhere on the surface", () => {
    const lower = PLAIN.toLowerCase();

    for (const word of [
      "dari",
      "atau",
      "tidak",
      "dengan",
      "adalah",
      "bukan",
      "jika",
      "kenapa",
      "asumsi",
      "dampak",
    ]) {
      expect(lower).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
  });
});
