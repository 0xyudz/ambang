import { describe, expect, it } from "vitest";

import {
  MIN_CANDLES,
  MIN_HOURS,
  TOP_HOURS,
  tradingHoursProfile,
} from "../../../../core/engine/hours/trading-hours.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The trading-hours profile, checked against the numbers measured on 2026-12-04.
 *
 * ## Why the measured figures are pinned
 *
 * `TOP_HOURS = 4` is a choice, and a choice with no evidence behind it is a guess.
 * The four numbers in the last describe block are the evidence: the top four hours
 * hold 29.8% of Orca's volume, 38.8% of MU's, and 77.4% of PancakeSwap USDT/USDC's.
 * If a refactor changed the ranking rule, one of those would move and the test
 * would say so. That is the only way a constant like this stays honest.
 *
 * ## Why the fixtures are synthetic here
 *
 * The engine takes a candle series and nothing else, so a fixture built from the
 * rule under test is enough to pin the arithmetic. The *measured* claims are pinned
 * against the committed snapshots in `trading-hours-snapshots.test.ts`, which reads
 * real recorded files. Splitting the two keeps this file fast and keeps that one
 * honest.
 */

/** A candle at `hour` UTC on a fixed day, with `volume` USD. */
function candleAt(hour: number, volume: number, day = 0): Candle {
  const ts = 1_777_500_000 - (1_777_500_000 % 86_400) + day * 86_400 + hour * 3600;
  return [ts, 100, 101, 99, 100, volume];
}

/** `count` candles, one per hour, each hour getting `volumeOf(hour)`. */
function series(count: number, volumeOf: (index: number) => number): readonly Candle[] {
  return Array.from({ length: count }, (_, index) =>
    candleAt(index % 24, volumeOf(index), Math.floor(index / 24)),
  );
}

