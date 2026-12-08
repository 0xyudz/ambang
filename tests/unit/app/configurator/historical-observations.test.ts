import { describe, it, expect } from "vitest";

import { historicalObservations } from "../../../../app/src/pages/configurator/historical-observations.js";
import type { Observation } from "../../../../app/src/pages/configurator/historical-observations.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * What the committed candles say about the window a configuration describes.
 *
 * ## Why this is the most consequential pure module in the configure step
 *
 * These five facts are what a reader uses to choose a width, and they are computed before
 * the engine runs. If one of them disagreed with the result card — the in-range share most
 * of all — the configure step would promise a number the result then contradicted, which
 * is the worst bug this screen could have. So the share is *passed in* from `widthContext`
 * and never recomputed here, and this file proves the pass-through rather than the maths.
 *
 * ## Why the absences matter as much as the values
 *
 * A window with no candles, a lookback longer than the history, and a width the engine
 * refuses are three different absences with three different fixes. Each must carry the
 * sentence that says which, because a reader who sees a bare dash cannot tell a thin
 * snapshot from a bad width.
 */

/** `[timestamp, open, high, low, close, volumeUsd]` — high is index 2, low is index 3. */
function candle(index: number, prices: { open: number; high: number; low: number; close: number }): Candle {
  return [
    1_777_507_200 + index * 86_400,
    prices.open,
    prices.high,
    prices.low,
    prices.close,
    1_000_000,
  ] as unknown as Candle;
}

function series(count: number, price = 100): readonly Candle[] {
  return Array.from({ length: count }, (_, index) =>
    candle(index, { open: price, high: price * 1.05, low: price * 0.95, close: price }),
  );
}

function factOf(items: readonly Observation[], id: string): Observation {
  const item = items.find((candidate) => candidate.id === id);
  if (item === undefined) throw new Error(`no observation ${id}`);
  return item;
}

function isMissing(item: Observation): boolean {
  return typeof item.value !== "string";
}

function reasonOf(item: Observation): string {
  if (typeof item.value === "string") throw new Error(`${item.id} is not missing`);
  return item.value.reason;
}

describe("historicalObservations: the five facts", () => {
  const items = historicalObservations({
    candles: series(120),
    lookbackDays: 90,
    inRange: { fractionInRange: 0.8, days: 90 },
  });

  it("reports window, entry, last close, envelope and in-range share, in that order", () => {
    expect(items.map((item) => item.id)).toEqual(["span", "entry", "spot", "envelope", "in-range"]);
  });

  it("gives every fact a label and a note", () => {
    for (const item of items) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.note.length).toBeGreaterThan(10);
    }
  });

  it("names the window as the last N closes, not the whole snapshot", () => {
    const span = factOf(items, "span");

    expect(isMissing(span)).toBe(false);
    expect(String(span.value)).toContain("90");
  });

  it("reads the entry price from the first close of the window, not the series", () => {
    // 120 candles, 90-day window: the entry is candle 30, whose close is 100. A reader
    // who got candle 0 would be centring the range on a price 30 days earlier.
    const entry = factOf(items, "entry");

    expect(String(entry.value)).toBe("$100.00");
    expect(entry.note).toContain("first close of the window");
  });

  it("reads the last close from the newest candle, and says it is not a live quote", () => {
    const spot = factOf(items, "spot");

    expect(String(spot.value)).toBe("$100.00");
    expect(spot.note).toContain("not a live quote");
  });

  it("reports the window's own low and high, using the right candle slots", () => {
    // High is index 2 and low is index 3. Swapping them would produce a range that looks
    // plausible and is wrong in both directions.
    const envelope = factOf(items, "envelope");

    expect(String(envelope.value)).toBe("$95.00 – $105.00");
  });

  it("takes the in-range share from the caller rather than recomputing it", () => {
    const share = factOf(items, "in-range");

    expect(String(share.value)).toBe("80% of 90 days");
    expect(share.note).toContain("Approximated from daily highs and lows");
  });

  it("rounds the share to whole percent, which is the precision the data supports", () => {
    const rounded = historicalObservations({
      candles: series(120),
      lookbackDays: 90,
      inRange: { fractionInRange: 0.8349, days: 90 },
    });

    expect(String(factOf(rounded, "in-range").value)).toBe("83% of 90 days");
  });
});

describe("historicalObservations: a lookback the snapshot cannot fill", () => {
  const items = historicalObservations({
    candles: series(30),
    lookbackDays: 90,
    inRange: null,
  });

  it("states how many closes the snapshot holds, rather than a zero-day window", () => {
    expect(reasonOf(factOf(items, "span"))).toContain("30 daily closes");
  });

  it("gives every price fact the same reason, because there is no window", () => {
    for (const id of ["entry", "spot", "envelope"]) {
      expect(isMissing(factOf(items, id))).toBe(true);
    }
  });

  it("says the in-range share could not be computed", () => {
    expect(reasonOf(factOf(items, "in-range"))).toContain("cannot be computed");
  });

  it("never renders a price of zero for a missing window", () => {
    for (const item of items) {
      if (typeof item.value === "string") expect(item.value).not.toContain("$0.00");
    }
  });
});

describe("historicalObservations: a snapshot with no candles at all", () => {
  const items = historicalObservations({ candles: [], lookbackDays: 90, inRange: null });

  it("reports zero closes rather than an empty value", () => {
    expect(reasonOf(factOf(items, "span"))).toContain("0 daily closes");
  });

  it("still returns five facts, so the list does not collapse", () => {
    expect(items).toHaveLength(5);
  });
});

describe("historicalObservations: a zero-day lookback", () => {
  it("is refused rather than silently read as the whole series", () => {
    // `slice(length - 0)` is the entire array, so a naive implementation would report a
    // 120-day window for a request of zero days.
    const items = historicalObservations({ candles: series(120), lookbackDays: 0, inRange: null });

    expect(isMissing(factOf(items, "span"))).toBe(true);
  });

  it("is refused for a fractional lookback, which no candle count can satisfy", () => {
    const items = historicalObservations({
      candles: series(120),
      lookbackDays: 30.5,
      inRange: null,
    });

    expect(isMissing(factOf(items, "span"))).toBe(true);
  });
});

describe("historicalObservations: the envelope over a long series", () => {
  it("loops rather than spreading into Math.min, so a large snapshot cannot throw", () => {
    // `Math.min(...array)` throws `RangeError` past the engine's argument limit, which
    // would be a crash on the biggest snapshot rather than on the smallest.
    const big = Array.from({ length: 50_000 }, (_, index) =>
      candle(index, { open: 100, high: 100 + index, low: 100 - index, close: 100 }),
    );

    expect(() =>
      historicalObservations({ candles: big, lookbackDays: 50_000, inRange: null }),
    ).not.toThrow();
  });

  it("finds the true extremes across every candle", () => {
    const items = historicalObservations({
      candles: [
        candle(0, { open: 100, high: 101, low: 99, close: 100 }),
        candle(1, { open: 100, high: 400, low: 20, close: 100 }),
      ],
      lookbackDays: 2,
      inRange: null,
    });

    expect(String(factOf(items, "envelope").value)).toBe("$20.00 – $400.00");
  });
});
