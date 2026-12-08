import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { PoolCard } from "../../../app/src/pages/discover/PoolCard.js";
import type { DiscoverRow } from "../../../app/src/pages/discover/discover-rows.js";
import type { Capability } from "../../../app/src/state/capability.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";

/**
 * The card is where two honesty rules become visible at once.
 *
 * The first: a value the data does not contain must render `—` with the reason, never
 * `0` and never a guess. The second, which the old pool row did not have to make: a pool
 * Ambang cannot simulate must say so, must say the gap is Ambang's rather than the
 * pool's, and must not offer a link that would only reach a refusal.
 *
 * `renderToStaticMarkup` is enough here. There is no state and no effect in the card, so
 * a browser, a DOM and a testing library would add nothing but weight.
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
  hour?: Snapshot["series"]["hour"];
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
      ...(overrides.hour === undefined ? {} : { hour: overrides.hour }),
    },
    canonicalHash: "sha256:cf75",
  };
}

const RESEARCH: Capability = {
  state: "research-only",
  reason: "The registry is not committed (rule R01).",
  rule: "R01",
};

const AVAILABLE: Capability = {
  state: "simulation-available",
  reason: "The mechanism is identified and the engine has a model for it.",
  rule: null,
};

function row(overrides: {
  snap?: Snapshot | null;
  capability?: Capability;
  entry?: Partial<SnapshotIndexEntry>;
}): DiscoverRow {
  return {
    entry: { ...ENTRY, ...overrides.entry },
    snapshot: overrides.snap === undefined ? snapshot({}) : overrides.snap,
    symbols: ["SOL", "USDC"],
    capability: overrides.capability ?? RESEARCH,
    coverage: { hourly: false, basis: false, exit: true },
  };
}

function render(overrides: Parameters<typeof row>[0] = {}): string {
  return renderToStaticMarkup(<PoolCard row={row(overrides)} />);
}

describe("PoolCard: the capability state", () => {
  it("names the state and says the gap is Ambang's, not the pool's", () => {
    const html = render();

    expect(html).toContain("Research only");
    expect(html).toContain("not a verdict on the pool");
    expect(html).toContain("R01");
  });

  it("offers no Planner link when the pool is not simulatable", () => {
    const html = render();

    expect(html).not.toContain("#/size");
    expect(html).toContain("No simulation link");
  });

  it("offers the Planner link, with the pool in the query, once a classification granted it", () => {
    const html = render({ capability: AVAILABLE });

    expect(html).toContain("Simulation available");
    expect(html).toContain(`href="#/size?pool=${ENTRY.pool}"`);
    expect(html).toContain("Analyze in Planner");
  });

  it("states data-unavailable rather than research-only when there is no snapshot", () => {
    const html = render({
      snap: null,
      capability: {
        state: "data-unavailable",
        reason: "The index names a snapshot that could not be read.",
        rule: null,
      },
    });

    expect(html).toContain("Data unavailable");
    expect(html).toContain("No snapshot is committed for this pool");
    expect(html).not.toContain("#/size");
  });

  it("always links to the pool's own page, in every state", () => {
    for (const capability of [RESEARCH, AVAILABLE]) {
      expect(render({ capability })).toContain(`href="#/pool/${ENTRY.pool}"`);
    }
  });
});

describe("PoolCard: the figures", () => {
  it("shows the venue label and the history depth from the index", () => {
    const html = render();

    expect(html).toContain("Raydium CLMM");
    expect(html).toContain("216 days");
    expect(html).toContain("History");
  });

  it("renders TVL from reserveInUsd", () => {
    expect(render({ snap: snapshot({ reserveInUsd: "5586527.3295" }) })).toContain("$5.6 M");
  });

  it("always names the fee tier's source in parentheses", () => {
    const html = render({ snap: snapshot({ feeTier: { value: 0.003, source: "dex-default" } }) });

    expect(html).toContain("0.30%");
    expect(html).toContain("(a typical tier for this venue)");
    expect(html).not.toContain("DEX default");
  });

  it("says the fee came from the API when it did", () => {
    const html = render({ snap: snapshot({ feeTier: { value: 0.0005, source: "api" } }) });

    expect(html).toContain("(from the API)");
  });

  it("pre-fills a venue-typical tier when the snapshot recorded none", () => {
    // The tracked Raydium snapshot has `feeTier: null` frozen inside its hash. The card
    // must still show a starting point, resolved at read time from the same config table
    // the snapshot builder used, and it must say it is typical rather than claiming this
    // pool charges it.
    const html = render({ snap: snapshot({ feeTier: null }) });
    const feeSegment = html.split("Fee tier")[1] ?? "";

    expect(feeSegment).toContain("0.25%");
    expect(feeSegment).toContain("(a typical tier for this venue)");
    // The dash must not appear where the fee belongs, asserted on the fee segment only:
    // the pool age and volume have their own legitimate reasons to be absent.
    expect(feeSegment.split("History")[0]).not.toContain("\u2014");
  });

  it("renders a missing fee tier as a dash with a reason, never as 0%", () => {
    // PancakeSwap v3 publishes seventeen tiers and this pool's is pair-specific, so no
    // typical tier is recorded for the venue. `null` is the honest answer.
    const html = render({ snap: snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" }) });

    expect(html).toContain("—");
    expect(html).toContain("No fee tier from the API");
    expect(html).not.toContain("0.00%");
  });

  it("renders a missing pool age as a dash with a reason", () => {
    expect(render({ snap: snapshot({ poolCreatedAt: null }) })).toContain(
      "Pool age is not available from the API.",
    );
  });

  it("renders the whole card as dashes before its snapshot arrives, and still names the pool", () => {
    const html = render({
      snap: null,
      capability: { state: "data-unavailable", reason: "not read", rule: null },
    });

    expect(html).toContain("Snapshot not loaded yet.");
    // The card still shows what the index knows, so the reader is not left blank.
    expect(html).toContain("216 days");
    expect(html).toContain("SOL / USDC");
  });

  it("labels the volume as the last stored day, not as a live figure", () => {
    expect(render()).toContain("Volume of the last day stored in the snapshot");
  });

  it("renders an empty series volume as a dash with a reason", () => {
    expect(render({ snap: snapshot({ day: [] }) })).toContain("The snapshot has no candle.");
  });

  it("keeps the pool's name as the label whether or not a logo has loaded", () => {
    // `PoolLogos` renders nothing until the record arrives. The card's identity must not
    // depend on artwork, so the name is still the label and no image is in the markup.
    const html = render();

    expect(html).toContain("SOL / USDC");
    expect(html).not.toContain("<img");
  });
});