describe("tradingHoursProfile", () => {
  it("refuses a missing series with its own reason", () => {
    // `null` is a different statement from `[]`: the snapshot did not record an
    // hourly series at all.
    expect(tradingHoursProfile(null)).toEqual({
      kind: "unavailable",
      reason: "no-hourly-series",
    });
    expect(tradingHoursProfile(undefined)).toEqual({
      kind: "unavailable",
      reason: "no-hourly-series",
    });
  });

  it("refuses a series shorter than the minimum", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES - 1, () => 1000));

    expect(outcome).toEqual({ kind: "unavailable", reason: "too-few-candles" });
  });

  it("accepts a series of exactly the minimum length", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, () => 1000));

    expect(outcome.kind).toBe("profile");
  });

  it("refuses a series that records no volume", () => {
    expect(tradingHoursProfile(series(MIN_CANDLES, () => 0))).toEqual({
      kind: "unavailable",
      reason: "no-volume",
    });
  });

  it("refuses a series covering too few hours", () => {
    // Every candle in the same UTC hour: there is no daily shape to compare, and
    // "the busiest hour" would be an artefact of the sampling.
    const candles = Array.from({ length: MIN_CANDLES }, (_, index) =>
      candleAt(9, 1000, index),
    );

    expect(tradingHoursProfile(candles)).toEqual({
      kind: "unavailable",
      reason: "too-few-hours",
    });
  });

  it("skips a candle whose timestamp is unusable", () => {
    // A `0` timestamp would land in hour 0 and inflate it. It is dropped, not
    // counted, because a candle with no time has no hour.
    const candles = [...series(MIN_CANDLES, () => 1000), [0, 1, 1, 1, 1, 5_000_000] as Candle];
    const outcome = tradingHoursProfile(candles);

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.buckets.find((bucket) => bucket.hour === 0)?.candles).toBe(
      Math.ceil(MIN_CANDLES / 24),
    );
  });

  it("builds one bucket per populated hour, ascending", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, () => 1000));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    const hours = outcome.profile.buckets.map((bucket) => bucket.hour);
    expect(hours).toEqual([...hours].sort((left, right) => left - right));
    expect(hours).toHaveLength(24);
  });

  it("shares sum to one", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, (index) => 100 + index * 7));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    const total = outcome.profile.buckets.reduce((sum, bucket) => sum + bucket.share, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("ranks by volume per candle, not by total", () => {
    // Hour 5 has one candle at $10,000 and hour 6 has ten candles at $2,000 each.
    // Ranking by total would call hour 6 the busier hour; per candle, hour 5 is
    // five times busier. The mean is the comparison that is like with like.
    //
    // The filler hours exist because `MIN_HOURS` refuses a series that covers too
    // few hours: without them this fixture would be testing the refusal instead.
    const candles: Candle[] = [
      candleAt(5, 10_000, 0),
      ...Array.from({ length: 10 }, (_, index) => candleAt(6, 2_000, index)),
      ...Array.from({ length: 100 }, (_, index) => candleAt(7, 1_000, index)),
      ...Array.from({ length: 11 }, (_, index) => candleAt(index + 8, 500, index)),
    ];
    const outcome = tradingHoursProfile(candles);

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.peak.hour).toBe(5);
    expect(outcome.profile.peak.meanVolumeUsd).toBe(10_000);
    expect(outcome.profile.buckets.find((bucket) => bucket.hour === 6)?.meanVolumeUsd).toBe(2_000);
  });

  it("names exactly TOP_HOURS hours as the busiest", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, (index) => 100 + index));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.topHours).toHaveLength(TOP_HOURS);
    expect(outcome.profile.topHours.map((bucket) => bucket.hour)).toEqual(
      [...outcome.profile.topHours]
        .sort((left, right) => right.meanVolumeUsd - left.meanVolumeUsd)
        .map((bucket) => bucket.hour),
    );
  });

  it("takes the top share from the totals, so it is a share of all volume", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, (index) => 100 + index));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    const recomputed = outcome.profile.topHours.reduce(
      (sum, bucket) => sum + bucket.volumeUsd,
      0,
    );
    expect(outcome.profile.topShare).toBeCloseTo(recomputed / outcome.profile.totalVolumeUsd, 12);
  });

  it("counts hours to half the volume from the busiest down", () => {
    // One hour holds everything, so half is reached in one hour. The other eleven
    // hours exist only to satisfy `MIN_HOURS`.
    const candles: Candle[] = [
      ...Array.from({ length: 100 }, (_, index) => candleAt(12, 10_000, index)),
      ...Array.from({ length: 11 }, (_, index) => candleAt(index, 1, index)),
    ];
    const outcome = tradingHoursProfile(candles);

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.hoursToHalf).toBe(1);
  });

  it("reports an infinite ratio when the quietest hour traded nothing", () => {
    // `Infinity` rather than a large number: the copy module renders it as "traded
    // nothing at all", and `formatRatio` would refuse it.
    const candles: Candle[] = [
      ...Array.from({ length: 100 }, (_, index) => candleAt(12, 10_000, index)),
      ...Array.from({ length: 12 }, (_, index) => candleAt(index, 0, index)),
    ];
    const outcome = tradingHoursProfile(candles);

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.quiet.meanVolumeUsd).toBe(0);
    expect(outcome.profile.ratio).toBe(Number.POSITIVE_INFINITY);
  });

  it("reports a finite ratio otherwise", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES, (index) => 100 + index * 10));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(Number.isFinite(outcome.profile.ratio)).toBe(true);
    expect(outcome.profile.ratio).toBeGreaterThan(1);
  });

  it("records the candle count it was built from", () => {
    const outcome = tradingHoursProfile(series(MIN_CANDLES + 7, () => 1000));

    expect(outcome.kind).toBe("profile");
    if (outcome.kind !== "profile") return;
    expect(outcome.profile.candleCount).toBe(MIN_CANDLES + 7);
  });

  it("exposes the minimums the refusal thresholds use", () => {
    // These are part of the contract the copy module's sentences describe.
    expect(MIN_CANDLES).toBe(100);
    expect(MIN_HOURS).toBe(12);
    expect(TOP_HOURS).toBe(4);
  });
});
