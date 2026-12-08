import { describe, it, expect } from "vitest";

import { exactRow, poolPageSource } from "../../../app/src/pages/discover/pool-source.js";
import { LIVE_ADDRESS } from "./live-record-fixture.js";
import type { DiscoverRow } from "../../../app/src/pages/discover/discover-rows.js";

/**
 * Which page a pool address gets, and which row may answer for it.
 *
 * Two failures are being prevented. A live address must not be resolved against a
 * row that merely looks similar — a committed snapshot belongs to the address it
 * was recorded under, not to a near miss. And the live page must not be chosen
 * before the catalogue has loaded, because until then "not in the catalogue" is
 * not yet known.
 */

function row(pool: string): DiscoverRow {
  return {
    entry: {
      pool,
      name: "SOL / USDC",
      dex: "orca",
      date: "2026-12-01",
      canonicalHash: "hash",
      candles: 10,
      firstTs: 1,
      lastTs: 2,
    },
    snapshot: null,
    symbols: [],
    capability: { state: "data-unavailable", reason: "no snapshot", rule: null },
    coverage: { hourly: false, basis: false, exit: false },
  };
}

describe("poolPageSource", () => {
  it("waits while the catalogue is loading", () => {
    expect(poolPageSource("loading", false)).toBe("pending");
  });

  it("does not switch to live when the catalogue failed", () => {
    expect(poolPageSource("error", false)).toBe("pending");
  });

  it("uses the committed page when the row exists", () => {
    expect(poolPageSource("ready", true)).toBe("catalogue");
  });

  it("uses the live page for an address the catalogue does not name", () => {
    expect(poolPageSource("ready", false)).toBe("live");
    expect(poolPageSource("empty", false)).toBe("live");
  });
});

describe("exactRow", () => {
  it("returns the row recorded under exactly this address", () => {
    expect(exactRow([row(LIVE_ADDRESS)], LIVE_ADDRESS)?.entry.pool).toBe(LIVE_ADDRESS);
  });

  it("refuses a near match rather than substituting another pool's snapshot", () => {
    const near = `${LIVE_ADDRESS.slice(0, -1)}X`;

    expect(exactRow([row(near)], LIVE_ADDRESS)).toBeNull();
    expect(exactRow([row(LIVE_ADDRESS.toUpperCase())], LIVE_ADDRESS)).toBeNull();
  });

  it("returns null for an empty catalogue", () => {
    expect(exactRow([], LIVE_ADDRESS)).toBeNull();
  });
});
