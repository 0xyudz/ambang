import { describe, expect, it } from "vitest";

import {
  candleCountLabel,
  candleUnit,
  closeCountLabel,
  windowSpanLabel,
} from "../../../core/format/window-span.js";

/**
 * The unit is the whole point: a 720-candle hourly window must never render as
 * "720 days", and a 90-candle daily window must never render as "90 hours".
 *
 * Every case below is one of the two mistakes the old labels made.
 */

describe("candleUnit", () => {
  it("names the interval when it was measured", () => {
    expect(candleUnit("day")).toBe("day");
    expect(candleUnit("hour")).toBe("hour");
  });

  it("falls back to a unit that is true at any resolution", () => {
    // `null` means the series was too short to measure, not that it was daily.
    expect(candleUnit(null)).toBe("candle");
  });
});

describe("candleCountLabel", () => {
  it("counts closes, not time", () => {
    // 720 hourly closes is the sample size. Saying "30" would understate it.
    expect(candleCountLabel(720, "hour")).toBe("720 hours");
  });

  it("pluralises a single close", () => {
    expect(candleCountLabel(1, "hour")).toBe("1 hour");
    expect(candleCountLabel(1, "day")).toBe("1 day");
  });

  it("separates thousands so a big count cannot be misread as days", () => {
    expect(candleCountLabel(1000, "hour")).toBe("1,000 hours");
  });

  it("names candles when the interval is unknown", () => {
    expect(candleCountLabel(1, null)).toBe("1 candle");
    expect(candleCountLabel(4, null)).toBe("4 candles");
  });
});

describe("closeCountLabel", () => {
  it("names the sample size with the interval as an adjective", () => {
    expect(closeCountLabel(90, "day")).toBe("90 daily closes");
    expect(closeCountLabel(720, "hour")).toBe("720 hourly closes");
  });

  it("does not build the adjective with a suffix, which would produce 'dayly'", () => {
    expect(closeCountLabel(2, "day")).not.toContain("dayly");
  });

  it("pluralises a single close", () => {
    expect(closeCountLabel(1, "day")).toBe("1 daily close");
  });

  it("falls back to a bare count when the interval is unknown", () => {
    expect(closeCountLabel(4, null)).toBe("4 closes");
    expect(closeCountLabel(1, null)).toBe("1 close");
  });
});

describe("windowSpanLabel", () => {
  it("reports the time an hourly window covers, not its candle count", () => {
    // The original bug in one assertion: 720 hourly candles is 30 days.
    expect(windowSpanLabel(720, "hour")).toBe("30 days");
  });

  it("agrees with the candle count on a daily series", () => {
    expect(windowSpanLabel(90, "day")).toBe("90 days");
  });

  it("keeps a fractional span fractional rather than rounding it up", () => {
    // 42 hourly candles is 1.75 days; calling it 2 would overstate exposure.
    expect(windowSpanLabel(42, "hour")).toBe("1.75 days");
  });

  it("uses the singular for a one-day span", () => {
    expect(windowSpanLabel(24, "hour")).toBe("1 day");
  });

  it("renders a sub-day hourly span in hours, where the number is readable", () => {
    // `0.63 days` is correct and unreadable. Fifteen hours says the same thing.
    expect(windowSpanLabel(15, "hour")).toBe("15 hours");
    expect(windowSpanLabel(1, "hour")).toBe("1 hour");
  });

  it("falls back to a candle count when the interval is unknown", () => {
    expect(windowSpanLabel(3, null)).toBe("3 candles");
  });
});
