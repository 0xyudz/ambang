import { describe, it, expect } from "vitest";

import {
  DEFAULT_FRESH_FOR_MS,
  classifyFreshness,
} from "../../../core/market/freshness.js";

const AT = "2026-12-07T12:00:00Z";

/** One minute later, so the arithmetic in each case is obvious from the name. */
function plus(minutes: number): string {
  const base = Date.parse(AT);
  return new Date(base + minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

describe("a reading inside the window is fresh", () => {
  it("reports fresh with the measured age", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: plus(1) });

    expect(freshness.status).toBe("fresh");
    expect(freshness.ageMs).toBe(60_000);
    expect(freshness.reason).toBeNull();
  });

  it("treats a zero age as fresh, not unknown", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: AT });

    expect(freshness.status).toBe("fresh");
    expect(freshness.ageMs).toBe(0);
  });

  it("accepts exactly the window boundary", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: plus(5) });

    expect(freshness.status).toBe("fresh");
    expect(freshness.ageMs).toBe(DEFAULT_FRESH_FOR_MS);
  });
});

describe("a reading outside the window is stale", () => {
  it("reports stale with a reason naming the window", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: plus(6) });

    expect(freshness.status).toBe("stale");
    expect(freshness.ageMs).toBe(360_000);
    expect(freshness.reason).toContain("freshness window");
  });

  it("honours a caller-supplied window", () => {
    const freshness = classifyFreshness({
      retrievedAt: AT,
      now: plus(2),
      freshForMs: 60_000,
    });

    expect(freshness.status).toBe("stale");
  });

  it("describes a long age in hours rather than a large millisecond count", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: plus(180) });

    expect(freshness.reason).toContain("3 h");
  });
});

describe("an unmeasurable age is unknown, never stale", () => {
  it("reports unknown for a malformed retrievedAt", () => {
    const freshness = classifyFreshness({ retrievedAt: "not-a-date", now: AT });

    expect(freshness.status).toBe("unknown");
    expect(freshness.ageMs).toBeNull();
    expect(freshness.reason).toContain("retrieved-at");
  });

  it("rejects an impossible calendar date instead of rolling it forward", () => {
    // `Date.parse("2026-02-30T00:00:00Z")` returns March 2. Accepting it would
    // report a corrupt record as two days younger than its text claims.
    const freshness = classifyFreshness({
      retrievedAt: "2026-02-30T00:00:00Z",
      now: "2026-03-02T00:00:00Z",
    });

    expect(freshness.status).toBe("unknown");
  });

  it("reports unknown for a malformed now", () => {
    const freshness = classifyFreshness({ retrievedAt: AT, now: "2026-12-07" });

    expect(freshness.status).toBe("unknown");
    expect(freshness.reason).toContain("now");
  });

  it("reports unknown when retrievedAt is in the future", () => {
    const freshness = classifyFreshness({ retrievedAt: plus(10), now: AT });

    expect(freshness.status).toBe("unknown");
    expect(freshness.ageMs).toBeNull();
    expect(freshness.reason).toContain("future");
  });

  it("never returns an age for an unknown status", () => {
    for (const input of [
      { retrievedAt: "x", now: AT },
      { retrievedAt: AT, now: "x" },
      { retrievedAt: plus(1), now: AT },
    ]) {
      expect(classifyFreshness(input).ageMs).toBeNull();
    }
  });
});
