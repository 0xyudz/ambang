import { describe, it, expect } from "vitest";

import { areaOf, parseRoute } from "../../../app/src/routes.js";

/**
 * The hash, read into a screen and into the area that owns it.
 *
 * Three claims live here. An unknown hash must land somewhere useful rather than on a
 * blank page; a screen whose state is its query must receive that query intact —
 * including a query that is empty, because the nav links to `#/stability` with nothing
 * after it; and the header's four areas must agree with the switch, because a nav that
 * marks the wrong area is worse than a nav that marks none.
 */

describe("the empty hash", () => {
  it("lands on Discover, which is the only screen that needs no arguments", () => {
    expect(parseRoute("")).toEqual({ name: "discover" });
  });

  it("accepts a bare hash and a bare slash", () => {
    expect(parseRoute("#")).toEqual({ name: "discover" });
    expect(parseRoute("#/")).toEqual({ name: "discover" });
  });

  it("still accepts #/pools, so a bookmark from the old build lands on Discover", () => {
    // `#/pools` was the catalogue route before Discover replaced it. Keeping the alias
    // is what stops an old link from silently becoming a 404-shaped fallback, and eight
    // existing links inside the app still point at it.
    expect(parseRoute("#/pools")).toEqual({ name: "discover" });
  });
});

describe("the four area landing pages", () => {
  it("reads each one as itself", () => {
    expect(parseRoute("#/discover")).toEqual({ name: "discover" });
    expect(parseRoute("#/planner")).toEqual({ name: "planner" });
    expect(parseRoute("#/research")).toEqual({ name: "research" });
  });

  it("reads Intelligence as a query route, because it takes the selected pool", () => {
    // Intelligence used to be a bare landing page with no arguments, which meant it could
    // not say which pool it was about: it fell back to whichever file was newest. The brief
    // requires it to receive the selected pool from Planner, so its state travels in the
    // query like the three position screens.
    expect(parseRoute("#/intelligence")).toEqual({ name: "intelligence", query: "" });
    expect(parseRoute("#/intelligence?pool=abc123")).toEqual({
      name: "intelligence",
      query: "pool=abc123",
    });
  });
});

describe("a pool's own page", () => {
  it("reads the address out of the second path segment", () => {
    expect(parseRoute("#/pool/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv")).toEqual({
      name: "pool",
      pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    });
  });

  it("decodes a percent-encoded address rather than carrying the escape", () => {
    expect(parseRoute("#/pool/abc%2F123")).toEqual({ name: "pool", pool: "abc/123" });
  });

  it("falls back to Discover when the address is missing", () => {
    expect(parseRoute("#/pool")).toEqual({ name: "discover" });
    expect(parseRoute("#/pool/")).toEqual({ name: "discover" });
  });

  it("falls back to Discover rather than throwing on a malformed escape", () => {
    // `decodeURIComponent("%")` throws. A link a reader pasted badly must not take the
    // screen down, and there is no other screen that could show a broken address.
    expect(parseRoute("#/pool/%")).toEqual({ name: "discover" });
  });

  it("falls back to Discover when a third segment is present", () => {
    expect(parseRoute("#/pool/abc/extra")).toEqual({ name: "discover" });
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

  it("keeps an empty query empty, because the landing pages link to the bare route", () => {
    expect(parseRoute("#/result")).toEqual({ name: "result", query: "" });
    expect(parseRoute("#/stability")).toEqual({ name: "stability", query: "" });
    expect(parseRoute("#/rolling")).toEqual({ name: "rolling", query: "" });
  });

  it("reads the two reference screens", () => {
    expect(parseRoute("#/methodology")).toEqual({ name: "methodology" });
    expect(parseRoute("#/judge-lab")).toEqual({ name: "judge-lab" });
  });
});

describe("an unknown hash", () => {
  it("falls back to Discover instead of rendering nothing", () => {
    // A stale bookmark, a typo, or a link from a version with a screen this one does
    // not have should all land somewhere useful.
    expect(parseRoute("#/nope")).toEqual({ name: "discover" });
    expect(parseRoute("#/stability/extra")).toEqual({ name: "discover" });
  });

  it("is not confused by a query on an unknown route", () => {
    expect(parseRoute("#/nope?pool=abc")).toEqual({ name: "discover" });
  });
});

describe("the area a screen belongs to", () => {
  it("puts every screen of an area inside it", () => {
    expect(areaOf("discover")).toBe("discover");
    expect(areaOf("pool")).toBe("discover");
    expect(areaOf("planner")).toBe("planner");
    expect(areaOf("size")).toBe("planner");
    expect(areaOf("result")).toBe("planner");
    expect(areaOf("intelligence")).toBe("intelligence");
    expect(areaOf("stability")).toBe("intelligence");
    expect(areaOf("rolling")).toBe("intelligence");
    expect(areaOf("research")).toBe("research");
  });

  it("puts the reference screens in no area, so the nav marks nothing", () => {
    // Methodology and the judge lab are how a reader checks the work, not places to
    // work. Marking a neighbour would tell the reader they are somewhere they are not.
    expect(areaOf("methodology")).toBeNull();
    expect(areaOf("judge-lab")).toBeNull();
  });

  it("returns null for a name that is not a route rather than guessing an area", () => {
    expect(areaOf("pools")).toBeNull();
    expect(areaOf("")).toBeNull();
    expect(areaOf("Stability")).toBeNull();
  });

  it("maps the route the parser produced, so the nav cannot disagree with the switch", () => {
    // The two functions are asserted together because the header calls one with the
    // other's output. A route that parsed but mapped to no area would leave the reader
    // on a screen with nothing marked.
    for (const hash of ["#/discover", "#/planner", "#/intelligence", "#/research"]) {
      expect(areaOf(parseRoute(hash).name)).not.toBeNull();
    }
  });
});
