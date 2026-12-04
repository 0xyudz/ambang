import { describe, expect, it } from "vitest";

import {
  VENUE_LINK_DISCLOSURE,
  VENUE_LINK_HEADING,
  noRoutingLine,
  rangePrefillLine,
  venueLinkLine,
  venueLinkLines,
} from "../../../core/format/venue-link-copy.js";

/**
 * The venue-link panel's sentences.
 *
 * ## The claim this file protects
 *
 * The panel carries the pool and **not** the range, and it has to say so. The
 * brief asked for both; only one is possible, and a panel that implied the range
 * travelled in the URL would send a reader to a page that opens at the venue's own
 * default while believing it holds their bounds. That is the quiet failure the
 * disclosure exists to prevent, so the disclosure is asserted rather than trusted.
 *
 * ## Why the "not a route" line is asserted too
 *
 * The product's out-of-scope list says no routing and no signing. A link out is
 * adjacent to both, so the line that distinguishes them is load-bearing.
 */

const POOL = {
  name: "SOL / USDC",
  address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  dex: "raydium-clmm",
};

const BOUNDS = { lower: 65.139, upper: 79.462 };

const LINK = {
  kind: "link",
  url: "https://raydium.io/clmm/create-position/?pool_id=3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
} as const;

describe("VENUE_LINK_HEADING", () => {
  it("names the pool as the subject, never the range", () => {
    // The one-question contract: this panel is a handoff, not a verdict.
    expect(VENUE_LINK_HEADING).toBe("Open this pool on its venue");
  });
});

describe("VENUE_LINK_DISCLOSURE", () => {
  it("says the link carries the address only", () => {
    expect(VENUE_LINK_DISCLOSURE).toContain("carries the pool address only");
  });

  it("states that no venue accepts a range in its URL", () => {
    // The measurement behind the refusal, named in the panel rather than only in
    // the methodology page: a reader who clicks has already left.
    expect(VENUE_LINK_DISCLOSURE).toContain("no venue accepts a range in its URL");
    expect(VENUE_LINK_DISCLOSURE).toContain("Orca, Raydium and Meteora");
  });

  it("says the bounds have to be typed in", () => {
    expect(VENUE_LINK_DISCLOSURE).toContain("typed in");
  });

  it("says Ambang does not route or sign", () => {
    expect(VENUE_LINK_DISCLOSURE).toContain("does not route, sign or move anything");
  });
});

describe("venueLinkLine", () => {
  it("prints the URL and says it opens in a new tab", () => {
    const line = venueLinkLine(LINK);

    expect(line).toContain(LINK.url);
    expect(line).toContain("opens in a new tab");
  });

  it("explains each refusal rather than printing a blank", () => {
    const reasons = ["no-dex", "unverified-venue", "bad-address"] as const;
    const lines = reasons.map((reason) => venueLinkLine({ kind: "unavailable", reason }));

    expect(new Set(lines).size).toBe(3);
    for (const line of lines) expect(line).toContain("Not offered:");
  });

  it("explains that an unverified venue is refused on purpose", () => {
    // Without this clause a reader assumes a bug rather than a decision.
    expect(venueLinkLine({ kind: "unavailable", reason: "unverified-venue" })).toContain(
      "might 404 is worse than no link",
    );
  });
});

describe("rangePrefillLine", () => {
  it("prints both bounds", () => {
    const line = rangePrefillLine(BOUNDS);

    expect(line).toContain("$65.14");
    expect(line).toContain("$79.46");
  });

  it("says the range is not carried in the link", () => {
    // The half of E1 the data does not support. A reader who is not told will
    // assume their range followed them.
    expect(rangePrefillLine(BOUNDS)).toContain("not carried in the link");
  });

  it("tells the reader the venue opens at its own default", () => {
    expect(rangePrefillLine(BOUNDS)).toContain("opens at its own default");
  });

  it("uses the verb 'type', not 'confirm'", () => {
    // "Confirm" would imply the values are already there.
    const line = rangePrefillLine(BOUNDS);

    expect(line).toContain("type these in");
    expect(line).not.toContain("confirm");
  });
});

describe("noRoutingLine", () => {
  it("says the link is not a route", () => {
    const line = noRoutingLine();

    expect(line).toContain("not a route");
    expect(line).toContain("builds no transaction");
    expect(line).toContain("signs nothing");
    expect(line).toContain("holds no key");
  });
});

describe("venueLinkLines", () => {
  it("names the pool first, so the reader can confirm the venue opened it", () => {
    // The venue could open a similarly named pool. Printing the address is what
    // makes the handoff checkable.
    const lines = venueLinkLines(POOL, LINK, BOUNDS);

    expect(lines[0]).toContain("SOL / USDC");
    expect(lines[0]).toContain(POOL.address);
  });

  it("returns four lines in reading order", () => {
    const lines = venueLinkLines(POOL, LINK, BOUNDS);

    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Pool");
    expect(lines[1]).toContain("Link");
    expect(lines[2]).toContain("Range");
    expect(lines[3]).toContain("Note");
  });

  it("still prints the range when no link could be offered", () => {
    // The reader can open the venue themselves. The bounds are useful either way.
    const lines = venueLinkLines(
      POOL,
      { kind: "unavailable", reason: "unverified-venue" },
      BOUNDS,
    );

    expect(lines.join("\n")).toContain("$65.14");
  });
});
