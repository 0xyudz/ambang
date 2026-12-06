import { describe, expect, it } from "vitest";

import { dayAfter, isOnUtcDay } from "../../../../core/engine/tape/tape-window.js";

/**
 * The UTC day a tape covers, and the filter that enforces it.
 *
 * ## The two measured facts these tests pin
 *
 * 1. `from === to` is **rejected**: `HTTP 400 "Invalid range: from must be earlier
 *    than to."` So a one-day tape must ask for `from = date, to = date + 1`, and
 *    `dayAfter` is not a convenience.
 * 2. `to` is inclusive **to the exact timestamp**. Querying Orca for
 *    `2026-12-03..2026-12-04` returned 21 rows stamped `2026-12-04T00:00:00Z` on
 *    page one alone — $22,507.64 of the next day's volume, inside a file labelled
 *    2026-12-03.
 *
 * Together those make the timestamp filter mandatory rather than a belt-and-braces
 * extra: the request cannot exclude the boundary, so something else has to.
 */

describe("dayAfter", () => {
  it("returns the next calendar day, which is what the endpoint requires", () => {
    expect(dayAfter("2026-12-03")).toBe("2026-12-04");
  });

  it("crosses a month boundary", () => {
    expect(dayAfter("2026-12-31")).toBe("2027-01-01");
  });

  it("crosses a leap day", () => {
    // 2028 is a leap year, so February has 29 days.
    expect(dayAfter("2028-02-28")).toBe("2028-02-29");
    expect(dayAfter("2028-02-29")).toBe("2028-03-01");
  });

  it("throws on a date that is not YYYY-MM-DD", () => {
    // A silent `NaN` here would build `Invalid Date` and the API would reject it,
    // naming the endpoint rather than the caller's argument.
    for (const bad of ["3-12-2026", "2026/12/03", "2026-12-03T00:00:00Z", "", "  "]) {
      expect(() => dayAfter(bad), bad).toThrow(RangeError);
    }
  });

  it("throws on a day that does not exist rather than rolling over", () => {
    // `Date.parse` normalises 2026-02-30 to March 2nd. Silently accepting that would
    // record a tape for a day that never happened.
    expect(() => dayAfter("2026-02-30")).toThrow(/not a real calendar day/);
    expect(() => dayAfter("2026-13-01")).toThrow(RangeError);
  });
});

describe("isOnUtcDay", () => {
  it("accepts a timestamp inside the day", () => {
    expect(isOnUtcDay("2026-12-03T00:00:00Z", "2026-12-03")).toBe(true);
    expect(isOnUtcDay("2026-12-03T23:59:59Z", "2026-12-03")).toBe(true);
  });

  it("rejects the first instant of the next day, which the request returns", () => {
    // The measured boundary row: 21 of them on page one of the Orca request.
    expect(isOnUtcDay("2026-12-04T00:00:00Z", "2026-12-03")).toBe(false);
  });

  it("rejects a row from the day before", () => {
    expect(isOnUtcDay("2026-12-02T23:59:59Z", "2026-12-03")).toBe(false);
  });

  it("rejects a missing or short timestamp rather than assuming it belongs", () => {
    // An unreadable stamp is not evidence that the trade is on the day being
    // recorded, and admitting it would put an unknown trade into the histogram.
    expect(isOnUtcDay(null, "2026-12-03")).toBe(false);
    expect(isOnUtcDay(undefined, "2026-12-03")).toBe(false);
    expect(isOnUtcDay("", "2026-12-03")).toBe(false);
    expect(isOnUtcDay("2026-12", "2026-12-03")).toBe(false);
  });

  it("compares the date prefix only, so the time of day is irrelevant", () => {
    // The API returns a fixed-width ISO string whose first ten characters are the
    // UTC date. Parsing it into a Date would reintroduce a timezone decision into a
    // comparison that has none.
    expect(isOnUtcDay("2026-12-03T12:34:56.789Z", "2026-12-03")).toBe(true);
  });
});
