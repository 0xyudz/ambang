import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { LivePoolCard } from "../../../app/src/pages/discover/LivePoolCard.js";
import { poolHref } from "../../../app/src/pages/discover/card-links.js";
import { parseRoute } from "../../../app/src/routes.js";
import { LIVE_ADDRESS, liveRecord } from "./live-record-fixture.js";

/**
 * The click path from a live search result to its detail page.
 *
 * The card must link to the pool it is showing, not to the catalogue and not to a
 * nearby address, and the hash it writes must parse back into that same address.
 * Those two halves are asserted together because a link that renders and a router
 * that reads it are one journey.
 */

describe("from a live search card", () => {
  it("links to the pool's own live detail route", () => {
    const html = renderToStaticMarkup(<LivePoolCard record={liveRecord()} />);

    expect(html).toContain(`href="${poolHref(LIVE_ADDRESS)}"`);
    expect(html).toContain(`href="#/pool/${LIVE_ADDRESS}"`);
  });

  it("keeps the pool address in the navigation hash", () => {
    expect(poolHref(LIVE_ADDRESS)).toBe(`#/pool/${LIVE_ADDRESS}`);
    expect(parseRoute(poolHref(LIVE_ADDRESS))).toEqual({ name: "pool", pool: LIVE_ADDRESS });
  });

  it("links to the address on the record, even when the API sent no name", () => {
    const html = renderToStaticMarkup(
      <LivePoolCard record={liveRecord({ name: { present: false, reason: "not reported" } })} />,
    );

    expect(html).toContain(`href="#/pool/${LIVE_ADDRESS}"`);
  });
});
