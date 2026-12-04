import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  HOURLY_SERIES_ROW_CAP,
  maxResolutionWindowDays,
  resolutionWindow,
} from "../../../../core/engine/resolution/window-limit.js";
import type { AmbangConfig } from "../../../../core/types/config.js";

/**
 * The ceiling on a Resolution Gap window, and why a longer request is shortened.
 *
 * ## The two ceilings, measured
 *
 * `lookbackDays` counts **candles** and is clamped to `[7, 730]`. An `N`-day
 * window needs `24N - 23` hourly candles, so a 41-day window asks for 984 and
 * throws `ClampError: lookbackDays must be within [7, 730], got 984`. Separately,
 * `ohlcv/hour?limit=1000` returns exactly 1000 rows for all three tracked pools —
 * 41.7 days — with no second page.
 *
 * The clamp binds first, at 31 days. The tests below pin that number against the
 * real config rather than a copy of it, so raising the clamp moves the limit.
 *
 * ## Why the window is cut instead of refused
 *
 * The product's default position is a 90-day window, so a refusal made the panel
 * say "not measured" on the page every reader arrives at first. The window is
 * therefore cut to the ceiling and flagged, and the panel prints the span it
 * compared so a shorter window is visible rather than implied.
 */

const CONFIG = JSON.parse(
  readFileSync(new URL("../../../../config/config.json", import.meta.url), "utf8"),
) as AmbangConfig;

describe("maxResolutionWindowDays", () => {
  it("derives 31 days from the real clamp and the real row cap", () => {
    // 24 * 31 - 23 = 721 <= 730, and 24 * 32 - 23 = 745 > 730.
    expect(maxResolutionWindowDays(CONFIG)).toBe(31);
  });

  it("is bounded by the API row cap as well as by the clamp", () => {
    // A config that allowed 1000 candles would still not reach 42 days, because
    // the API has no page two.
    const permissive: AmbangConfig = {
      ...CONFIG,
      clamps: { ...CONFIG.clamps, lookbackDays: { min: 7, max: 10_000 } },
    };

    expect(maxResolutionWindowDays(permissive)).toBe(Math.floor(HOURLY_SERIES_ROW_CAP / 24));
  });

  it("moves when the clamp moves, so the two cannot drift apart", () => {
    const tighter: AmbangConfig = {
      ...CONFIG,
      clamps: { ...CONFIG.clamps, lookbackDays: { min: 7, max: 100 } },
    };

    // 24 * 5 - 23 = 97 <= 100, and 24 * 6 - 23 = 121 > 100.
    expect(maxResolutionWindowDays(tighter)).toBe(5);
  });
});

describe("resolutionWindow", () => {
  it("accepts a window at the ceiling without flagging it", () => {
    expect(resolutionWindow(31, CONFIG)).toEqual({
      kind: "ok",
      days: 31,
      requestedDays: 31,
      shortened: false,
    });
  });

  it("cuts a window past the ceiling and reports what was asked for", () => {
    // The product's default 90-day window lands here on every visit, which is the
    // whole reason this is a cut rather than a refusal.
    expect(resolutionWindow(90, CONFIG)).toEqual({
      kind: "ok",
      days: 31,
      requestedDays: 90,
      shortened: true,
    });
  });

  it("keeps the requested span, so the copy can name the difference", () => {
    // `requestedDays` is what lets the panel say "shorter than the card above".
    // Without it the sentence would have no number to compare against.
    const window = resolutionWindow(365, CONFIG);

    expect(window.kind === "ok" && window.requestedDays).toBe(365);
  });

  it("accepts the product's own default window", () => {
    expect(resolutionWindow(30, CONFIG)).toEqual({
      kind: "ok",
      days: 30,
      requestedDays: 30,
      shortened: false,
    });
  });

  it("refuses a one-day window, which cannot hold an hourly comparison", () => {
    expect(resolutionWindow(1, CONFIG)).toEqual({
      kind: "unavailable",
      reason: "window-too-short",
    });
  });

  it("refuses a fractional window rather than rounding it", () => {
    // A fractional day is not a window the card can be shown, and rounding it
    // would silently answer a different question.
    expect(resolutionWindow(30.5, CONFIG)).toEqual({
      kind: "unavailable",
      reason: "window-too-short",
    });
  });

  it("refuses a zero or negative window", () => {
    expect(resolutionWindow(0, CONFIG)).toEqual({ kind: "unavailable", reason: "window-too-short" });
    expect(resolutionWindow(-5, CONFIG)).toEqual({ kind: "unavailable", reason: "window-too-short" });
  });

  it("refuses rather than cutting when the ceiling itself is under two days", () => {
    // Only reachable with a hand-edited config, and an hourly arm of one close is
    // not a comparison. Refusing is the honest answer to a broken ceiling.
    const broken: AmbangConfig = {
      ...CONFIG,
      clamps: { ...CONFIG.clamps, lookbackDays: { min: 7, max: 24 } },
    };

    expect(resolutionWindow(90, broken)).toEqual({
      kind: "unavailable",
      reason: "window-too-short",
    });
  });
});
