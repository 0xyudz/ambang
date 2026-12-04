import { describe, expect, it } from "vitest";

import { spanDays, spanHours, wholeDays, candleSeconds } from "../../../core/engine/interval.js";

describe("spanHours", () => {
  it("counts one hour per candle for an hourly series", () => {
    expect(spanHours(720, "hour")).toBe(720);
  });

  it("counts a full day per candle for a daily series", () => {
    expect(spanHours(30, "day")).toBe(720);
  });

  it("returns zero for an empty window rather than throwing", () => {
    expect(spanHours(0, "hour")).toBe(0);
  });

  it("rejects a negative count", () => {
    expect(() => spanHours(-1, "day")).toThrow(RangeError);
  });

  it("rejects a non-finite count", () => {
    expect(() => spanHours(Number.NaN, "day")).toThrow(RangeError);
  });
});

describe("spanDays", () => {
  it("gives a fractional span rather than rounding it up", () => {
    // 42 hourly candles is 1.75 days. Rounding to 2 would overstate the window.
    expect(spanDays(42, "hour")).toBeCloseTo(1.75, 10);
  });

  it("agrees with the candle count on a daily series", () => {
    expect(spanDays(216, "day")).toBe(216);
  });

  it("treats the same hour span identically whatever the interval", () => {
    expect(spanDays(720, "hour")).toBe(spanDays(30, "day"));
  });
});

describe("wholeDays", () => {
  it("floors a fractional span", () => {
    expect(wholeDays(42, "hour")).toBe(1);
  });

  it("does not round a span of 1.9 days up to 2", () => {
    expect(wholeDays(46, "hour")).toBe(1);
  });

  it("keeps an exact multiple exact", () => {
    expect(wholeDays(720, "hour")).toBe(30);
  });

  it("returns zero for an empty window", () => {
    expect(wholeDays(0, "hour")).toBe(0);
  });
});

describe("candleSeconds", () => {
  it("is a whole day for a daily candle", () => {
    expect(candleSeconds("day")).toBe(86_400);
  });

  it("is an hour for an hourly candle", () => {
    expect(candleSeconds("hour")).toBe(3_600);
  });

  it("is what makes a close instant derivable from a bucket label", () => {
    // The alignment in `align-window.ts` depends on exactly this: a candle's
    // timestamp is the start of its bucket, so its close is one candle later.
    expect(candleSeconds("day")).toBe(candleSeconds("hour") * 24);
  });
});
