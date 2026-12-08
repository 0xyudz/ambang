import { describe, it, expect } from "vitest";

import {
  ORIGIN_DETAIL,
  ORIGIN_LABEL,
  isObserved,
  mayClaimLive,
} from "../../../core/market/origin.js";
import type { DataOrigin } from "../../../core/types/market-data.js";

const ORIGINS: readonly DataOrigin[] = ["live", "cached-live", "committed-snapshot", "derived"];

describe("only a live origin may claim to be live", () => {
  it("permits the word for a live reading", () => {
    expect(mayClaimLive("live")).toBe(true);
  });

  it("refuses it for cached live data, which is real but not now", () => {
    expect(mayClaimLive("cached-live")).toBe(false);
  });

  it("refuses it for a committed snapshot", () => {
    expect(mayClaimLive("committed-snapshot")).toBe(false);
  });

  it("refuses it for a derived calculation", () => {
    expect(mayClaimLive("derived")).toBe(false);
  });
});

describe("the origin labels are fixed", () => {
  it("labels every origin, so a new one cannot fall through to a default", () => {
    for (const origin of ORIGINS) {
      expect(ORIGIN_LABEL[origin].length).toBeGreaterThan(0);
    }
  });

  it("never labels a non-live origin with the bare word Live", () => {
    for (const origin of ORIGINS) {
      if (origin === "live") continue;
      expect(ORIGIN_LABEL[origin]).not.toBe("Live");
    }
  });

  it("explains every origin in one sentence", () => {
    for (const origin of ORIGINS) {
      expect(ORIGIN_DETAIL[origin].length).toBeGreaterThan(20);
    }
  });

  it("says a committed snapshot is not a live reading", () => {
    expect(ORIGIN_DETAIL["committed-snapshot"]).toContain("not a live reading");
  });

  it("says cached data's moment is not now", () => {
    expect(ORIGIN_DETAIL["cached-live"]).toContain("not now");
  });
});

describe("which origins are observations", () => {
  it("counts live, cached-live and committed-snapshot", () => {
    expect(isObserved("live")).toBe(true);
    expect(isObserved("cached-live")).toBe(true);
    expect(isObserved("committed-snapshot")).toBe(true);
  });

  it("does not count derived, because arithmetic is not an observation", () => {
    expect(isObserved("derived")).toBe(false);
  });
});
