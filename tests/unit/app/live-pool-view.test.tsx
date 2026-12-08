import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LivePoolView } from "../../../app/src/pages/discover/LivePoolView.js";
import { LIVE_ADDRESS, liveRecord } from "./live-record-fixture.js";
import type { LivePoolState } from "../../../app/src/pages/discover/useLivePool.js";

/**
 * The live detail page in every state, and the claims it must not make.
 *
 * The page exists because a live search result may have no committed snapshot. So
 * the tests are less about which numbers appear than about the boundaries: a live
 * reading never becomes a simulation, a cached reading is never called live, a
 * missing field is a dash with a reason, and a failed read offers a retry without
 * pretending a committed file exists.
 */

function render(state: LivePoolState): string {
  return renderToStaticMarkup(
    <LivePoolView pool={LIVE_ADDRESS} state={state} onRefresh={() => undefined} />,
  );
}

describe("the loading state", () => {
  it("names the address and says the pool is not in the catalogue", () => {
    const html = render({ status: "loading" });

    expect(html).toContain(LIVE_ADDRESS);
    expect(html).toContain("Reading live market data");
    expect(html).toContain("not in the committed catalogue");
  });

  it("offers no simulation while the read is in flight", () => {
    const html = render({ status: "loading" });

    expect(html).not.toContain("Simulation available");
    expect(html).not.toContain("#/size");
  });
});

describe("the failure states", () => {
  it("says a static build has no market API, and offers a retry and a way back", () => {
    const html = render({
      status: "error",
      kind: "unavailable",
      error: "This build has no market API.",
    });

    expect(html).toContain("not available in this build");
    expect(html).toContain("Try again");
    expect(html).toContain("Back to Discover");
  });

  it("keeps the bridge's sentence for a rejected address", () => {
    const html = render({
      status: "error",
      kind: "invalid",
      error: "CoinGecko has no pool at that address.",
    });

    expect(html).toContain("could not be read");
    expect(html).toContain("CoinGecko has no pool at that address.");
  });

  it("reports a dropped connection as unreachable", () => {
    const html = render({
      status: "error",
      kind: "network",
      error: "Could not reach the market service.",
    });

    expect(html).toContain("could not be reached");
  });
});

describe("the success state", () => {
  it("prints the identity and every figure the bridge supplied", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).toContain("SOL / USDC");
    expect(html).toContain(LIVE_ADDRESS);
    expect(html).toContain("Raydium CLMM");
    expect(html).toContain("$61.61");
    expect(html).toContain("$4.8 M");
    expect(html).toContain("$18.8 M");
    expect(html).toContain("32166 buys");
    expect(html).toContain("30873 sells");
    expect(html).toContain("2026-05-01");
  });

  it("shows the source, the retrieval time and the freshness", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).toContain("Source coingecko-onchain");
    expect(html).toContain("Retrieved 2026-12-08T10:00:00Z");
    expect(html).toContain("Fresh");
    expect(html).toContain("Read from CoinGecko during this request.");
  });

  it("says the record arrived whole rather than claiming an empty page", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).toContain("not paginated");
    expect(html).not.toContain("last page came back empty");
  });

  it("keeps the capability at data-unavailable and offers no simulation", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).toContain("Data unavailable");
    expect(html).toContain("No simulation link and no receipt");
    expect(html).not.toContain("Simulation available");
    expect(html).not.toContain("#/size");
    expect(html).not.toContain("#/intelligence");
  });

  it("does not describe itself as a committed snapshot", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).not.toContain("Committed snapshot");
  });

  it("keeps a missing fee as a dash with the API's reason, never as zero", () => {
    const html = render({ status: "ready", record: liveRecord(), origin: "live" });

    expect(html).toContain("pool_fee_percentage was null");
    expect(html).toContain("\u2014");
    expect(html).not.toContain("0.00%");
  });
});

describe("a cached reading", () => {
  it("is labelled cached, not live", () => {
    const html = render({ status: "ready", record: liveRecord({ origin: "cached-live" }), origin: "cached-live" });

    expect(html).toContain("Cached live data");
    expect(html).not.toContain(">Live<");
  });
});

describe("missing data", () => {
  it("falls back to the address when the API sent no name", () => {
    const html = render({
      status: "ready",
      record: liveRecord({ name: { present: false, reason: "name was not reported" } }),
      origin: "live",
    });

    expect(html).toContain(LIVE_ADDRESS);
    expect(html).toContain("name was not reported");
  });

  it("reports an unreadable creation time instead of printing Invalid Date", () => {
    const html = render({
      status: "ready",
      record: liveRecord({ poolCreatedAt: { present: true, value: "not-a-date" } }),
      origin: "live",
    });

    expect(html).toContain("not a date");
    expect(html).not.toContain("Invalid Date");
  });

  it("reports an unknown age rather than an age of zero", () => {
    const html = render({
      status: "ready",
      record: liveRecord({
        freshness: { status: "unknown", ageMs: null, reason: "retrieved-at is malformed" },
      }),
      origin: "live",
    });

    expect(html).toContain("Age unknown");
    expect(html).toContain("retrieved-at is malformed");
  });

  it("says when the payload carried no provenance", () => {
    const html = render({
      status: "ready",
      record: liveRecord({ provenance: [] }),
      origin: "live",
    });

    expect(html).toContain("no data source or retrieval time");
  });
});
