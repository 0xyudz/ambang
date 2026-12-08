import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import { PoolHeader } from "../../../../app/src/pages/discover/PoolDetailPage.js";
import { intelligenceHref } from "../../../../app/src/pages/intelligence/intelligence-links.js";
import { parseRoute } from "../../../../app/src/routes.js";

/**
 * The doors into Intelligence, and the one back out.
 *
 * ## Why the round trip is asserted rather than the string
 *
 * A door is only a door if its destination reads what it wrote. The link Discover and the pool
 * page emit is `#/intelligence?pool=…`, and Intelligence used to be a bare landing page that
 * could not receive it — it fell back to whichever snapshot was newest, so a reader who clicked
 * "Research this pool" would silently be reading about a different pool. The assertion is
 * therefore `parseRoute` → the query Intelligence parses, not the literal href.
 */

const POOL = "DPAU7wDyMXDgNAfzQYMfyNqmTjzcoRsSPA2LeGH71hgi";

describe("the pool page's way into Intelligence", () => {
  const html = renderToStaticMarkup(
    <PoolHeader pool={POOL} name="SKHY / USDC" mode="basic" onChange={() => undefined} />,
  );

  it("offers research for the pool the reader is looking at", () => {
    expect(html).toContain(`href="${intelligenceHref(POOL)}"`);
    expect(html).toContain("Research this pool");
  });

  it("names the pool in the link, so the destination cannot pick a different one", () => {
    const href = intelligenceHref(POOL);
    const query = href.slice(href.indexOf("?") + 1);

    expect(parseRoute(href)).toEqual({ name: "intelligence", query });
    expect(new URLSearchParams(query).get("pool")).toBe(POOL);
  });

  it("is offered even for a pool Ambang may not simulate", () => {
    // The four recorded panels read committed files and run no engine, so the research door is
    // not gated on the capability. The header does not know the capability at all, which is
    // why it can render before the catalogue loads.
    expect(html).not.toContain("Run simulation");
    expect(html).not.toContain('href="#/result');
  });
});

describe("the Intelligence page's way back to Planner", () => {
  it("uses the configurator's own route, with the pool in it", () => {
    // The page must not duplicate the position workflow: it hands the reader to the one screen
    // that owns the form, already focused on this pool.
    expect(parseRoute(`#/size?pool=${POOL}`)).toEqual({ name: "size", pool: POOL });
  });
});
