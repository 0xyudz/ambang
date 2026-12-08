import { describe, it, expect } from "vitest";

import { handle } from "../../../../application/market-api/handler.js";
import type { Route } from "../../../../application/market-api/handler.js";
import { API_KEY_VAR } from "../../../../application/market-api/config.js";

/**
 * The handler, which is the only place a missing deployment variable becomes an
 * HTTP answer.
 *
 * The property that matters most: a deployment with no key must say so, must not
 * crash, and must not answer `200` with an empty result — an empty result reads as
 * "no such pool", which would be a false statement about a real pool.
 */

const KEY = "CG-test-value-0000000000000000";

function request(url = "https://x.test/api/market/pool?network=solana"): Request {
  return new Request(url);
}

describe("handle", () => {
  it("answers 503 when the deployment has no key configured", async () => {
    const response = await handle(request(), neverCalled, {});

    expect(response.status).toBe(503);
    expect(await response.text()).toContain(API_KEY_VAR);
  });

  it("does not answer 200 with an empty body when unconfigured", async () => {
    const response = await handle(request(), neverCalled, {});

    expect(response.status).not.toBe(200);
  });

  it("runs the route when the key is present", async () => {
    let ran = false;
    const route: Route = () => {
      ran = true;
      return Promise.resolve({ status: 200, headers: {}, body: '{"ok":true}' });
    };

    const response = await handle(request(), route, { [API_KEY_VAR]: KEY });

    expect(ran).toBe(true);
    expect(response.status).toBe(200);
  });

  it("turns an unexpected exception into a fixed 500 sentence", async () => {
    const route: Route = () => Promise.reject(new Error("secret-looking internal detail"));
    const response = await handle(request(), route, { [API_KEY_VAR]: KEY });
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).not.toContain("secret-looking");
  });

  it("never puts the key in a response, whatever the route does", async () => {
    const route: Route = () => Promise.resolve({ status: 200, headers: {}, body: '{"ok":true}' });
    const response = await handle(request(), route, { [API_KEY_VAR]: KEY });

    expect(await response.text()).not.toContain(KEY);
    expect([...response.headers.values()].join()).not.toContain(KEY);
  });
});

/** A route that must not run: proves the refusal happens before any work. */
function neverCalled(): never {
  throw new Error("route should not have been called");
}
