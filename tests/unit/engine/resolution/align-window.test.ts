import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { alignWindow } from "../../../../core/engine/resolution/align-window.js";
import type { Candle } from "../../../../core/types/candle.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The alignment that makes a Resolution Gap a comparison rather than an artefact.
 *
 * ## Why the committed snapshot is the fixture
 *
 * The whole claim is that a daily candle's close equals an hourly candle's close
 * at the same instant. That is a property of how the API buckets trades, so a
 * hand-built series would test this module against its own assumptions. The
 * committed 2026-12-04 snapshot is a recorded API response, and the equality it
 * exhibits is **exact float equality**, which is the strongest form the claim can
 * take. It is read from `data/` rather than copied, so a re-recorded snapshot is
 * tested as it is rather than as it was.
 *
 * ## The two confounds these tests exist to prevent
 *
 * **1. Different windows.** A 30-candle daily window and a 720-candle hourly
 * window start at different hours, so `simulate` centres bounds on different entry
 * prices — measured at 4.96% apart on Orca. The gap then measures two positions.
 *
 * **2. Same start, wrong entry.** Aligning the *starts* puts the hourly series 23
 * hours before the position existed, so its first close is outside the bounds and
 * `countExits` throws. Measured: first close 92.21 against a range of 94.64-96.55.
 *
 * Both are rejected here by returning a reason, and the second is why
 * `entry-price-disagrees` is a hard refusal rather than a tolerance.
 */

const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

const SNAPSHOT = JSON.parse(
  readFileSync(new URL(`../../../../data/snapshots/${ORCA}/2026-12-04.json`, import.meta.url), "utf8"),
) as Snapshot;

const DAY = 86_400;
const HOUR = 3_600;

/** A candle at a fixed price, so a synthetic series is readable. */
function candle(ts: number, close: number): Candle {
  return [ts, close, close, close, close, 1_000];
}

describe("alignWindow", () => {
  it("shares one entry price between the two arms on real recorded data", () => {
    const daily = SNAPSHOT.series.day.slice(-30);
    const result = alignWindow(daily, SNAPSHOT.series.hour);

    expect(result.kind).toBe("aligned");
    if (result.kind !== "aligned") return;

    // The strongest possible form of "the same position": the hourly arm's first
    // close is not approximately the daily arm's first close, it *is* it.
    expect(result.window.hourly[0]![4]).toBe(daily[0]![4]);
    expect(result.window.entryPrice).toBe(daily[0]![4]);
  });

  it("ends both arms at the same instant", () => {
    const daily = SNAPSHOT.series.day.slice(-30);
    const result = alignWindow(daily, SNAPSHOT.series.hour);

    expect(result.kind).toBe("aligned");
    if (result.kind !== "aligned") return;

    const dailyEnd = daily[daily.length - 1]![0] + DAY;
    const hourlyEnd = result.window.hourly[result.window.hourly.length - 1]![0] + HOUR;

    expect(result.window.endsAt).toBe(dailyEnd);
    expect(hourlyEnd).toBe(dailyEnd);
  });

  it("opens the hourly arm at the instant the daily arm first closes", () => {
    const daily = SNAPSHOT.series.day.slice(-30);
    const result = alignWindow(daily, SNAPSHOT.series.hour);

    expect(result.kind).toBe("aligned");
    if (result.kind !== "aligned") return;

    // The daily window's first candle closes at its label plus a day; the hourly
    // arm starts at the last hourly bucket of that day.
    expect(result.window.openedAt).toBe(daily[0]![0] + DAY - HOUR);
    expect(result.window.hourly[0]![0]).toBe(result.window.openedAt);
  });

  it("gives the hourly arm 24 closes per day after the entry, and not 24N", () => {
    // The 23-hour difference is a property of the question, not a defect: the
    // position did not exist during the first day of the daily window.
    const daily = SNAPSHOT.series.day.slice(-30);
    const result = alignWindow(daily, SNAPSHOT.series.hour);

    expect(result.kind).toBe("aligned");
    if (result.kind !== "aligned") return;

    expect(result.window.hourly.length).toBe((daily.length - 1) * 24 + 1);
  });

  it("refuses a pool with no hourly series", () => {
    const result = alignWindow([candle(0, 1), candle(DAY, 1)], undefined);

    expect(result).toEqual({ kind: "unavailable", reason: "no-hourly-series" });
  });

  it("refuses an empty hourly series rather than treating it as present", () => {
    // An empty series and an unrecorded one mean different things to a reader,
    // and neither can be compared against.
    const result = alignWindow([candle(0, 1), candle(DAY, 1)], []);

    expect(result).toEqual({ kind: "unavailable", reason: "no-hourly-series" });
  });

  it("refuses a window too short to define a position", () => {
    const result = alignWindow([candle(0, 1)], [candle(82_800, 1)]);

    expect(result).toEqual({ kind: "unavailable", reason: "window-too-short" });
  });

  it("refuses an hourly series that begins after the entry", () => {
    const daily = [candle(0, 1), candle(DAY, 1)];
    const late = [candle(5 * DAY, 1)];

    expect(alignWindow(daily, late)).toEqual({
      kind: "unavailable",
      reason: "hourly-starts-after-entry",
    });
  });

  it("refuses an hourly series that stops before the window ends", () => {
    // A series that stops early measures a shorter window. Comparing it would
    // credit the hourly resolution with a difference that is missing data.
    const daily = [candle(0, 1), candle(DAY, 1)];
    const short = [candle(82_800, 1), candle(86_400, 1)];

    expect(alignWindow(daily, short)).toEqual({
      kind: "unavailable",
      reason: "hourly-ends-before-window",
    });
  });

  it("refuses when the two series disagree about the entry price", () => {
    // The confound this module exists to remove, caught rather than reported.
    // A tolerance would let a 4.96% misalignment through as if it were aligned.
    const daily = [candle(0, 100), candle(DAY, 100)];
    const hourly = Array.from({ length: 25 }, (_, index) => candle(82_800 + index * HOUR, 99.5));

    expect(alignWindow(daily, hourly)).toEqual({
      kind: "unavailable",
      reason: "entry-price-disagrees",
    });
  });

  it("accepts an arm of exactly the minimum length", () => {
    // The floor is 24 hourly closes. Two daily candles give 25, so this passes and
    // pins the boundary rather than leaving it implied.
    const daily = [candle(0, 1), candle(DAY, 1)];
    const hourly = Array.from({ length: 25 }, (_, index) => candle(82_800 + index * HOUR, 1));
    const result = alignWindow(daily, hourly);

    expect(result.kind).toBe("aligned");
    if (result.kind !== "aligned") return;
    expect(result.window.hourly.length).toBe(25);
  });
});
