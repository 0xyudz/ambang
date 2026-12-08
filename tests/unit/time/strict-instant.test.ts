import { describe, it, expect } from "vitest";

import { isStrictInstant } from "../../../core/time/strict-instant.js";

/**
 * One timestamp format, parsed strictly.
 *
 * ## The defect these tests exist to pin
 *
 * `Date.parse("2026-02-30T00:00:00Z")` does not fail. It returns the instant for
 * March 2, so a record carrying an impossible date is silently treated as a real
 * observation two days later. For a freshness rule that is the worst kind of bug:
 * the evidence looks *newer* than it is, and nothing downstream notices.
 *
 * So the tests are mostly refusals. A parser that accepted everything would pass a
 * test that only checked the happy path.
 */

describe("accepts the one documented form", () => {
  it("accepts a whole-second instant", () => {
    expect(isStrictInstant("2026-12-03T00:00:00Z")).toBe(true);
  });

  it("accepts a fractional instant at one, two and three digits", () => {
    for (const value of [
      "2026-12-03T00:00:00.5Z",
      "2026-12-03T00:00:00.50Z",
      "2026-12-03T00:00:00.500Z",
    ]) {
      expect(isStrictInstant(value)).toBe(true);
    }
  });

  it("accepts the leap day of a leap year", () => {
    expect(isStrictInstant("2024-02-29T12:34:56Z")).toBe(true);
  });

  it("accepts the last second of the year", () => {
    expect(isStrictInstant("2026-12-31T23:59:59Z")).toBe(true);
  });
});

describe("refuses a date that does not exist", () => {
  it("refuses February 30, which Date.parse would roll into March", () => {
    // The headline case: `Date.parse` returns a real instant two days later.
    expect(isStrictInstant("2026-02-30T00:00:00Z")).toBe(false);
  });

  it("refuses February 29 in a non-leap year", () => {
    expect(isStrictInstant("2026-02-29T00:00:00Z")).toBe(false);
  });

  it("refuses month 13 and month 0", () => {
    expect(isStrictInstant("2026-13-01T00:00:00Z")).toBe(false);
    expect(isStrictInstant("2026-00-01T00:00:00Z")).toBe(false);
  });

  it("refuses day 0", () => {
    expect(isStrictInstant("2026-12-00T00:00:00Z")).toBe(false);
  });

  it("refuses hour 24, which Date.UTC rolls to the next day", () => {
    expect(isStrictInstant("2026-12-03T24:00:00Z")).toBe(false);
  });

  it("refuses minute 60 and second 60", () => {
    expect(isStrictInstant("2026-12-03T00:60:00Z")).toBe(false);
    expect(isStrictInstant("2026-12-03T00:00:60Z")).toBe(false);
  });
});

describe("refuses a form it did not define", () => {
  it("refuses a date with no time", () => {
    expect(isStrictInstant("2026-12-03")).toBe(false);
  });

  it("refuses a numeric offset, so there is one zone and one spelling", () => {
    expect(isStrictInstant("2026-12-03T00:00:00+02:00")).toBe(false);
    expect(isStrictInstant("2026-12-03T00:00:00-05:00")).toBe(false);
  });

  it("refuses a lowercase zone marker", () => {
    expect(isStrictInstant("2026-12-03T00:00:00z")).toBe(false);
  });

  it("refuses a space instead of the T separator", () => {
    expect(isStrictInstant("2026-12-03 00:00:00Z")).toBe(false);
  });

  it("refuses a time with no seconds", () => {
    expect(isStrictInstant("2026-12-03T00:00Z")).toBe(false);
  });

  it("refuses more than three fractional digits", () => {
    expect(isStrictInstant("2026-12-03T00:00:00.5000Z")).toBe(false);
  });

  it("refuses a trailing character", () => {
    expect(isStrictInstant("2026-12-03T00:00:00Z ")).toBe(false);
    expect(isStrictInstant(" 2026-12-03T00:00:00Z")).toBe(false);
  });
});

describe("refuses values that are not strings at all", () => {
  it("refuses null, undefined, numbers and objects", () => {
    for (const value of [null, undefined, 1, 0, true, {}, [], new Date()]) {
      expect(isStrictInstant(value)).toBe(false);
    }
  });

  it("refuses the empty string", () => {
    expect(isStrictInstant("")).toBe(false);
  });
});
