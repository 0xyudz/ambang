import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { rollingReadiness } from "../../../core/format/rolling-readiness.js";
import { parseConfig } from "../../../config/parse-config.js";
import type { AmbangConfig } from "../../../core/types/config.js";
import type { Candle } from "../../../core/types/candle.js";

/**
 * A short snapshot must produce a sentence, not a blank screen.
 *
 * `enumerateEntryDates` refuses too few samples by throwing, and the rolling page is
 * a render path: a throw there unmounts the screen and the reader sees nothing where
 * the honest answer is "this leaves 9 entry dates and a distribution needs 10". These
 * tests pin both halves of that contract — the count survives, and the refusal names
 * four numbers a reader could act on.
 */

const CONFIG: AmbangConfig = parseConfig(
  JSON.parse(readFileSync("config/config.json", "utf8")),
);

const DAY_SECONDS = 86_400;

/** A synthetic series, because the short cases are about counts, not about prices. */
function series(days: number): readonly Candle[] {
  return Array.from({ length: days }, (_, index) => {
    const price = 100 + index;

    return [1_700_000_000 + index * DAY_SECONDS, price, price, price, price, 1000] as const;
  });
}

describe("rollingReadiness on the committed snapshots", () => {
  const snapshot = JSON.parse(
    readFileSync("data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json", "utf8"),
  );

  it("accepts a snapshot with more entry dates than the floor", () => {
    const readiness = rollingReadiness(
      snapshot.series.day,
      CONFIG.rolling.horizonDays,
      CONFIG.rolling.minEntryDates,
    );

    expect(readiness.ok).toBe(true);
  });

  it("returns every date that has a full horizon ahead of it", () => {
    const readiness = rollingReadiness(
      snapshot.series.day,
      CONFIG.rolling.horizonDays,
      CONFIG.rolling.minEntryDates,
    );

    // 216 daily candles and a 30-day horizon leaves 187 windows, which is the count
    // the rolling screen prints.
    expect(readiness.ok && readiness.entryDates.length).toBe(187);
  });
});

describe("rollingReadiness refusals", () => {
  it("refuses a snapshot that leaves fewer entry dates than the floor", () => {
    // 12 candles with a 5-day horizon leaves 8 windows, below a floor of 10.
    const readiness = rollingReadiness(series(12), 5, 10);

    expect(readiness.ok).toBe(false);
  });

  it("names the depth, the horizon, the entry dates and the floor", () => {
    const readiness = rollingReadiness(series(12), 5, 10);

    if (readiness.ok) throw new Error("expected a refusal");
    expect(readiness.reason).toContain("12 days");
    expect(readiness.reason).toContain("5-day horizon");
    expect(readiness.reason).toContain("8 entry dates");
    expect(readiness.reason).toContain("at least 10");
  });
  it("says there is no entry date at all when the horizon outruns the snapshot", () => {
    const readiness = rollingReadiness(series(3), 30, 10);

    if (readiness.ok) throw new Error("expected a refusal");
    expect(readiness.reason).toContain("3 days");
    expect(readiness.reason).toContain("30 days");
    expect(readiness.reason).toContain("no entry date with a full horizon");
  });

  it("accepts exactly the floor, because the floor is inclusive", () => {
    // The window rule is `index + horizonDays <= length`, so 15 candles with a
    // 5-day horizon leaves 11 windows (indexes 0..10).
    const readiness = rollingReadiness(series(15), 5, 10);

    expect(readiness.ok).toBe(true);
    expect(readiness.ok && readiness.entryDates.length).toBe(11);
  });

  it("still throws for a non-positive horizon, which is a config bug not a short snapshot", () => {
    // Hiding this behind a friendly sentence would let a broken config ship.
    expect(() => rollingReadiness(series(100), 0, 10)).toThrow(RangeError);
    expect(() => rollingReadiness(series(100), -5, 10)).toThrow(RangeError);
  });

  it("still throws for a negative floor, which cannot be a real requirement", () => {
    expect(() => rollingReadiness(series(100), 5, -1)).toThrow(RangeError);
  });
});
