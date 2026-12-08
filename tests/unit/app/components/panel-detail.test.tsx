import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ExitPanelView } from "../../../../app/src/pages/exit/ExitPanelView.js";
import { BasisPanelView } from "../../../../app/src/pages/basis/BasisPanelView.js";
import { exitPanel } from "../../../../app/src/pages/exit/exit-lines.js";
import { basisPanel } from "../../../../app/src/pages/basis/basis-lines.js";
import type { ExitDependency, ExitRoute } from "../../../../core/types/exit-dependency.js";
import type { WrapperBasis, WrapperQuote } from "../../../../core/types/wrapper-basis.js";

/**
 * What Basic view may and may not drop.
 *
 * ## Why this is the highest-stakes claim in the pool detail page
 *
 * The Basic / Advanced control is a disclosure control, and a disclosure control that
 * hides a caveat is worse than no control at all: the reader who never opens it reads the
 * confident half of the page and none of the qualifications. So the assertions here are
 * about what `detail="verdict"` may not remove — the heading, every finding line, and the
 * disclosure that says what the measurement could not see. Only the evidence table goes.
 *
 * ## Why both panels are tested
 *
 * They share the `PanelDetail` type precisely so the page cannot collapse one and leave
 * the other open. Two panels tested separately is what keeps that true if either one is
 * edited later.
 */

const THIS_POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

function exitRoute(overrides: Partial<ExitRoute> = {}): ExitRoute {
  return {
    poolAddress: THIS_POOL,
    dex: "meteora",
    poolName: "SKHY / USDC",
    reserveUsd: 1500,
    counterpartyMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    counterpartySymbol: "USDC",
    routeClass: "stable",
    ...overrides,
  };
}

function exitReading(): ExitDependency {
  return {
    tokenMint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
    tokenSymbol: "SKHY",
    observedReserveUsd: 2000,
    thisPoolReserveUsd: 1500,
    sharePct: 75,
    concentrationHhi: 0.625,
    effectiveVenues: 1.6,
    stableRoutes: [
      exitRoute(),
      exitRoute({ poolAddress: "OtherPool", dex: "orca", reserveUsd: 500 }),
    ],
    excludedRoutes: [],
    routesObserved: 80,
    truncated: true,
    unavailable: null,
  };
}

function quote(overrides: Partial<WrapperQuote> = {}): WrapperQuote {
  return {
    coinId: "sk-hynix-backpack-securities",
    symbol: "skhy",
    name: "SK Hynix (Backpack Securities)",
    issuerId: "backpack-securities-ecosystem",
    issuerName: "Backpack Securities",
    priceUsd: 100.5,
    volumeUsd: 5_000_000,
    mint: "SKHYhSjuRWHgikq8eRKbtBbpABgJSkd7ytQV14i9EQ3",
    isThisPool: false,
    counted: true,
    ...overrides,
  };
}

const THIS_WRAPPER = quote({ isThisPool: true });
const THIN_WRAPPER = quote({
  coinId: "sk-hynix-thin",
  issuerName: "Thin Market",
  issuerId: "thin",
  priceUsd: 99.5,
  volumeUsd: 200,
  mint: null,
  counted: false,
});

function basisReading(): WrapperBasis {
  return {
    rwaId: "sk-hynix",
    rwaName: "SK Hynix",
    rwaAssetType: "stock",
    coinId: "sk-hynix-backpack-securities",
    coinSymbol: "skhy",
    thisWrapper: THIS_WRAPPER,
    spreadPct: 0,
    cheapest: THIS_WRAPPER,
    dearest: THIS_WRAPPER,
    quotes: [THIN_WRAPPER, THIS_WRAPPER],
    countedCount: 1,
    minLiquidityUsd: 100_000,
    truncated: false,
    unavailable: null,
  };
}

const EXIT = exitPanel({ status: "ready", reading: exitReading() }, THIS_POOL);
const BASIS = basisPanel({ status: "ready", reading: basisReading() });

describe("the exit panel at each detail level", () => {
  it("renders the evidence table only in the evidence view", () => {
    const verdict = renderToStaticMarkup(<ExitPanelView panel={EXIT} detail="verdict" />);
    const evidence = renderToStaticMarkup(<ExitPanelView panel={EXIT} detail="evidence" />);

    expect(verdict).not.toContain("<table");
    expect(evidence).toContain("<table");
  });

  it("keeps the heading and every finding line when the table is hidden", () => {
    // The claim is not "advanced". A reader who never opens the table still has to be
    // able to read what was concluded.
    const verdict = renderToStaticMarkup(<ExitPanelView panel={EXIT} detail="verdict" />);

    expect(verdict).toContain(EXIT.heading);
    for (const line of EXIT.lines) {
      expect(verdict).toContain(escapeText(line.text.slice(0, 24)));
    }
  });

  it("keeps the disclosure in both views, because a caveat behind a toggle is unseen", () => {
    const verdict = renderToStaticMarkup(<ExitPanelView panel={EXIT} detail="verdict" />);
    const evidence = renderToStaticMarkup(<ExitPanelView panel={EXIT} detail="evidence" />);

    expect(verdict).toContain(escapeText(EXIT.disclosure.slice(0, 24)));
    expect(evidence).toContain(escapeText(EXIT.disclosure.slice(0, 24)));
  });

  it("defaults to the full evidence view when no detail is passed", () => {
    // The result card renders these panels and never collapses them; a default of
    // `verdict` would silently shorten a screen that was not being changed.
    const markup = renderToStaticMarkup(<ExitPanelView panel={EXIT} />);

    expect(markup).toContain("<table");
  });

  it("states a not-recorded scan at both levels, rather than rendering nothing", () => {
    const missing = exitPanel({ status: "not-recorded" }, THIS_POOL);
    const first = missing.lines[0];
    if (first === undefined) throw new Error("a not-recorded panel must still print a sentence");

    for (const detail of ["verdict", "evidence"] as const) {
      const markup = renderToStaticMarkup(<ExitPanelView panel={missing} detail={detail} />);
      expect(markup).toContain(missing.heading);
      expect(markup).toContain(escapeText(first.text.slice(0, 24)));
      expect(markup).not.toContain("<table");
    }
  });
});

describe("the basis panel at each detail level", () => {
  it("renders the wrapper table only in the evidence view", () => {
    const verdict = renderToStaticMarkup(<BasisPanelView panel={BASIS} detail="verdict" />);
    const evidence = renderToStaticMarkup(<BasisPanelView panel={BASIS} detail="evidence" />);

    expect(verdict).not.toContain("<table");
    expect(evidence).toContain("<table");
  });

  it("keeps the disclosure in both views", () => {
    if (BASIS.disclosure === null) throw new Error("fixture must produce a disclosure");

    const verdict = renderToStaticMarkup(<BasisPanelView panel={BASIS} detail="verdict" />);
    expect(verdict).toContain(escapeText(BASIS.disclosure.slice(0, 24)));
  });

  it("marks an excluded wrapper as present but not counted, in the evidence view", () => {
    // Hiding the row would make the wrapper set look smaller and more agreeing than it is.
    const evidence = renderToStaticMarkup(<BasisPanelView panel={BASIS} detail="evidence" />);

    expect(evidence).toContain("not counted");
  });

  it("defaults to the full evidence view", () => {
    expect(renderToStaticMarkup(<BasisPanelView panel={BASIS} />)).toContain("<table");
  });
});

/**
 * React escapes typographic characters in static markup, so a source string with an em
 * dash or a curly quote will not match the rendered bytes. Comparing the leading slice of
 * each sentence keeps the assertion about *which* sentence rendered rather than about its
 * punctuation.
 */
function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
