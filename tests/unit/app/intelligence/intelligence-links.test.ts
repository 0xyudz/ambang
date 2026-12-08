import { describe, it, expect } from "vitest";

import {
  intelligenceHref,
  intelligencePositionHref,
} from "../../../../app/src/pages/intelligence/intelligence-links.js";
import { parseIntelligenceQuery } from "../../../../app/src/pages/intelligence/intelligence-query.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The ways into Intelligence, read back through the page's own parser.
 *
 * ## Why the position link is tested as a round trip
 *
 * The writer and the reader have to agree on seven keys. A string comparison would pass while
 * both sides agreed on the wrong shape — which is exactly the defect this area found in the old
 * `#/stability?pool=…` door. Reading the href back through `parseIntelligenceQuery` is the only
 * assertion that fails when the door and the screen disagree.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

const PARAMS: SimParams = {
  size: 1000,
  widthPct: 10,
  lookbackDays: 90,
  model: "clmm",
  includeCosts: true,
  gasUsd: 0.02,
  swappedFraction: 0.5,
  feeTier: 0.0025,
};

/** The query part of a hash href, which is what a parser reads. */
function queryOf(href: string): string {
  const index = href.indexOf("?");
  return index === -1 ? "" : href.slice(index + 1);
}

describe("the Intelligence links", () => {
  it("points at the bare page when no pool is named", () => {
    expect(intelligenceHref(null)).toBe("#/intelligence");
  });

  it("carries the pool and encodes it", () => {
    expect(intelligenceHref("abc/123")).toBe("#/intelligence?pool=abc%2F123");
  });

  it("carries a whole position that the page reads back unchanged", () => {
    const href = intelligencePositionHref({ pool: POOL, date: DATE, params: PARAMS });
    const parsed = parseIntelligenceQuery(queryOf(href));

    expect(parsed.pool).toBe(POOL);
    expect(parsed.problem).toBeNull();
    if (parsed.request === null) throw new Error("expected a position");
    expect(parsed.request.date).toBe(DATE);
    expect(parsed.request.values.widthPct).toBe(PARAMS.widthPct);
    expect(parsed.request.values.lookbackDays).toBe(PARAMS.lookbackDays);
    expect(parsed.request.values.feeTier).toBe(PARAMS.feeTier);
  });
});
