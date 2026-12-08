import { describe, it, expect } from "vitest";

import { fail, ok, responseHeaders, serialize } from "../../../../application/market-api/respond.js";

/**
 * The response contract, including the one check that turns a leak into an error.
 *
 * The key is never placed in a payload by any code in this repository. These tests
 * exist because that is a property of today's code, not a property of the design,
 * and a future field could break it silently. `serialize` is the tripwire: it runs
 * on every response, and a key-shaped string reaching it fails loudly instead of
 * being sent.
 */

/** A string shaped like a CoinGecko Pro key, assembled so no real key appears. */
const KEY_SHAPED = ["CG", "AbCdEfGhIjKlMnOpQrStUvWx"].join("-");

describe("serialize", () => {
  it("serializes an ordinary payload", () => {
    expect(serialize({ ok: true })).toBe('{"ok":true}');
  });

  it("refuses to emit a payload carrying a key-shaped value", () => {
    expect(() => serialize({ note: KEY_SHAPED })).toThrow(/key-shaped/);
  });

  it("refuses a key-shaped value nested inside a record", () => {
    expect(() => serialize({ provenance: [{ params: { key: KEY_SHAPED } }] })).toThrow();
  });

  it("does not quote the offending value in the error", () => {
    try {
      serialize({ note: KEY_SHAPED });
      expect.unreachable("serialize should have thrown");
    } catch (error) {
      expect(String(error)).not.toContain(KEY_SHAPED);
    }
  });

  it("refuses a body that is not serializable", () => {
    expect(() => serialize(undefined)).toThrow(/not serializable/);
  });
});

describe("responseHeaders", () => {
  it("forbids storing a live reading", () => {
    expect(responseHeaders(200)["cache-control"]).toBe("no-store, max-age=0");
  });

  it("sets no CORS origin, so another site cannot read the response", () => {
    const headers = responseHeaders(200);

    expect(headers["access-control-allow-origin"]).toBeUndefined();
    expect(headers["cross-origin-resource-policy"]).toBe("same-origin");
  });

  it("sends nosniff and a JSON content type", () => {
    const headers = responseHeaders(200);

    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-type"]).toContain("application/json");
  });

  it("advertises the allowed method on a 405 only", () => {
    expect(responseHeaders(405).allow).toBe("GET");
    expect(responseHeaders(400).allow).toBeUndefined();
  });
});

describe("ok and fail", () => {
  it("wraps a payload with the origin the caller must display", () => {
    const response = ok({ value: 1 }, "cached-live");

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      ok: true,
      origin: "cached-live",
      data: { value: 1 },
    });
  });

  it("reports a failure with the sentence it was given", () => {
    const response = fail(400, "That is not a Solana pool address.");

    expect(response.status).toBe(400);
    expect(JSON.parse(response.body)).toEqual({
      ok: false,
      error: "That is not a Solana pool address.",
    });
  });
});
