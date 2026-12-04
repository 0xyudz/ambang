import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { tradingHoursProfile } from "../../../../core/engine/hours/trading-hours.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { TradingHoursProfile } from "../../../../core/types/trading-hours.js";

/**
 * The profile measured against the six snapshots committed to `data/`.
 *
 * ## Why this file exists separately from the arithmetic tests
 *
 * `trading-hours.test.ts` pins the rule. This file pins the **finding**, and the
 * finding is the argument the panel makes. If a refactor quietly changed the
 * ranking rule, the arithmetic tests could still pass while the published sentence
 * about "29.8% of this pool's volume" became false. These four numbers are quoted in
 * the panel's copy and in `docs/methodology.md`, so they are pinned here against the
 * files a judge can open.
 *
 * ## Why the numbers are quoted to two decimals
 *
 * They are measurements, not derived constants. `29.79%` is what the recorded
 * series says; pinning `29.8` would let a one-candle change pass unnoticed, and
 * pinning the full float would fail on a rounding change that means nothing. Two
 * decimals is the precision the panel prints.
 *
 * ## Why the stock pools are included at all
 *
 * Because the lane's claim rests on them. The panel's disclosure says the most
 * concentrated pool measured is a stablecoin pair, not an equity, and that
 * refutation is only credible if the equity numbers are in the same table.
 */

const DATE = "2026-12-04";

function profileOf(pool: string): TradingHoursProfile {
  const file = new URL(`../../../../data/snapshots/${pool}/${DATE}.json`, import.meta.url);
  const snapshot = JSON.parse(readFileSync(file, "utf8")) as {
    readonly series: { readonly hour?: readonly Candle[] };
  };
  const outcome = tradingHoursProfile(snapshot.series.hour);
  if (outcome.kind !== "profile") {
    throw new Error(`${pool} did not produce a profile: ${outcome.reason}`);
  }
  return outcome.profile;
}

/** Percent, to two decimals, the precision the panel prints. */
function topSharePct(profile: TradingHoursProfile): number {
  return Math.round(profile.topShare * 10_000) / 100;
}

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const PANCAKE = "4sC7TFsmHodm4sfFFBcKXKbL1K2V5pav52zAiokufnQy";
const MU = "13MEx6gjRadJNUdmToaGSzgeWHLH7FzScUQS9Mc5nYF5";
const SPCX = "FjuBy7jjf9DXj9d3R7cHpvcnoFW2iQxf7F7P3vqx4Jza";

describe("the crypto pools measured on 2026-12-04", () => {
  it("puts 29.79% of Orca's volume in four hours", () => {
    // 14Z, 15Z, 13Z, 16Z -- the US session, on a SOL/USDC pair that trades all day.
    const profile = profileOf(ORCA);

    expect(topSharePct(profile)).toBe(29.79);
    expect(profile.topHours.map((bucket) => bucket.hour)).toEqual([14, 15, 13, 16]);
    expect(profile.hoursToHalf).toBe(9);
  });

  it("puts 29.36% of Raydium's volume in four hours", () => {
    const profile = profileOf(RAYDIUM);

    expect(topSharePct(profile)).toBe(29.36);
    expect(profile.hoursToHalf).toBe(9);
  });

  it("puts 77.44% of PancakeSwap USDT/USDC's volume in four hours", () => {
    // The refutation, as a number: the most concentrated pool measured is a
    // stablecoin pair, not an equity. 20Z is not a US session hour.
    const profile = profileOf(PANCAKE);

    expect(topSharePct(profile)).toBe(77.44);
    expect(profile.topHours[0]?.hour).toBe(20);
    expect(profile.hoursToHalf).toBe(1);
    expect(profile.ratio).toBeCloseTo(110.78, 2);
  });
});

describe("the tokenized-stock pools recorded on 2026-12-04", () => {
  it("puts 38.78% of MU's volume in four hours", () => {
    const profile = profileOf(MU);

    expect(topSharePct(profile)).toBe(38.78);
    expect(profile.peak.hour).toBe(14);
    expect(profile.hoursToHalf).toBe(7);
  });

  it("puts 33.89% of SPCX's volume in four hours", () => {
    const profile = profileOf(SPCX);

    expect(topSharePct(profile)).toBe(33.89);
    expect(profile.peak.hour).toBe(14);
  });

  it("is less concentrated than the stablecoin pool, which is the point", () => {
    // If this ever inverts, the panel's disclosure is wrong and must be rewritten
    // rather than the test relaxed.
    expect(topSharePct(profileOf(MU))).toBeLessThan(topSharePct(profileOf(PANCAKE)));
    expect(topSharePct(profileOf(SPCX))).toBeLessThan(topSharePct(profileOf(PANCAKE)));
  });

  it("has every stock pool peaking at the US open, 14Z", () => {
    // Measured across MU, SPCX and SKHY. This is the phenomenon the lane exists to
    // describe, and it is stated as an observation about volume -- never as a claim
    // that the pool is "a stock pool".
    expect(profileOf(MU).peak.hour).toBe(14);
    expect(profileOf(SPCX).peak.hour).toBe(14);
  });
});

describe("a snapshot recorded before the hourly series existed", () => {
  it("reports no-hourly-series rather than an empty profile", () => {
    // The 2026-12-02 recordings predate the hourly lane. The panel must say why it
    // cannot measure, not draw a chart of nothing.
    const file = new URL(
      `../../../../data/snapshots/${ORCA}/2026-12-02.json`,
      import.meta.url,
    );
    const snapshot = JSON.parse(readFileSync(file, "utf8")) as {
      readonly series: { readonly hour?: readonly Candle[] };
    };

    expect(tradingHoursProfile(snapshot.series.hour)).toEqual({
      kind: "unavailable",
      reason: "no-hourly-series",
    });
  });
});
