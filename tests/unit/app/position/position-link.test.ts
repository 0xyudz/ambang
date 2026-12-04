import { describe, it, expect } from "vitest";

import {
  parsePositionQuery,
  positionHref,
} from "../../../../app/src/pages/position/position-link.js";
import { parseResultQuery, resultQuery } from "../../../../app/src/pages/result/result-params.js";
import type { SimParams } from "../../../../core/types/sim-params.js";

/**
 * The link reader three screens share.
 *
 * `#/result`, `#/stability` and `#/rolling` all ask the same engine the same question
 * with the same seven parameters, so all three carry the same keys in the same
 * units. Three parsers would be three opinions about what is legal, and the
 * difference would surface only on a hand-edited link. These tests pin the one
 * behaviour this module adds — a blank query is a legitimate entry, not a bad link —
 * and the round trip that makes a link reproduce a run.
 */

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

const REQUEST = {
  pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  date: "2026-12-02",
  params: PARAMS,
};

describe("a blank query", () => {
  it("is a legitimate entry, because the nav links to it with nothing after it", () => {
    // A reader arriving from the nav has not chosen a position; the page falls back
    // to the newest snapshot and the product's default position.
    expect(parsePositionQuery("")).toEqual({ ok: true, request: null });
  });

  it("treats whitespace as blank, so a trailing newline in a pasted link still works", () => {
    expect(parsePositionQuery("   ")).toEqual({ ok: true, request: null });
  });
});

describe("a query that names a position", () => {
  it("reads back exactly what `resultQuery` wrote", () => {
    const parsed = parsePositionQuery(resultQuery(REQUEST));

    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.request?.pool).toBe(REQUEST.pool);
    expect(parsed.request?.date).toBe(REQUEST.date);
    expect(parsed.request?.includeCosts).toBe(true);
    expect(parsed.request?.values).toEqual({
      size: 1000,
      widthPct: 10,
      lookbackDays: 90,
      feeTier: 0.0025,
    });
  });

  it("keeps the fee as a fraction, with no factor-of-100 round trip", () => {
    // `fee=0.0025` is the unit `SimParams` holds. Reading it as a percent would
    // divide again and run the engine on a 0.0025% fee, which is a different pool.
    const parsed = parsePositionQuery(resultQuery(REQUEST));

    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.request?.values.feeTier).toBe(0.0025);
  });

  it("survives an awkward fee tier exactly, because there is no percent conversion", () => {
    // 0.0007 does not round-trip through `* 100 / 100` in floating point.
    const parsed = parsePositionQuery(resultQuery({ ...REQUEST, params: { ...PARAMS, feeTier: 0.0007 } }));

    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.request?.values.feeTier).toBe(0.0007);
  });

  it("refuses a link that names a pool but no date, because the date is evidence", () => {
    const parsed = parsePositionQuery("pool=abc&size=1000&width=10&lookback=90&fee=0.0025&costs=1");

    expect(parsed.ok).toBe(false);
    if (parsed.ok) throw new Error("expected a refusal");
    expect(parsed.reason).toContain("pool and a snapshot date");
  });

  it("refuses a link with a missing costs flag rather than assuming costs are included", () => {
    // `costsIncluded` is the one flag the card must never guess: it changes what the
    // net figure means.
    const parsed = parsePositionQuery("pool=abc&date=2026-12-02&size=1000&width=10&lookback=90&fee=0.0025");

    expect(parsed.ok).toBe(false);
  });
});

describe("positionHref", () => {
  it("prefixes the result query with the route it was asked for", () => {
    expect(positionHref("stability", REQUEST)).toBe(`#/stability?${resultQuery(REQUEST)}`);
    expect(positionHref("rolling", REQUEST)).toBe(`#/rolling?${resultQuery(REQUEST)}`);
  });

  it("produces a link the shared reader can read back", () => {
    // The writer and the reader have to agree; a rename on one side would produce a
    // page that says the parameter is missing.
    const href = positionHref("stability", REQUEST);
    const parsed = parsePositionQuery(href.slice(href.indexOf("?") + 1));

    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.request?.pool).toBe(REQUEST.pool);
  });

  it("agrees with the result page's own writer, so all three screens carry one query", () => {
    expect(positionHref("rolling", REQUEST)).toContain(`?${resultQuery(REQUEST)}`);
    expect(parseResultQuery(resultQuery(REQUEST)).ok).toBe(true);
  });
});
