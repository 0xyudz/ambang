import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ConfiguratorScreen } from "../../../../app/src/pages/configurator/ConfiguratorScreen.js";
import type { SnapshotLoad } from "../../../../app/src/pages/position/useSnapshotLookup.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The Size screen, rendered from a load that already resolved.
 *
 * ## What this pins
 *
 * `#/size` is the second of five nav items, and it used to render "Pick a pool
 * first on the Find Pool screen." — an empty state on a screen the user had just
 * asked for, while `#/stability` and `#/rolling` opened real numbers from the same
 * click. `catalogue-lookup.test.ts` proves the fallback is *chosen*; this file
 * proves the screen renders a form from it.
 *
 * The rule and the render are separate claims on purpose. A page test that stubbed
 * `fetch` would only ever see the loading state, because `renderToStaticMarkup`
 * does not re-render after an effect settles — so the assertion would pass while
 * the real screen stayed empty, which is the exact failure being fixed.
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

function render(load: SnapshotLoad): string {
  return renderToStaticMarkup(<ConfiguratorScreen load={load} />);
}

describe("the Size screen after the snapshot loads", () => {
  it("renders the form instead of the empty state the nav used to produce", () => {
    const html = render({ status: "ready", snapshot: SNAPSHOT, ref: { pool: POOL, date: DATE } });

    expect(html).not.toContain("Pick a pool first");
    expect(html).toContain("Size the position");
    expect(html).toContain("Position size (USD)");
    expect(html).toContain("Run simulation");
  });

  it("names the pool and the snapshot date it opened, so the fallback is visible", () => {
    // A fallback that does not say which file it chose is a guess the user cannot
    // see. This header is what makes opening the newest snapshot honest.
    const html = render({ status: "ready", snapshot: SNAPSHOT, ref: { pool: POOL, date: DATE } });

    expect(html).toContain("SOL / USDC");
    expect(html).toContain("raydium-clmm");
    expect(html).toContain(DATE);
  });

  it("carries the resolved date into the run link, not a re-derived one", () => {
    // The loader resolves the day in UTC. Re-deriving it from `fetchedAt` with
    // `slice(0, 10)` agrees only while the stored timestamp ends in `Z`.
    const html = render({ status: "ready", snapshot: SNAPSHOT, ref: { pool: POOL, date: DATE } });

    expect(html).toContain(`date=${DATE}`);
    expect(html).toContain(`pool=${POOL}`);
  });

  it("uses the loader's date even when `fetchedAt` implies a different one", () => {
    // An offset timestamp is the case the old `slice(0, 10)` got wrong: the day it
    // produced was the local one, not the UTC day the file is named after.
    const offset: Snapshot = { ...SNAPSHOT, fetchedAt: "2026-12-03T02:00:00+07:00" };
    const html = render({ status: "ready", snapshot: offset, ref: { pool: POOL, date: DATE } });

    expect(html).toContain(`date=${DATE}`);
    expect(html).not.toContain("date=2026-12-03");
  });
});

describe("the Size screen while it cannot load", () => {
  it("says what is happening rather than rendering an empty shell", () => {
    expect(render({ status: "loading" })).toContain("Loading the snapshot");
  });

  it("names the reason and offers Discover when the file cannot be read", () => {
    const html = render({ status: "error", message: "Snapshot pool-a/2026-12-02 is not available." });

    expect(html).toContain("Snapshot pool-a/2026-12-02 is not available.");
    expect(html).toContain("#/discover");
  });
});
