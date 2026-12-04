import { describe, expect, it } from "vitest";

import { venuePanel } from "../../../../app/src/pages/result/venue-lines.js";
import type { VenueComparison, VenueRun } from "../../../../core/types/venue-comparison.js";
import type { VenueComparisonState } from "../../../../app/src/pages/result/useVenueComparison.js";

/**
 * The venue panel's lines, as data.
 *
 * ## What is being protected
 *
 * Three states that must never look alike: still loading, failed to load, and
 * loaded. A panel that rendered nothing in the first two would be
 * indistinguishable from one that measured and found no difference — and "no
 * difference between venues" is a real finding this product could otherwise be
 * misread as making.
 *
 * The second protection is structural: the reference row is always first and always
 * present. It is the card's own run, so a list without it is a list of comparisons
 * against nothing.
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
  poolAddress: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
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

const COMPARISON: VenueComparison = {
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
};

const READY: VenueComparisonState = { status: "ready", comparison: COMPARISON };

describe("the loaded panel", () => {
  it("puts the reference row first, because every other row is compared against it", () => {
    const panel = venuePanel(READY);

    expect(panel.rows[0]?.key).toBe("venue-reference");
    expect(panel.rows[0]?.text).toContain("0.30% tier");
  });

  it("lists every other venue, compared or refused", () => {
    const panel = venuePanel(READY);

    expect(panel.rows).toHaveLength(3);
    expect(panel.rows.some((line) => line.text.includes("raydium"))).toBe(true);
    expect(panel.rows.some((line) => line.text.includes("USDT / USDC"))).toBe(true);
  });

  it("marks a refused venue as unavailable, so it cannot be styled as a result", () => {
    // A refused row sitting in the same weight as a compared row would read as one
    // of the figures.
    const panel = venuePanel(READY);
    const refused = panel.rows.find((line) => line.key.includes("4sC7"));

    expect(refused?.kind).toBe("unavailable");
    expect(panel.rows.filter((line) => line.kind === "unavailable")).toHaveLength(1);
  });

  it("carries the count, the fee decomposition and the model disclosure", () => {
    const panel = venuePanel(READY);

    expect(panel.notes.map((line) => line.key)).toEqual([
      "venues-count",
      "venues-fee",
      "venues-model",
    ]);
  });

  it("states the fee factors rather than only the ratio", () => {
    const panel = venuePanel(READY);
    const fee = panel.notes.find((line) => line.key === "venues-fee");

    expect(fee?.text).toContain("1.48x");
    expect(fee?.text).toContain("0.30x share");
    expect(fee?.text).toContain("4.08x in-range volume");
  });
});

describe("the loading panel", () => {
  it("says it is reading rather than showing an empty list", () => {
    const panel = venuePanel({ status: "loading" });

    expect(panel.rows).toHaveLength(0);
    expect(panel.notes).toHaveLength(1);
    expect(panel.notes[0]?.text).toContain("Reading");
  });

  it("does not claim a comparison while loading", () => {
    const panel = venuePanel({ status: "loading" });

    expect(panel.notes[0]?.kind).toBe("unavailable");
  });
});

describe("the failed panel", () => {
  it("gives the reason and says it is a loading problem, not a property of the position", () => {
    // The distinction matters: a reader who thought the failure was about their
    // range would draw a conclusion the tool never measured.
    const panel = venuePanel({ status: "error", message: "HTTP 500" });

    expect(panel.notes[0]?.text).toContain("HTTP 500");
    expect(panel.notes[0]?.text).toContain("not a property of the position");
  });

  it("never renders a figure when the catalogue could not be read", () => {
    const panel = venuePanel({ status: "error", message: "HTTP 500" });

    expect(panel.rows).toHaveLength(0);
    expect(panel.notes[0]?.text).not.toContain("$");
  });
});

describe("the three states are distinguishable", () => {
  it("gives each state a different sentence", () => {
    const loading = venuePanel({ status: "loading" }).notes[0]?.text;
    const failed = venuePanel({ status: "error", message: "HTTP 500" }).notes[0]?.text;
    const ready = venuePanel(READY).notes[0]?.text;

    expect(new Set([loading, failed, ready]).size).toBe(3);
  });
});
