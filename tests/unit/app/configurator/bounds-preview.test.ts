import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import {
  LOOKBACK_PRESETS,
  MAX_SIMULATABLE_WIDTH_PCT,
  lookbackOptions,
  previewBounds,
  simulatableWidthBounds,
} from "../../../../app/src/pages/configurator/bounds-preview.js";
import { computeBounds } from "../../../../core/engine/range/bounds.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The preview is the one screen that can teach a user the wrong number, so these
 * tests are about agreement: the bounds it shows must be the bounds the engine
 * will use, on the real committed snapshot, at the real lookback.
 *
 * The fixture is the Raydium SOL/USDC snapshot, unmodified. No synthetic prices.
 */

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

describe("previewBounds agrees with the engine", () => {
  it("centres the range on the entry price of the window, not on spot", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    // The engine's entry price is candles[0].close of the sliced window.
    const window = CANDLES.slice(CANDLES.length - 90);
    expect(preview.entryPrice).toBe(window[0]![4]);
    expect(preview.bounds).toEqual(computeBounds(preview.entryPrice, 10));
  });

  it("reports spot as the last close in the whole series", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.spot).toBe(CANDLES[CANDLES.length - 1]![4]);
  });

  it("would produce different bounds if it were centred on spot, which is why it is not", () => {
    // The measured case: a spot-centred range would not contain the entry price,
    // so a preview that showed spot-centred bounds would contradict the result.
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const spotCentred = computeBounds(preview.spot, 10);
    expect(spotCentred).not.toEqual(preview.bounds);
    expect(preview.entryPrice).toBeGreaterThan(spotCentred.upper);
  });

  it("recomputes the offsets from the bounds rather than echoing the width", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    expect(preview.lowerOffsetPct).toBeCloseTo(-10, 10);
    expect(preview.upperOffsetPct).toBeCloseTo(10, 10);
  });

  it("returns the offset as the exact quotient of the bounds, not as the requested width", () => {
    // `toBe`, not `toBeCloseTo`. Echoing `-widthPct` gives exactly -10; deriving
    // it from the bounds gives -9.999999999999998, because that is what the
    // division actually produces. The contract says these are the *realised*
    // offsets so a mismatch with `computeBounds` is visible, and only an exact
    // comparison can tell the two implementations apart.
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    expect(preview.lowerOffsetPct).toBe((preview.bounds.lower / preview.entryPrice - 1) * 100);
    expect(preview.upperOffsetPct).toBe((preview.bounds.upper / preview.entryPrice - 1) * 100);
    expect(preview.lowerOffsetPct).not.toBe(-10);
  });

  it("keeps the offsets symmetric at every width the engine accepts", () => {
    for (const width of [1, 5, 10, 25, 50, 99]) {
      const preview = previewBounds(CANDLES, width, 90);
      expect(preview.ok).toBe(true);
      if (!preview.ok) continue;

      expect(preview.lowerOffsetPct).toBeCloseTo(-width, 9);
      expect(preview.upperOffsetPct).toBeCloseTo(width, 9);
    }
  });

  it("reports the move from entry to spot with its sign", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    expect(preview.spotVsEntryPct).toBeCloseTo(
      (preview.spot / preview.entryPrice - 1) * 100,
      10,
    );
    // Raydium SOL/USDC fell over this window, so the sign is negative. Asserting
    // the direction keeps a flipped ratio from passing as a small number.
    expect(preview.spotVsEntryPct).toBeLessThan(0);
  });

  it("moves the bounds when the lookback moves, because the entry price moves", () => {
    const short = previewBounds(CANDLES, 10, 30);
    const long = previewBounds(CANDLES, 10, 180);

    expect(short.ok && long.ok).toBe(true);
    if (!short.ok || !long.ok) return;

    expect(short.entryPrice).not.toBe(long.entryPrice);
    expect(short.bounds).not.toEqual(long.bounds);
    expect(short.spot).toBe(long.spot);
  });
});

/**
 * The literal prices, not just the relationship between them.
 *
 * Every other test here compares the preview against `computeBounds`, so a bug
 * that corrupted the candle data on the way in would pass all of them: both
 * sides would be wrong together. This pins the two numbers a user actually sees
 * on the Raydium screen at the default settings, so a preview that rendered
 * `$1.00` — which it did once, from a stale hot-reload of the wrong module —
 * fails here instead of shipping.
 */
describe("previewBounds on the committed Raydium snapshot, at its real prices", () => {
  it("reads the entry close from the 90-day window, not a placeholder", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.entryPrice).toBe(104.12072280825339);
  });

  it("reads spot from the last candle of the whole series", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.spot).toBe(72.54385429203911);
  });

  it("renders the bounds a user would see at ±10%", () => {
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.bounds.lower).toBeCloseTo(93.70865052742805, 9);
    expect(preview.bounds.upper).toBeCloseTo(114.53279508907873, 9);
  });

  it("reports the entry 30% above spot, which is the real move over that window", () => {
    // The price fell from the window's first close to the series' last close. A
    // small magnitude here would mean the two indices had been swapped.
    const preview = previewBounds(CANDLES, 10, 90);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.spotVsEntryPct).toBeCloseTo(-30.327169908689168, 9);
  });
});

