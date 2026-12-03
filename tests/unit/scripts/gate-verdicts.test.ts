import { describe, it, expect } from "vitest";

import {
  THRESHOLDS,
  formatEvidenceNumber,
  summarise,
  tokenAlternative,
  verdictG1,
  verdictG2,
  verdictG3,
  verdictG4,
  verdictG5,
  volumeRatio,
} from "../../../scripts/lib/gate-verdicts.mjs";

/**
 * The five Phase 0 verdicts.
 *
 * ## Why these are tested at their boundaries
 *
 * Every gate is a threshold with a number attached, and the number is the entire
 * argument. `docs/gates.md` reports G2 as "0 of 12 non-null" and G3 as "best depth
 * 625" — claims a reader is asked to believe. A test that only checked a passing
 * case would leave the boundary unasserted, and the boundary is the only part
 * anyone would ever want to move.
 *
 * So each gate is tested on both sides of its threshold, with the failing side
 * first. If someone later widens `g2MinShare` from 0.5 to 0.4 to make a run go
 * green, the `0.4` case here fails and says so.
 *
 * ## Why a null ratio is not a fail
 *
 * `verdictG1` returns `pass: false` for a missing ratio, and that is correct: an
 * unmeasurable gate must not pass. But the *evidence string* says "no complete
 * candle to compare" rather than printing `NaN`, because the script's exit code
 * distinguishes measured-fail from unmeasurable and the printed line has to make
 * the same distinction legible.
 */

describe("volumeRatio", () => {
  it("divides the volume by the window", () => {
    expect(volumeRatio(77_999_552.99, 75_436_292.04)).toBeCloseTo(1.034, 3);
  });

  it("returns null for a zero window instead of Infinity", () => {
    // A ratio against nothing is unknown, not infinite. Returning Infinity would
    // pass the `>= 0.3` bound and hand G1 a verdict it did not earn.
    expect(volumeRatio(1_000, 0)).toBeNull();
  });

  it("returns null when either side was never measured", () => {
    expect(volumeRatio(Number.NaN, 100)).toBeNull();
    expect(volumeRatio(100, Number.NaN)).toBeNull();
  });
});

describe("tokenAlternative", () => {
  it("is the reciprocal of the base price", () => {
    // The measured reference pool: SOL at $72.19 would give 0.0139, which is 74x
    // away from the observed ratio. That distance is what proves the column is USD.
    expect(tokenAlternative(72.1932)).toBeCloseTo(1 / 72.1932, 10);
  });

  it("returns null for a price that cannot be inverted", () => {
    expect(tokenAlternative(0)).toBeNull();
    expect(tokenAlternative(Number.NaN)).toBeNull();
  });
});

describe("formatEvidenceNumber", () => {
  it("prints four decimals, so a ratio near 1 is readable", () => {
    expect(formatEvidenceNumber(1.034)).toBe("1.0340");
  });

  it("prints an em dash for an unmeasured value, never a zero", () => {
    expect(formatEvidenceNumber(Number.NaN)).toBe("—");
    expect(formatEvidenceNumber(null)).toBe("—");
  });
});

describe("G1 — is OHLCV volume in USD?", () => {
  it("passes inside the 0.3-3.0 window", () => {
    const verdict = verdictG1({ ratio: 1.034, tokenAlternative: 0.0139 });
    expect(verdict.pass).toBe(true);
    expect(verdict.evidence).toContain("1.0340");
  });

  it("passes exactly on both bounds, which are inclusive", () => {
    expect(verdictG1({ ratio: 0.3, tokenAlternative: null }).pass).toBe(true);
    expect(verdictG1({ ratio: 3.0, tokenAlternative: null }).pass).toBe(true);
  });

  it("fails just outside the window", () => {
    // The token-denominated reading would land here, which is why the gate works.
    expect(verdictG1({ ratio: 0.29, tokenAlternative: null }).pass).toBe(false);
    expect(verdictG1({ ratio: 3.01, tokenAlternative: null }).pass).toBe(false);
  });

  it("fails an unmeasurable ratio without printing NaN", () => {
    const verdict = verdictG1({ ratio: null, tokenAlternative: null });
    expect(verdict.pass).toBe(false);
    expect(verdict.evidence).toBe("no complete candle to compare");
  });

  it("prints the alternative so the reader can see the discrimination", () => {
    const verdict = verdictG1({ ratio: 1.034, tokenAlternative: 0.0139 });
    expect(verdict.evidence).toContain("token-denominated alternative");
  });
});

describe("G2 — is pool_fee_percentage populated?", () => {
  it("fails the recorded result: 0 of 12 across 7 DEXes", () => {
    const verdict = verdictG2({ nonNull: 0, total: 12, dexes: 7 });
    expect(verdict.pass).toBe(false);
    expect(verdict.evidence).toBe("0 of 12 non-null across 7 DEXes");
  });

  it("passes at exactly half, which is the stated criterion", () => {
    expect(verdictG2({ nonNull: 5, total: 10, dexes: 3 }).pass).toBe(true);
  });

  it("fails just below half", () => {
    expect(verdictG2({ nonNull: 4, total: 10, dexes: 3 }).pass).toBe(false);
  });

  it("refuses to pass a sample smaller than the published size", () => {
    // Three pools all carrying a fee is not evidence that half of Solana does.
    const verdict = verdictG2({ nonNull: 3, total: 3, dexes: 1 });
    expect(verdict.pass).toBe(false);
    expect(verdict.evidence).toContain("10 required");
  });
});

