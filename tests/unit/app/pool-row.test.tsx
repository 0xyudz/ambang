import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { PoolRow } from "../../../app/src/pages/pool-picker/PoolRow.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";

/**
 * The row is where the product's honesty rule becomes visible: a value the data
 * does not contain must render `—` with the reason, never `0` and never a guess.
 *
 * `renderToStaticMarkup` is enough here. There is no state and no effect in the
 * row, so a browser, a DOM and a testing library would add nothing but weight.
 * The assertions read the markup the user would actually get.
 */

const ENTRY: SnapshotIndexEntry = {
  pool: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  name: "SOL / USDC",
  dex: "raydium-clmm",
  date: "2026-12-02",
  canonicalHash: "sha256:cf75",
  candles: 216,
  firstTs: 1_777_507_200,
  lastTs: 1_796_083_200,
};

function snapshot(overrides: {
  feeTier?: Snapshot["pool"]["feeTier"];
  dex?: string | null;
  poolCreatedAt?: string | null;
  reserveInUsd?: string;
  day?: Snapshot["series"]["day"];
}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: ENTRY.pool,
      name: ENTRY.name,
      dex: overrides.dex === undefined ? "raydium-clmm" : overrides.dex,
      type: "clmm",
      reserveInUsd: overrides.reserveInUsd ?? "5586527.3295",
      poolCreatedAt:
        overrides.poolCreatedAt === undefined ? "2026-05-01T00:00:00Z" : overrides.poolCreatedAt,
      feeTier: overrides.feeTier ?? null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: {
      day: overrides.day ?? [[1_777_507_200, 82.8, 84.3, 82.1, 82.8, 10_597_522.05]],
    },
    canonicalHash: "sha256:cf75",
  };
}

function render(entry: SnapshotIndexEntry, snap: Snapshot | null): string {
  return renderToStaticMarkup(<PoolRow entry={entry} snapshot={snap} />);
}

describe("PoolRow", () => {
  it("links a selectable pool to the configurator with the pool in the query", () => {
    const html = render(ENTRY, snapshot({}));

    expect(html).toContain(`href="#/size?pool=${ENTRY.pool}"`);
    expect(html).not.toContain("aria-disabled");
  });

  it("shows the DEX label and the history depth from the index", () => {
    const html = render(ENTRY, snapshot({}));

    expect(html).toContain("Raydium CLMM");
    expect(html).toContain("216 days");
    expect(html).toContain("History");
  });

  it("renders TVL from reserveInUsd", () => {
    expect(render(ENTRY, snapshot({ reserveInUsd: "5586527.3295" }))).toContain("$5.6 M");
  });

  it("always names the fee tier's source in parentheses", () => {
    const html = render(ENTRY, snapshot({ feeTier: { value: 0.003, source: "dex-default" } }));

    expect(html).toContain("0.30%");
    expect(html).toContain("(a typical tier for this venue)");
    expect(html).not.toContain("DEX default");
  });

  it("says the fee came from the API when it did", () => {
    const html = render(ENTRY, snapshot({ feeTier: { value: 0.0005, source: "api" } }));

    expect(html).toContain("(from the API)");
  });

  it("pre-fills a venue-typical tier when the snapshot recorded none", () => {
    // The tracked Raydium snapshot has `feeTier: null` frozen inside its hash.
    // The row must still show a starting point, resolved at read time from the
    // same config table the snapshot builder used, and it must say it is typical
    // rather than claiming this pool charges it.
    const html = render(ENTRY, snapshot({ feeTier: null }));
    const feeSegment = html.split("Fee tier")[1] ?? "";

    expect(feeSegment).toContain("0.25%");
    expect(feeSegment).toContain("(a typical tier for this venue)");
    // The dash must not appear where the fee belongs. Asserted on the fee segment
    // only: the transaction count is legitimately a dash.
    expect(feeSegment.split("History")[0]).not.toContain("\u2014");
  });

  it("renders a missing fee tier as a dash with a reason, never as 0%", () => {
    // PancakeSwap v3 publishes seventeen tiers and this pool's is pair-specific,
    // so no typical tier is recorded for the venue. `null` is the honest answer,
    // and it must reach the screen as a dash that says so.
    const html = render(
      ENTRY,
      snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" }),
    );

    expect(html).toContain("—");
    expect(html).toContain("No fee tier from the API");
    expect(html).not.toContain("0.00%");
  });

  it("renders the transaction count as a dash, because no snapshot stores it", () => {
    const html = render(ENTRY, snapshot({}));

    expect(html).toContain("The transaction count is not stored in the snapshot.");
    expect(html).toContain("Transactions");
  });

  it("renders a missing pool age as a dash with a reason", () => {
    const html = render(ENTRY, snapshot({ poolCreatedAt: null }));

    expect(html).toContain("Pool age is not available from the API.");
  });

  it("renders the whole row as dashes before its snapshot arrives", () => {
    const html = render(ENTRY, null);

    expect(html).toContain("Snapshot not loaded yet.");
    // The row still shows what the index knows, so the user is not left blank.
    expect(html).toContain("216 days");
  });

  it("marks a pool with under 30 days of history and refuses to link it", () => {
    const html = render({ ...ENTRY, candles: 18 }, snapshot({}));

    expect(html).toContain("aria-disabled");
    expect(html).toContain("short history");
    expect(html).not.toContain("href=");
    expect(html).toContain("History is only 18 days");
  });

  it("keeps exactly 30 days selectable, since the threshold is a minimum", () => {
    const html = render({ ...ENTRY, candles: 30 }, snapshot({}));

    expect(html).not.toContain("aria-disabled");
    expect(html).toContain("href=");
  });

  it("labels the volume as the last stored day, not as a live figure", () => {
    const html = render(ENTRY, snapshot({}));

    expect(html).toContain("Volume of the last day stored in the snapshot");
  });

  it("renders an empty series volume as a dash with a reason", () => {
    const html = render(ENTRY, snapshot({ day: [] }));

    expect(html).toContain("The snapshot has no candle.");
  });

  it("keeps the pool's name as the label whether or not a logo has loaded", () => {
    // `PoolLogos` renders nothing until the record arrives. The row's identity must not
    // depend on artwork, so the name is still the label and no image is in the markup.
    const html = render(ENTRY, snapshot({}));

    expect(html).toContain("SOL / USDC");
    expect(html).not.toContain("<img");
  });
});
