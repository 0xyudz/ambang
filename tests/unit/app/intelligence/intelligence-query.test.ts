import { describe, it, expect } from "vitest";

import { parseIntelligenceQuery } from "../../../../app/src/pages/intelligence/intelligence-query.js";
import { resultQuery } from "../../../../app/src/pages/result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The Intelligence link: a pool, optionally with a whole position.
 *
 * ## Why the pool-only link is the important case
 *
 * Discover and the pool page both emit `#/intelligence?pool=…`, and Planner emits the same. That
 * link used to be refused by the analysis screens because they read a position, which requires
 * seven keys. Intelligence must accept it as a locator — "this pool, on its newest snapshot" —
 * so a reader arriving from a pool lands on a real page rather than on a sentence about a
 * malformed link.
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

const POSITION_QUERY = resultQuery({ pool: POOL, date: DATE, params: PARAMS });

describe("the Intelligence query", () => {
  it("means the newest snapshot when the link names nothing", () => {
    expect(parseIntelligenceQuery("")).toEqual({ pool: null, request: null, problem: null });
  });

  it("accepts a pool with no date as a locator", () => {
    const parsed = parseIntelligenceQuery(`pool=${POOL}`);

    expect(parsed.pool).toBe(POOL);
    expect(parsed.request).toBeNull();
    expect(parsed.problem).toBeNull();
  });

  it("treats an empty date the same as no date", () => {
    const parsed = parseIntelligenceQuery(`pool=${POOL}&date=`);

    expect(parsed.pool).toBe(POOL);
    expect(parsed.problem).toBeNull();
  });

  it("decodes a percent-encoded pool address", () => {
    expect(parseIntelligenceQuery("pool=abc%2F123").pool).toBe("abc/123");
  });

  it("reads a whole position, so the analysis doors open on the reader's width", () => {
    const parsed = parseIntelligenceQuery(POSITION_QUERY);

    expect(parsed.problem).toBeNull();
    if (parsed.request === null) throw new Error("expected a position");
    expect(parsed.request.pool).toBe(POOL);
    expect(parsed.request.date).toBe(DATE);
    expect(parsed.request.values.widthPct).toBe(PARAMS.widthPct);
    expect(parsed.request.values.size).toBe(PARAMS.size);
  });

  it("keeps the pool but reports a malformed position", () => {
    // A link that names a pool and a date is claiming a position. If one key is wrong the
    // doors must not silently open on a different position, but the pool is still known, so
    // the page still renders.
    const parsed = parseIntelligenceQuery(`pool=${POOL}&date=${DATE}`);

    expect(parsed.pool).toBe(POOL);
    expect(parsed.request).toBeNull();
    expect(parsed.problem).toContain("Size screen");
  });
});