describe("G3 — how deep is OHLCV history?", () => {
  it("fails the recorded result: best depth 625, none reaching 730", () => {
    const verdict = verdictG3([{ candles: 625 }, { candles: 512 }, { candles: 216 }]);
    expect(verdict.pass).toBe(false);
    expect(verdict.evidence).toContain("best depth 625");
  });

  it("states the sample size when one was supplied", () => {
    // A reader comparing this run's best depth to the 240-pool manual scan needs
    // to know the samples differed, not conclude that one run is wrong.
    const verdict = verdictG3([{ candles: 218 }, { candles: 216 }], 40);
    expect(verdict.evidence).toContain("across 2 measured of 40 scanned");
  });

  it("omits the sample size when none was supplied", () => {
    expect(verdictG3([{ candles: 218 }]).evidence).not.toContain("scanned");
  });

  it("passes when three pools reach exactly the threshold", () => {
    const depths = [{ candles: 730 }, { candles: 730 }, { candles: 731 }];
    expect(verdictG3(depths).pass).toBe(true);
  });

  it("fails when only two pools reach it", () => {
    const depths = [{ candles: 730 }, { candles: 730 }, { candles: 729 }];
    expect(verdictG3(depths).pass).toBe(false);
  });

  it("does not pass an empty measurement", () => {
    const verdict = verdictG3([]);
    expect(verdict.pass).toBe(false);
    expect(verdict.evidence).toContain("best depth 0");
  });
});

describe("G4 — do tokenized-stock pools have usable depth?", () => {
  const deep = (reserveUsd: number): { reserveUsd: number; candles: number } => ({
    reserveUsd,
    candles: 183,
  });

  it("passes the recorded result: 20 qualifying pools", () => {
    const pools = Array.from({ length: 20 }, () => deep(1_000_000));
    expect(verdictG4(pools).pass).toBe(true);
  });

  it("requires both liquidity and depth, not either alone", () => {
    // A deep pool with $200 of liquidity cannot be entered.
    expect(verdictG4([{ reserveUsd: 200, candles: 500 }]).pass).toBe(false);
    // A liquid pool with eleven candles cannot be simulated.
    expect(verdictG4([{ reserveUsd: 1_000_000, candles: 11 }]).pass).toBe(false);
  });

  it("passes at exactly three qualifying pools", () => {
    expect(verdictG4([deep(50_001), deep(50_001), deep(50_001)]).pass).toBe(true);
  });

  it("fails when the liquidity is exactly at the floor, which is not above it", () => {
    expect(verdictG4([deep(50_000), deep(50_000), deep(50_000)]).pass).toBe(false);
  });
});

describe("G5 — does trades/range return usable trades?", () => {
  it("passes the recorded result: 300 of 300 usable", () => {
    const verdict = verdictG5({ usable: 300, total: 300 });
    expect(verdict.pass).toBe(true);
    expect(verdict.evidence).toContain("300 of 300");
  });

  it("passes at exactly 100 trades", () => {
    expect(verdictG5({ usable: 100, total: 120 }).pass).toBe(true);
  });

  it("fails at 99, so the threshold is a real boundary", () => {
    expect(verdictG5({ usable: 99, total: 300 }).pass).toBe(false);
  });
});

describe("summarise", () => {
  it("counts the recorded run: three passed, two failed", () => {
    const verdicts = [
      { id: "G1", pass: true },
      { id: "G2", pass: false },
      { id: "G3", pass: false },
      { id: "G4", pass: true },
      { id: "G5", pass: true },
    ];
    const summary = summarise(verdicts);

    expect(summary.passed).toBe(3);
    expect(summary.failed).toBe(2);
    expect(summary.allPassed).toBe(false);
  });

  it("does not call a short run a pass", () => {
    // Two passing verdicts are not "all five passed", and the exit code depends
    // on this being false.
    expect(summarise([{ id: "G1", pass: true }, { id: "G2", pass: true }]).allPassed).toBe(false);
  });

  it("reports all five passing when they do", () => {
    const verdicts = ["G1", "G2", "G3", "G4", "G5"].map((id) => ({ id, pass: true }));
    expect(summarise(verdicts).allPassed).toBe(true);
  });
});

describe("the thresholds are the published criteria", () => {
  it("holds the values the brief and docs/gates.md state", () => {
    // Changing one of these changes the product's evidence, so they are pinned
    // here rather than left to be edited quietly at a call site.
    expect(THRESHOLDS.g1RatioMin).toBe(0.3);
    expect(THRESHOLDS.g1RatioMax).toBe(3.0);
    expect(THRESHOLDS.g2MinShare).toBe(0.5);
    expect(THRESHOLDS.g3MinPools).toBe(3);
    expect(THRESHOLDS.g3MinDepthDays).toBe(730);
    expect(THRESHOLDS.g4MinTvlUsd).toBe(50_000);
    expect(THRESHOLDS.g4MinCandles).toBe(90);
    expect(THRESHOLDS.g5MinTrades).toBe(100);
  });

  it("cannot be mutated at runtime, so a probe cannot loosen its own gate", () => {
    expect(Object.isFrozen(THRESHOLDS)).toBe(true);
  });
});
