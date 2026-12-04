import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { VenuePanel } from "../../../../app/src/pages/result/VenuePanel.js";
import { venuePanel } from "../../../../app/src/pages/result/venue-lines.js";
import type { VenueComparison, VenueRun } from "../../../../core/types/venue-comparison.js";
import type { VenueComparisonState } from "../../../../app/src/pages/result/useVenueComparison.js";

/**
 * The venue panel as it actually renders.
 *
 * ## What only a render can catch
 *
 * `venue-lines.test.ts` proves the sentences exist. This proves they reach the page:
 * not inside a `title`, not behind a toggle, and not under the class the card's own
 * figure lines use. That last one matters because `result-card-render.test.tsx`
 * counts `.assumption` paragraphs to prove seven figures produce seven claims.
 *
 * ## The contract, asserted on the markup
 *
 * The whole risk of this feature is that it drifts into a recommendation. So the
 * rendered HTML is checked for ranking language as well as for its figures — a
 * "best venue" line added later would pass every numeric assertion and fail here.
 */

function compared(overrides: Partial<Extract<VenueRun, { kind: "compared" }>> = {}): VenueRun {
  return {
    kind: "compared",
    dex: "orca",
    poolName: "SOL / USDC",
    poolAddress: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    date: "2026-12-04",
    snapshotHash: "sha256:2f9c37d0",
    entryPrice: 102.9477,
    spot: 68.74258442253976,
    feeTier: 0.003,
    share: 0.00005626,
    timeInRange: 0.474,
    exitCount: 3,
    feeMid: 752.74,
    netUsd: 557.91,
    healthTotal: 73.8,
    healthMax: 100,
    ...overrides,
  };
}

const RAYDIUM = compared({
  dex: "raydium-clmm",
  poolAddress: "3ucNos4NbumPLZNWztqGHNFFkkHeRMBQAVemeeomsUxv",
  feeTier: 0.0025,
  share: 0.00018614,
  feeMid: 507.96,
  netUsd: 312.61,
});

const PANCAKE: VenueRun = {
  kind: "refused",
  dex: "pancakeswap-v3-solana",
  poolName: "USDT / USDC",
  poolAddress: "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy",
  date: "2026-12-04",
  reason: "pair-differs",
};

const READY: VenueComparisonState = {
  status: "ready",
  comparison: {
    reference: compared(),
    others: [RAYDIUM, PANCAKE],
    decomposition: {
      tierFactor: 1.2,
      shareFactor: 0.3023883661208813,
      volumeFactor: 4.08384094433125,
      product: 1.4818871887846603,
      measured: 1.48188718878466,
    },
    comparedCount: 1,
    refusedCount: 1,
  },
};

function render(state: VenueComparisonState): string {
  return renderToStaticMarkup(<VenuePanel panel={venuePanel(state)} />);
}

describe("the venue panel renders", () => {
  it("shows the heading, the rows and the notes", () => {
    const html = render(READY);

    expect(html).toContain("The same position on other venues");
    expect(html).toContain("Venue rows");
    expect(html).toContain("Venue comparison notes");
  });

  it("prints both venues' fees and nets", () => {
    const html = render(READY);

    expect(html).toContain("$752.74");
    expect(html).toContain("$507.96");
    expect(html).toContain("$557.91");
    expect(html).toContain("$312.61");
  });

  it("prints the fee factors as checkable arithmetic", () => {
    const html = render(READY);

    expect(html).toContain("1.48x");
    expect(html).toContain("1.20x tier");
    expect(html).toContain("0.30x share");
    expect(html).toContain("4.08x in-range volume");
  });

  it("prints the refusal with its reason", () => {
    const html = render(READY);

    expect(html).toContain("USDT / USDC");
    expect(html).toContain("different pair");
  });

  it("marks the refused row so it does not read as a figure", () => {
    const html = render(READY);

    expect(html).toContain("venues__line--missing");
  });

  it("does not use the figure class, so the card's own line count stays meaningful", () => {
    const html = render(READY);

    expect(html).not.toContain('class="assumption"');
    expect(html).toContain("venues__line");
  });

  it("says it is reading while the catalogue loads", () => {
    const html = render({ status: "loading" });

    expect(html).toContain("Reading");
  });

  it("says why when the catalogue could not be read", () => {
    const html = render({ status: "error", message: "HTTP 500" });

    expect(html).toContain("HTTP 500");
    expect(html).toContain("not a property of the position");
  });

  it("labels both groups for a screen reader", () => {
    const html = render(READY);

    expect(html).toContain('aria-label="Venue rows"');
    expect(html).toContain('aria-label="Venue comparison notes"');
  });
});

describe("the rendered panel never ranks a venue", () => {
  it("uses no comparative, superlative or recommendation wording", () => {
    // The contract, on the markup a user actually sees.
    const html = render(READY);

    expect(html).not.toMatch(/\bbest\b|\bworse\b|\bworst\b|\bwinner\b|\brecommend/i);
    expect(html).not.toMatch(/\byou should\b|\bchoose\b|\bpick\b/i);
  });

  it("states that no venue is ranked, so the absence is explicit", () => {
    expect(render(READY)).toContain("no venue is ranked");
  });
});
