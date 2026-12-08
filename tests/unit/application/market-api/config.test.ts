import { describe, it, expect } from "vitest";

import { API_KEY_VAR, createBridgeDeps } from "../../../../application/market-api/config.js";

/**
 * The production dependency factory, and the one thing it must never do.
 *
 * `createBridgeDeps` is the only code that receives the API key. These tests
 * assert the two halves of its contract: a deployment without the variable is
 * reported as unconfigured rather than crashing, and a deployment with it builds
 * deps whose client puts the key in a header and nowhere else.
 */

describe("createBridgeDeps", () => {
  it("reports a deployment with no key, naming the variable", () => {
    const result = createBridgeDeps({});

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain(API_KEY_VAR);
  });

  it("treats an empty key as absent", () => {
    expect(createBridgeDeps({ [API_KEY_VAR]: "" }).ok).toBe(false);
  });

  it("builds deps when the key is present", () => {
    const result = createBridgeDeps({ [API_KEY_VAR]: "CG-test-value-0000000000000000" });

    expect(result.ok).toBe(true);
    expect(result.ok ? typeof result.deps.createClient : "missing").toBe("function");
  });

  it("never puts the key in the reason it returns", () => {
    const result = createBridgeDeps({ [API_KEY_VAR]: "" });
    const reason = result.ok ? "" : result.reason;

    expect(reason).not.toContain("CG-");
  });

  it("builds a client that sends the key in a header and never in the URL", async () => {
    const result = createBridgeDeps({ [API_KEY_VAR]: "CG-test-value-0000000000000000" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const seen: { url: string; key: string | undefined }[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      seen.push({ url, key: (init?.headers as Record<string, string>)["x-cg-pro-api-key"] });
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as typeof fetch;

    try {
      await result.deps.createClient().get("/onchain/search/pools", { query: "x" });
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(seen).toHaveLength(1);
    expect(seen[0]?.key).toBe("CG-test-value-0000000000000000");
    expect(seen[0]?.url).not.toContain("CG-test-value");
  });
});
