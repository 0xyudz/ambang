import { describe, expect, it } from "vitest";

import {
  comparisonDisclosure,
  comparisonLine,
  feeFactorLine,
  venueLine,
} from "../../../core/format/venue-copy.js";
import type { VenueComparison, VenueRun } from "../../../core/types/venue-comparison.js";

/**
 * The venue comparison's sentences.
 *
 * ## The rule these tests exist to enforce
 *
 * Ambang answers one question — *is my LP range right?* A venue comparison is one
 * edit away from answering a different one — *which venue should I use?* — and that
 * would be a recommendation the product refuses to make on every other screen.
 *
 * So the tests below assert two things at once: that the factors are printed, and
 * that no sentence ranks a venue. A "best venue" line added in a refactor would
 * pass every numeric test in this directory and fail here.
 *
 * ## The measured finding
 *
 * At ±10% over 90 days, Orca's share is 0.30x Raydium's and Orca still earns 1.48x
 * the fee, because it sees 4.08x the in-range volume at 1.2x the tier. A reader who
 * expected the thinner pool to pay more is wrong, and the sentence has to make the
 * arithmetic visible rather than assert the conclusion.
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

const RAYDIUM: VenueRun = {
  kind: "compared",
  dex: "raydium-clmm",
  poolName: "SOL / USDC",
  poolAddress: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  date: "2026-12-04",
  snapshotHash: "sha256:cbd07394",
  entryPrice: 102.9477,
  spot: 68.74258442253976,
  feeTier: 0.0025,
  share: 0.00018614,
  timeInRange: 0.474,
  exitCount: 3,
  feeMid: 507.96,
  netUsd: 312.61,
  healthTotal: 73.6,
  healthMax: 100,
};

const PANCAKE: VenueRun = {
  kind: "refused",
  dex: "pancakeswap-v3-solana",
  poolName: "USDT / USDC",
  poolAddress: "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy",
  date: "2026-12-04",
  reason: "pair-differs",
};

function comparison(overrides: Partial<VenueComparison> = {}): VenueComparison {
  return {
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
    ...overrides,
  };
}

describe("comparisonLine", () => {
  it("says how many venues were compared and how many were not", () => {
    const line = comparisonLine(comparison());

    expect(line).toContain("1 of 2 other venues could be compared");
    expect(line).toContain("1 could not be");
  });

  it("says so when every venue could be compared", () => {
    const line = comparisonLine(comparison({ others: [RAYDIUM], comparedCount: 1, refusedCount: 0 }));

    expect(line).toContain("every one could be compared");
    expect(line).not.toContain("could not");
  });

  it("does not claim a comparison when the catalogue holds one pool", () => {
    // The empty state has to be a statement, not a zero that reads as a result.
    const line = comparisonLine(
      comparison({ others: [], comparedCount: 0, refusedCount: 0, decomposition: null }),
    );

    expect(line).toContain("no other venue");
    expect(line).not.toContain("0 of 0");
  });
});

describe("venueLine", () => {
  it("prints a compared venue's figures with its own tier", () => {
    const line = venueLine(compared());

    expect(line).toContain("0.30% tier");
    expect(line).toContain("47.4% in range");
    expect(line).toContain("3 exits");
    expect(line).toContain("$752.74 fee");
    expect(line).toContain("$557.91 net");
  });

  it("shortens the venue id so the label column stays readable", () => {
    // The wire ids are `raydium-clmm` and `pancakeswap-v3-solana`; printed raw they
    // overrun the nine-character label column the whole product aligns on.
    expect(venueLine(RAYDIUM)).toContain("raydium");
    expect(venueLine(RAYDIUM)).not.toContain("raydium-clmm");
  });

  it("says why a venue was refused, naming the pool", () => {
    const line = venueLine(PANCAKE);

    expect(line).toContain("USDT / USDC");
    expect(line).toContain("different pair");
  });

  it("does not print a figure for a refused venue", () => {
    // A refused venue has no fee, no net and no tier. Printing a dash for each
    // would suggest the run happened and came back empty.
    const line = venueLine(PANCAKE);

    expect(line).not.toContain("$");
    expect(line).not.toContain("%");
  });
});

describe("feeFactorLine", () => {
  it("states the ratio and the three factors that multiply to it", () => {
    const line = feeFactorLine(comparison());

    expect(line).toContain("1.48x");
    expect(line).toContain("1.20x tier");
    expect(line).toContain("0.30x share");
    expect(line).toContain("4.08x in-range volume");
  });

  it("calls the arithmetic exact, because it is an identity", () => {
    // The product equals the measured ratio to floating-point precision, so the
    // sentence says "exactly" and a reader can check it by multiplying.
    expect(feeFactorLine(comparison())).toContain("exactly");
  });

  it("explains the counter-intuitive direction rather than leaving it to the reader", () => {
    // A share factor below 1 with a fee ratio above 1 is the finding. Without the
    // clause a reader would assume one of the two numbers was wrong.
    expect(feeFactorLine(comparison())).toContain("dilutes the position and feeds it");
  });

  it("says why there is no decomposition rather than printing a ratio", () => {
    const line = feeFactorLine(comparison({ decomposition: null }));

    expect(line).toContain("not decomposed");
    expect(line).not.toContain("x");
  });
});

describe("the comparison never ranks a venue", () => {
  it("uses no comparative or superlative wording anywhere", () => {
    // The contract, as a test. Every sentence the panel can print is checked, and
    // the banned words are the ones a well-meaning edit would reach for.
    const sentences = [
      comparisonLine(comparison()),
      venueLine(compared()),
      venueLine(RAYDIUM),
      venueLine(PANCAKE),
      feeFactorLine(comparison()),
      feeFactorLine(comparison({ decomposition: null })),
      comparisonDisclosure(),
    ];

    for (const sentence of sentences) {
      expect(sentence).not.toMatch(/\bbest\b|\bworse\b|\bworst\b|\bbetter\b|\brecommend/i);
      expect(sentence).not.toMatch(/\bshould\b|\bchoose\b|\bpick\b|\bprefer\b/i);
    }
  });

  it("does not name a winner even when one venue earns more than twice the fee", () => {
    // The temptation is strongest exactly where the difference is largest.
    const lopsided = comparison({
      decomposition: {
        tierFactor: 1.2,
        shareFactor: 0.3,
        volumeFactor: 5.71,
        product: 2.07,
        measured: 2.07,
      },
    });

    expect(feeFactorLine(lopsided)).not.toMatch(/\bbest\b|\bwinner\b|\buse\b/i);
  });
});

describe("comparisonDisclosure", () => {
  it("names the venue-typical fee tier as the assumption it is", () => {
    expect(comparisonDisclosure()).toContain("venue-typical");
    expect(comparisonDisclosure()).toContain("not this pool's");
  });

  it("says volume and depth are held at the recorded values", () => {
    // The largest limitation: the comparison describes the snapshot date, not the
    // future, and a reader could easily take it as a forecast.
    expect(comparisonDisclosure()).toContain("held at the recorded values");
    expect(comparisonDisclosure()).toContain("not as they will be");
  });

  it("states that no venue is ranked, so its absence elsewhere is not read as modesty", () => {
    expect(comparisonDisclosure()).toContain("No venue is ranked");
  });
});
