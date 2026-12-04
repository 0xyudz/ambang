import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { VenueLinkPanelView } from "../../../../app/src/pages/result/VenueLinkPanel.js";
import { venueLinkPanel } from "../../../../app/src/pages/result/venue-link-lines.js";

/**
 * The venue-link panel, as rendered.
 *
 * ## What the render has to get right
 *
 *   - The link is a real anchor with the verified URL, `target="_blank"` and
 *     `rel="noreferrer"`. A button would be invisible to middle-click and to
 *     "copy link address", which defeats the point of a handoff.
 *   - The refusal state renders no anchor at all. An empty `href` navigates to the
 *     current page, which is the opposite of leaving.
 *   - The URL is visible as text, so a judge reading a screenshot or a reader with
 *     a popup blocker still has the destination.
 */

/**
 * The three fields the panel reads.
 *
 * Spelled out rather than inferred from `RAYDIUM`, because the refusal cases
 * below pass `dex: null` — which is the real shape of the field on `PoolMeta`
 * and the state a pool with no named venue is actually in.
 */
type PanelPool = { readonly name: string; readonly address: string; readonly dex: string | null };

const RAYDIUM: PanelPool = {
  name: "SOL / USDC",
  address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  dex: "raydium-clmm",
};

const BOUNDS = { lower: 65.139, upper: 79.462 };

function render(pool: PanelPool = RAYDIUM): string {
  return renderToStaticMarkup(<VenueLinkPanelView panel={venueLinkPanel(pool, BOUNDS)} />);
}

describe("the venue-link panel", () => {
  it("renders the heading", () => {
    expect(render()).toContain("Open this pool on its venue");
  });

  it("renders a real anchor with the verified URL", () => {
    const html = render();

    expect(html).toContain('href="https://raydium.io/clmm/create-position/?pool_id=');
    expect(html).toContain("<a ");
  });

  it("opens in a new tab without leaking the referrer", () => {
    const html = render();

    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
  });

  it("shows the URL as text, not only as a link target", () => {
    // A judge reading a screenshot, or a reader whose popup blocker fired, needs
    // the destination in a form they can copy.
    const html = render();

    expect(html).toContain("https://raydium.io/clmm/create-position/?pool_id=3ucNos");
  });

  it("renders the four lines", () => {
    expect(render().match(/class="venue-link__line"/g) ?? []).toHaveLength(4);
  });

  it("states that the range is not in the URL", () => {
    const html = render();

    expect(html).toContain("not carried in the link");
    expect(html).toContain("$65.14");
  });

  it("states that the link is not a route", () => {
    expect(render()).toContain("not a route");
  });

  it("renders no anchor when the venue is unverified", () => {
    // An empty `href` would navigate to the current page. There must be no anchor
    // at all, not an anchor with nothing in it.
    const html = render({ ...RAYDIUM, dex: "pancakeswap-v3-solana" });

    expect(html).not.toContain("<a ");
    expect(html).not.toContain("href=");
  });

  it("marks the refusal as missing", () => {
    const html = render({ ...RAYDIUM, dex: "pancakeswap-v3-solana" });

    expect(html).toContain("venue-link__line--missing");
    expect(html).toContain("Not offered:");
  });

  it("still prints the bounds when there is no link", () => {
    // The reader can open the venue themselves; the range is useful either way.
    expect(render({ ...RAYDIUM, dex: "pancakeswap-v3-solana" })).toContain("$65.14");
  });

  it("always states the disclosure, linked or not", () => {
    for (const dex of ["raydium-clmm", "pancakeswap-v3-solana", null]) {
      expect(render({ ...RAYDIUM, dex })).toContain("no venue accepts a range in its URL");
    }
  });
});