describe("previewBounds refuses rather than guessing", () => {
  it("reports an empty series as a reason", () => {
    const preview = previewBounds([], 10, 90);

    expect(preview.ok).toBe(false);
    if (preview.ok) return;
    expect(preview.reason).toContain("no candles");
  });

  it("names both numbers when the lookback exceeds the history", () => {
    const preview = previewBounds(CANDLES, 10, 900);

    expect(preview.ok).toBe(false);
    if (preview.ok) return;
    expect(preview.reason).toContain("900");
    expect(preview.reason).toContain(String(CANDLES.length));
  });

  it("refuses a width the engine cannot build a range from, instead of throwing", () => {
    // Regression for a real white screen. The configured clamp allows 100, the
    // slider offered it, and `computeBounds` throws on exactly 100 — so the
    // preview threw during render and unmounted the whole page. A reason keeps
    // the page mounted; the form's own clamp stops the value being offered at all.
    const preview = previewBounds(CANDLES, 100, 90);

    expect(preview.ok).toBe(false);
    if (preview.ok) return;
    expect(preview.reason).toContain("99%");
    expect(() => previewBounds(CANDLES, 100, 90)).not.toThrow();
  });

  it("still draws a range at the widest width the engine accepts", () => {
    const preview = previewBounds(CANDLES, 99, 90);

    expect(preview.ok).toBe(true);
  });

  it("refuses a zero lookback, which would slice an empty window", () => {
    // `slice(length - 0)` is `slice(length)`: an empty array. The naive code then
    // reads `window[0]` and throws on `undefined`, which is a crash where the
    // honest answer is a reason.
    const preview = previewBounds(CANDLES, 10, 0);

    expect(preview.ok).toBe(false);
  });

  it("refuses a fractional lookback instead of silently truncating it", () => {
    expect(previewBounds(CANDLES, 10, 30.5).ok).toBe(false);
  });

  it("accepts a one-day window, the shortest the data can describe", () => {
    const preview = previewBounds(CANDLES, 10, 1);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.entryPrice).toBe(CANDLES[CANDLES.length - 1]![4]);
  });
});

describe("simulatableWidthBounds", () => {
  it("caps the configured maximum at the widest width the engine accepts", () => {
    const config = { clamps: { widthPct: { min: 1, max: 100 } } } as Parameters<
      typeof simulatableWidthBounds
    >[0];

    expect(simulatableWidthBounds(config)).toEqual({ min: 1, max: 99 });
  });

  it("keeps a tighter configured maximum as it is", () => {
    const config = { clamps: { widthPct: { min: 2, max: 40 } } } as Parameters<
      typeof simulatableWidthBounds
    >[0];

    expect(simulatableWidthBounds(config)).toEqual({ min: 2, max: 40 });
  });

  it("matches what the engine actually accepts at its own maximum", () => {
    // The bound is only correct if `computeBounds` accepts it, so it is checked
    // against the engine rather than against a second constant.
    expect(() => computeBounds(100, MAX_SIMULATABLE_WIDTH_PCT)).not.toThrow();
    expect(() => computeBounds(100, MAX_SIMULATABLE_WIDTH_PCT + 1)).toThrow();
  });
});

describe("lookbackOptions", () => {
  it("offers the four presets in ascending order", () => {
    expect(LOOKBACK_PRESETS).toEqual([30, 90, 180, 365]);
    expect(lookbackOptions(500).map((option) => option.days)).toEqual([30, 90, 180, 365]);
  });

  it("enables every preset the snapshot can fill", () => {
    for (const option of lookbackOptions(500)) {
      expect(option.available).toBe(true);
      expect(option.reason).toBeNull();
    }
  });

  it("disables a preset longer than the history and states the depth", () => {
    const options = lookbackOptions(215);

    expect(options.find((option) => option.days === 180)!.available).toBe(true);
    const tooLong = options.find((option) => option.days === 365)!;
    expect(tooLong.available).toBe(false);
    expect(tooLong.reason).toBe("This snapshot holds 215 days.");
  });

  it("keeps a preset selectable when it exactly matches the history", () => {
    const options = lookbackOptions(30);

    expect(options.find((option) => option.days === 30)!.available).toBe(true);
    expect(options.find((option) => option.days === 90)!.available).toBe(false);
  });

  it("disables every preset for a series shorter than the smallest one", () => {
    expect(lookbackOptions(12).every((option) => !option.available)).toBe(true);
  });
});
