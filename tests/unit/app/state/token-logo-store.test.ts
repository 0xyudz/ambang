import { describe, it, expect, vi, afterEach } from "vitest";

/**
 * The logo store's promises, each tested against a stubbed `fetch`:
 *
 *   1. A missing `data/tokens.json` is an empty record, not a failure. A fresh clone has
 *      no artwork, and a card without logos is still a correct card.
 *   2. A pool address is resolved to **two mints**, and each mint to its logo. This is
 *      the whole reason the file carries a `pools` array: the card knows an address and
 *      nothing else, and parsing `SOL / USDC` would be reading a display string.
 *   3. A broken record never throws into the caller. Artwork is decoration; a card whose
 *      numbers are correct must render even if the logo file is garbage.
 *
 * `vi.resetModules()` before each import is deliberate: the store caches at module scope,
 * so a second test reusing the module would assert against the first test's data.
 */

const TOKENS_URL = "/data/tokens.json";
const POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

async function loadStore(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  });

  vi.resetModules();
  const store = await import("../../../../app/src/state/token-logo-store.js");
  return { store, calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    network: "solana",
    fetchedAt: "2026-12-04T00:00:00.000Z",
    tokens: [
      { mint: SOL, symbol: "SOL", imageUrl: "https://example.test/sol.png" },
      { mint: USDC, symbol: "USDC", imageUrl: "https://example.test/usdc.png" },
    ],
    pools: [{ pool: POOL, baseMint: SOL, quoteMint: USDC }],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("poolSides", () => {
  it("resolves a pool address to both of its tokens", async () => {
    const { store } = await loadStore(() => json(record()));
    const sides = await store.poolSides(POOL);

    expect(sides.map((side: { readonly symbol: string | null }) => side.symbol)).toEqual(["SOL", "USDC"]);
    expect(sides[0]?.imageUrl).toBe("https://example.test/sol.png");
  });

  it("keeps the recorded order, so the pair reads the way the pool's name does", async () => {
    const { store } = await loadStore(() => json(record()));
    const sides = await store.poolSides(POOL);

    expect(sides.map((side: { readonly mint: string }) => side.mint)).toEqual([SOL, USDC]);
  });

  it("returns an empty list for a pool with no recorded pair", async () => {
    const { store } = await loadStore(() => json(record()));
    expect(await store.poolSides("SomeOtherPool")).toEqual([]);
  });

  it("reads the record once for two lookups", async () => {
    const { store, calls } = await loadStore(() => json(record()));
    await store.poolSides(POOL);
    await store.poolSides(POOL);

    expect(calls).toEqual([TOKENS_URL]);
  });

  it("treats a missing file as an empty record rather than an error", async () => {
    const { store } = await loadStore(() => new Response("not found", { status: 404 }));
    expect(await store.poolSides(POOL)).toEqual([]);
  });

  it("never throws when the record is malformed, because artwork must not break a card", async () => {
    const { store } = await loadStore(() => json({ schemaVersion: 1, tokens: "nope" }));
    expect(await store.poolSides(POOL)).toEqual([]);
  });

  it("never throws when the request fails outright", async () => {
    const { store } = await loadStore(() => {
      throw new Error("network down");
    });
    expect(await store.poolSides(POOL)).toEqual([]);
  });

  it("reports a token with no artwork as a side with a null image", async () => {
    const { store } = await loadStore(() =>
      json(
        record({
          tokens: [{ mint: SOL, symbol: "SOL", imageUrl: null }],
        }),
      ),
    );
    const sides = await store.poolSides(POOL);

    expect(sides[0]?.imageUrl).toBeNull();
    expect(sides[0]?.symbol).toBe("SOL");
  });
});
