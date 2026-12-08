import { describe, it, expect } from "vitest";

import { PARAMS, toBridgeRequest, toResponse } from "../../../../application/market-api/http.js";

/**
 * The translation boundary, including the closed parameter list.
 *
 * The list is the security property, not a convenience: every name not in it is
 * dropped, so there is no path by which a caller's parameter reaches CoinGecko.
 * A test that only checked the four known names would not prove that a fifth one
 * is refused, so one of these cases sends a hostile one.
 */

function request(url: string, method = "GET"): Request {
  return new Request(url, { method });
}

describe("toBridgeRequest", () => {
  it("reads the four parameters the bridge understands", () => {
    const bridge = toBridgeRequest(
      request("https://x.test/api/market/search?network=solana&q=SOL&pages=2&address=abc"),
    );

    expect(bridge.query).toEqual({ network: "solana", address: "abc", q: "SOL", pages: "2" });
  });

  it("drops every parameter not on the list, so this cannot act as a proxy", () => {
    const bridge = toBridgeRequest(
      request("https://x.test/api/market/pool?network=solana&url=https://evil.test&path=/coins"),
    );

    expect(Object.keys(bridge.query).sort()).toEqual([...PARAMS].sort());
    expect(bridge.query.url).toBeUndefined();
    expect(bridge.query.path).toBeUndefined();
  });

  it("reports an absent parameter as null rather than dropping the key", () => {
    const bridge = toBridgeRequest(request("https://x.test/api/market/pool"));

    expect(bridge.query.network).toBeNull();
    expect(bridge.query.address).toBeNull();
  });

  it("carries the method through unchanged", () => {
    expect(toBridgeRequest(request("https://x.test/", "POST")).method).toBe("POST");
  });
});

describe("toResponse", () => {
  it("carries the status, body and headers of the bridge decision", async () => {
    const response = toResponse({
      status: 429,
      headers: { "cache-control": "no-store, max-age=0" },
      body: '{"ok":false}',
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    expect(await response.text()).toBe('{"ok":false}');
  });
});
