import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ConfiguratorForm } from "../../../../app/src/pages/configurator/ConfiguratorForm.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The configurator's fee field, rendered from a real-shaped snapshot.
 *
 * The point of this test is the wiring, not the field: `FeeTierField` has its own
 * tests for its wording, and `prefillFeeTier` has its own for its precedence. What
 * is proved here is that the form actually calls the pre-fill. A sabotage that
 * reverted `ConfiguratorForm` to read `snapshot.pool.feeTier` directly survived
 * every other test in the suite, because nothing rendered the form.
 *
 * `renderToStaticMarkup` is enough: hooks run during SSR, so the initial field
 * values are exactly what a first paint would show.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";

/** Enough history that the default 90-day lookback is legal, as a real snapshot is. */
function series(): Snapshot["series"]["day"] {
  return Array.from({ length: 120 }, (_, index) => [
    1_777_507_200 + index * 86_400,
    82.8,
    84.3,
    82.1,
    82.8,
    10_597_522.05,
  ] as const) as unknown as Snapshot["series"]["day"];
}

function snapshot(overrides: {
  feeTier?: Snapshot["pool"]["feeTier"];
  dex?: string | null;
  type?: Snapshot["pool"]["type"];
}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: POOL,
      name: "SOL / USDC",
      dex: overrides.dex === undefined ? "raydium-clmm" : overrides.dex,
      type: overrides.type ?? "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: overrides.feeTier === undefined ? null : overrides.feeTier,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: series() },
    canonicalHash: "sha256:cf75",
  };
}

function render(snap: Snapshot): string {
  return renderToStaticMarkup(<ConfiguratorForm snapshot={snap} pool={POOL} date="2026-12-02" />);
}

/** The `value` attribute of the fee input, as the browser would receive it. */
function feeValue(html: string): string | null {
  const match = /id="fee"[^>]*?value="([^"]*)"/.exec(html);
  return match?.[1] ?? null;
}

function feeNote(html: string): string {
  const match = /id="fee-note">([^<]*)</.exec(html);
  return match?.[1] ?? "";
}

describe("ConfiguratorForm fee pre-fill", () => {
  it("pre-fills the venue-typical tier when the snapshot recorded none", () => {
    // The tracked Raydium snapshot froze `feeTier: null` inside its hash. The form
    // must still open with a starting point, resolved from the shipped config.
    const html = render(snapshot({ feeTier: null }));

    expect(feeValue(html)).toBe("0.25");
    expect(feeNote(html)).toContain("Pre-filled with a typical tier for this venue");
  });

  it("keeps a recorded fee, because a measurement outranks the table", () => {
    // 0.0005 is deliberately absent from the config table: if the form ignored the
    // recorded value, the fallback would answer 0.25 and this would fail.
    const html = render(snapshot({ feeTier: { value: 0.0005, source: "api" } }));

    expect(feeValue(html)).toBe("0.05");
    expect(feeNote(html)).toContain("from the API");
  });

  it("leaves the field empty with a reason when no tier is recorded", () => {
    const html = render(snapshot({ feeTier: null, dex: "pancakeswap-v3-solana" }));

    expect(feeValue(html)).toBe("");
    expect(feeNote(html)).toContain("No fee tier from the API and no typical tier recorded");
  });

  it("sends the fee to the result link as a fraction, not as percent", () => {
    // The unit boundary: the screen says 0.25%, the engine must receive 0.0025.
    const html = render(snapshot({ feeTier: null }));

    expect(html).toContain("fee=0.0025");
    expect(html).not.toContain("fee=0.25&");
  });
});
