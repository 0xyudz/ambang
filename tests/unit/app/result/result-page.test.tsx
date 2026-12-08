import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ResultScreen } from "../../../../app/src/pages/result/ResultScreen.js";
import { parsePositionQuery } from "../../../../app/src/pages/position/position-link.js";
import type { SnapshotLoad } from "../../../../app/src/pages/position/useSnapshotLookup.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The Result screen, rendered from a load that already resolved.
 *
 * ## What this pins
 *
 * `#/result` from the main navigation used to render "This link does not name a pool
 * and a snapshot date" — a refusal about a link the user never wrote, on a screen
 * they reached by clicking a menu item. `#/stability` and `#/rolling` rendered real
 * numbers from the same click.
 *
 * The fix has two halves and this file is the second: `parsePositionQuery` must
 * treat a blank query as "names no position" rather than as a bad link, and this
 * screen must render from that state instead of refusing. A test of the parser alone
 * would pass while the screen stayed broken.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: POOL,
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "5586527.3295",
    poolCreatedAt: "2026-05-01T00:00:00Z",
    feeTier: null,
  },
  fetchedAt: `${DATE}T16:11:45.877Z`,
  provenance: [],
  series: {
    day: Array.from({ length: 120 }, (_, index) => [
      1_777_507_200 + index * 86_400,
      82.8,
      84.3,
      82.1,
      82.8,
      10_597_522.05,
    ]) as unknown as Snapshot["series"]["day"],
  },
  canonicalHash: "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc",
};

const READY: SnapshotLoad = {
  status: "ready",
  snapshot: SNAPSHOT,
  ref: { pool: POOL, date: DATE },
};

function render(load: SnapshotLoad, query = ""): string {
  return renderToStaticMarkup(<ResultScreen parsed={parsePositionQuery(query)} load={load} />);
}

describe("the Result screen opened from the nav", () => {
  it("does not refuse a bare route, because a bare route is the nav's own href", () => {
    const html = render(READY);

    expect(html).not.toContain("does not name a pool");
    expect(html).not.toContain("role=\"alert\"");
  });

  it("renders the result screen rather than an empty section", () => {
    // The run itself is a hook and is still computing on a static render, so the
    // claim available here is that the page got past the refusal and into the run.
    const html = render(READY);

    expect(html).toContain("Simulation result");
    expect(html).toContain("Computing");
  });

  it("renders the same screen a link that names a position renders", () => {
    const query =
      `pool=${POOL}&date=${DATE}&size=1000&width=10&lookback=90&fee=0.0025&costs=1`;

    expect(render(READY)).toBe(render(READY, query));
  });
});

describe("a link that names something unusable", () => {
  it("is still refused, with a reason that names the query key", () => {
    // "Names nothing" and "names something broken" are different states. Only the
    // second is a refusal, and the fallback must not swallow it.
    const html = render(READY, `pool=${POOL}&size=1000&width=10&lookback=90&fee=0.0025&costs=1`);

    expect(html).toContain("does not name a pool and a snapshot date");
    expect(html).toContain("role=\"alert\"");
  });

  it("offers Discover as the way out", () => {
    expect(render(READY, "pool=&date=")).toContain("#/discover");
  });
});

describe("the Result screen when the snapshot cannot be used", () => {
  it("reports a missing file instead of rendering a card of zeros", () => {
    const html = render({ status: "error", message: "Snapshot pool-a/2026-12-02 is not available." });

    expect(html).toContain("Snapshot pool-a/2026-12-02 is not available.");
    expect(html).toContain("role=\"alert\"");
  });

  it("refuses to invent a fee tier for a venue with none configured", () => {
    // PancakeSwap has no `dexDefaults` entry and its snapshot records `feeTier: null`,
    // so there is no honest position to run. The page says so instead of assuming a
    // zero-fee pool.
    const pancake: Snapshot = {
      ...SNAPSHOT,
      pool: { ...SNAPSHOT.pool, dex: "pancakeswap-v3-solana" },
    };

    const html = render({ status: "ready", snapshot: pancake, ref: { pool: POOL, date: DATE } });

    expect(html).toContain("no known fee tier");
  });
});
