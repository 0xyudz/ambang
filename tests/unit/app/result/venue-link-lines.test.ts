import { describe, expect, it } from "vitest";

import { venueLinkPanel } from "../../../../app/src/pages/result/venue-link-lines.js";

/**
 * The venue-link panel's data.
 *
 * ## Why the URL is a separate field
 *
 * The renderer needs an `<a href>`, and parsing it back out of a formatted
 * sentence would break as soon as the sentence changed. The URL travels beside the
 * lines so the anchor reads the value the lookup produced, not a string a copy
 * module happened to embed.
 *
 * ## Why the panel is built from the pool and not the result
 *
 * Nothing here depends on the simulation, which is what lets a card whose figures
 * are withheld still hand the reader off.
 */

const RAYDIUM = {
  name: "SOL / USDC",
  address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  dex: "raydium-clmm",
};

const BOUNDS = { lower: 65.139, upper: 79.462 };

describe("venueLinkPanel", () => {
  it("exposes the verified URL for the renderer", () => {
    const panel = venueLinkPanel(RAYDIUM, BOUNDS);

    expect(panel.url).toBe(
      "https://raydium.io/clmm/create-position/?pool_id=3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
    );
  });

  it("withholds the URL when no link could be offered", () => {
    // `null`, not an empty string: an empty `href` would navigate to the current
    // page, which is the opposite of a handoff.
    const panel = venueLinkPanel({ ...RAYDIUM, dex: "pancakeswap-v3-solana" }, BOUNDS);

    expect(panel.url).toBeNull();
  });

  it("marks every line as a finding when a link exists", () => {
    const panel = venueLinkPanel(RAYDIUM, BOUNDS);

    expect(panel.lines.every((line) => line.kind === "finding")).toBe(true);
  });

  it("marks the lines as missing when the link is refused", () => {
    const panel = venueLinkPanel({ ...RAYDIUM, dex: null }, BOUNDS);

    expect(panel.lines.every((line) => line.kind === "missing")).toBe(true);
    expect(panel.lines[1]?.text).toContain("Not offered:");
  });

  it("carries the heading and the disclosure from core", () => {
    // Duplicating the sentences here would let the panel and the copy module drift.
    const panel = venueLinkPanel(RAYDIUM, BOUNDS);

    expect(panel.heading).toBe("Open this pool on its venue");
    expect(panel.disclosure).toContain("no venue accepts a range in its URL");
  });

  it("gives every line a stable, distinct key", () => {
    const panel = venueLinkPanel(RAYDIUM, BOUNDS);
    const keys = panel.lines.map((line) => line.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("prints the bounds even when the link is refused", () => {
    const panel = venueLinkPanel({ ...RAYDIUM, dex: null }, BOUNDS);

    expect(panel.lines.map((line) => line.text).join("\n")).toContain("$65.14");
  });
});
