import { describe, it, expect } from "vitest";

import { parseRoute } from "../../../app/src/routes.js";

/**
 * The hash, read into a screen.
 *
 * Two claims live here. An unknown hash must land somewhere useful rather than on a
 * blank page, and a screen whose state is its query must receive that query intact —
 * including a query that is empty, because the nav links to `#/stability` with nothing
 * after it.
 */

describe("the empty hash", () => {
  it("lands on the pool picker, which is the only screen that needs no arguments", () => {
    expect(parseRoute("")).toEqual({ name: "pools" });
  });

  it("accepts a bare hash and a bare slash", () => {
    expect(parseRoute("#")).toEqual({ name: "pools" });
    expect(parseRoute("#/")).toEqual({ name: "pools" });
  });
});

describe("the named screens", () => {
  it("reads the pool out of the size route", () => {
    expect(parseRoute("#/size?pool=abc123")).toEqual({ name: "size", pool: "abc123" });
  });

  it("reports no pool rather than an empty string when the size route names none", () => {
    // `null` is a state the configurator handles; `""` would be a pool address that
    // failed to load.
    expect(parseRoute("#/size")).toEqual({ name: "size", pool: null });
  });

  it("carries the whole query for each screen whose state is its query", () => {
    const query = "pool=abc&date=2026-12-02&size=1000&width=10&lookback=90&fee=0.0025&costs=1";

    expect(parseRoute(`#/result?${query}`)).toEqual({ name: "result", query });
    expect(parseRoute(`#/stability?${query}`)).toEqual({ name: "stability", query });
    expect(parseRoute(`#/rolling?${query}`)).toEqual({ name: "rolling", query });
  });

  it("keeps an empty query empty, because the nav links to the bare route", () => {
    expect(parseRoute("#/stability")).toEqual({ name: "stability", query: "" });
    expect(parseRoute("#/rolling")).toEqual({ name: "rolling", query: "" });
  });

  it("reads the two placeholder screens", () => {
    expect(parseRoute("#/methodology")).toEqual({ name: "methodology" });
    expect(parseRoute("#/judge-lab")).toEqual({ name: "judge-lab" });
  });
});

describe("an unknown hash", () => {
  it("falls back to the picker instead of rendering nothing", () => {
    // A stale bookmark, a typo, or a link from a version with a screen this one does
    // not have should all land somewhere useful.
    expect(parseRoute("#/nope")).toEqual({ name: "pools" });
    expect(parseRoute("#/stability/extra")).toEqual({ name: "pools" });
  });

  it("is not confused by a query on an unknown route", () => {
    expect(parseRoute("#/nope?pool=abc")).toEqual({ name: "pools" });
  });
});
