import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RunButton } from "../../../../app/src/pages/configurator/RunButton.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The primary action is the handoff to the result page, and the handoff is a URL.
 *
 * That makes the query string a contract: the result page reads these exact keys,
 * and a renamed one would produce a result screen that silently used defaults
 * instead of the user's choices. These tests pin the keys and the units.
 *
 * ## What the withheld case adds
 *
 * The button has three states now, not two. An unfinished form is a "not yet" and keeps
 * a disabled control with the field's message. A refused pool is not: no keystroke
 * changes a decision that rests on committed evidence, so the control is replaced by the
 * sentence. Those are different renders, so they are different assertions — a disabled
 * button in the refused state would be the bug this file exists to catch.
 */

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.003,
};

const REFUSAL =
  "This pool is not authorized to be simulated: registry-malformed:absent (rule R01).";

function hrefOf(params: SimParams | null, blocker: string | null = null): string {
  const html = renderToStaticMarkup(
    <RunButton params={params} blocker={blocker} refusal={null} pool="POOL1" date="2026-12-02" />,
  );
  const match = /href="([^"]+)"/.exec(html);
  // React escapes `&` as `&amp;` inside an attribute. That is correct HTML, and
  // the browser un-escapes it before navigation, so the test does the same thing
  // the browser does rather than asserting on the escaped form.
  return (match?.[1] ?? "").replaceAll("&amp;", "&");
}

function query(href: string): URLSearchParams {
  return new URLSearchParams(href.slice(href.indexOf("?") + 1));
}

describe("RunButton carries every parameter in the URL", () => {
  it("links to the result route", () => {
    expect(hrefOf(PARAMS).startsWith("#/result?")).toBe(true);
  });

  it("sends the pool and the snapshot date the result must be recomputed from", () => {
    const params = query(hrefOf(PARAMS));

    expect(params.get("pool")).toBe("POOL1");
    expect(params.get("date")).toBe("2026-12-02");
  });

  it("sends size, width and lookback as numbers", () => {
    const params = query(hrefOf(PARAMS));

    expect(params.get("size")).toBe("1000");
    expect(params.get("width")).toBe("10");
    expect(params.get("lookback")).toBe("90");
  });

  it("sends the fee as a fraction, the unit SimParams holds", () => {
    // A `0.3` here would be ambiguous: 0.3% or 30%? The URL carries the engine's
    // own unit so the result page never has to guess.
    expect(query(hrefOf(PARAMS)).get("fee")).toBe("0.003");
  });

  it("encodes the cost toggle so the result page knows which net it is showing", () => {
    expect(query(hrefOf({ ...PARAMS, includeCosts: true })).get("costs")).toBe("1");
    expect(query(hrefOf({ ...PARAMS, includeCosts: false })).get("costs")).toBe("0");
  });

  it("encodes a pool address that needs escaping", () => {
    const html = renderToStaticMarkup(
      <RunButton params={PARAMS} blocker={null} refusal={null} pool="a/b c" date="2026-12-02" />,
    );

    // The browser reads `pool=a%2Fb+c` back as `a/b c`; the escaping is what the
    // assertion is about, not the separator React chose for the query.
    expect(html).toContain("pool=a%2Fb");
  });
});

describe("RunButton is disabled with a stated reason", () => {
  const BLOCKER = "Width must be between 1% and 100%.";

  it("disables the action while the form is invalid", () => {
    const html = renderToStaticMarkup(
      <RunButton params={null} blocker={BLOCKER} refusal={null} pool="P" date="D" />,
    );

    expect(html).toContain("disabled");
    expect(html).not.toContain("href=");
  });

  it("shows the validation message rather than a generic refusal", () => {
    const html = renderToStaticMarkup(
      <RunButton params={null} blocker={BLOCKER} refusal={null} pool="P" date="D" />,
    );

    expect(html).toContain(BLOCKER);
  });

  it("falls back to a sentence when no reason was supplied", () => {
    const html = renderToStaticMarkup(
      <RunButton params={null} blocker={null} refusal={null} pool="P" date="D" />,
    );

    expect(html).toContain("Fill in every field first.");
  });
});

describe("RunButton is withheld when the pool may not be simulated", () => {
  const html = renderToStaticMarkup(
    <RunButton params={PARAMS} blocker={null} refusal={REFUSAL} pool="P" date="D" />,
  );

  it("offers no control at all, not a disabled one", () => {
    // A greyed button promises that a keystroke would enable it. Nothing the reader
    // types changes the classifier's answer, so there must be no button and no link.
    expect(html).not.toContain("href=");
    expect(html).not.toContain("<button");
    expect(html).toContain("Run withheld");
  });

  it("states the same sentence the result screen would print", () => {
    expect(html).toContain(REFUSAL);
  });

  it("announces the refusal rather than leaving it to be noticed", () => {
    expect(html).toContain('role="alert"');
  });

  it("says what is still true of the form, so the screen is not a dead end", () => {
    expect(html).toContain("Nothing is simulated");
    expect(html).toContain("no receipt is issued");
  });

  it("wins over an unfinished form, because the refusal is the larger fact", () => {
    const both = renderToStaticMarkup(
      <RunButton params={null} blocker="Fill in the width." refusal={REFUSAL} pool="P" date="D" />,
    );

    expect(both).toContain("Run withheld");
    expect(both).not.toContain("Fill in the width.");
  });
});

describe("RunButton restates the configuration it will run", () => {
  it("names the size, the width and the window", () => {
    const html = renderToStaticMarkup(
      <RunButton params={PARAMS} blocker={null} refusal={null} pool="P" date="D" />,
    );

    expect(html).toContain("$1,000");
    expect(html).toContain("10.00%");
    expect(html).toContain("90 days");
  });

  it("says whether costs are included", () => {
    const withCosts = renderToStaticMarkup(
      <RunButton params={PARAMS} blocker={null} refusal={null} pool="P" date="D" />,
    );
    const withoutCosts = renderToStaticMarkup(
      <RunButton
        params={{ ...PARAMS, includeCosts: false }}
        blocker={null}
        refusal={null}
        pool="P"
        date="D"
      />,
    );

    expect(withCosts).toContain("costs included");
    expect(withoutCosts).toContain("costs excluded");
  });
});
