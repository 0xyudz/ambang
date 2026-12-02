import { describe, it, expect, vi, afterEach } from "vitest";

/**
 * The store's three promises, each tested against a stubbed `fetch`:
 *
 *   1. A missing `data/index.json` is an empty catalogue, not a failure. A fresh
 *      clone has no snapshots, and an error screen there would be a lie.
 *   2. Any other bad response is an error that names what went wrong. A picker
 *      that silently shows nothing is worse than one that says why.
 *   3. A snapshot is fetched once and then served from memory, so opening the
 *      same pool twice does not re-download the same file.
 *
 * `vi.resetModules()` before each import is deliberate: the store caches the
 * index promise at module scope, so a second test that reused the module would
 * assert against the first test's data and pass for the wrong reason.
 */

const INDEX_URL = "/data/index.json";
const SNAPSHOT_URL = "/data/snapshots/pool-a/2026-12-02.json";

type FetchCall = { readonly url: string };

async function loadStore(handler: (url: string) => Response | Promise<Response>) {
  const calls: FetchCall[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push({ url });
    return handler(url);
  });

  vi.resetModules();
  const store = await import("../../../app/src/state/snapshot-store.js");
  return { store, calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function indexEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pool: "pool-a",
    name: "SOL / USDC",
    dex: "orca",
    date: "2026-12-02",
    canonicalHash: "sha256:00",
    candles: 183,
    firstTs: 1,
    lastTs: 2,
    ...overrides,
  };
}

function snapshotBody(): Record<string, unknown> {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: "pool-a",
      name: "SOL / USDC",
      dex: "orca",
      type: "clmm",
      reserveInUsd: "1.5",
      poolCreatedAt: null,
      feeTier: null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [] },
    canonicalHash: "sha256:00",
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadIndex", () => {
  it("starts idle, then reports ready with the parsed entries", async () => {
    const { store } = await loadStore(() => json([indexEntry()]));

    expect(store.getState().status).toBe("idle");
    const entries = await store.loadIndex();

    expect(entries).toHaveLength(1);
    expect(store.getState().status).toBe("ready");
    expect(store.getState().error).toBeNull();
  });

  it("treats a 404 as an empty catalogue, not an error", async () => {
    const { store } = await loadStore(() => new Response("not found", { status: 404 }));

    const entries = await store.loadIndex();

    expect(entries).toEqual([]);
    expect(store.getState().status).toBe("empty");
    expect(store.getState().error).toBeNull();
  });

  it("treats an empty array as empty, not ready", async () => {
    const { store } = await loadStore(() => json([]));

    await store.loadIndex();

    expect(store.getState().status).toBe("empty");
  });

  it("reports a non-404 HTTP failure with the URL and the status", async () => {
    const { store } = await loadStore(() => new Response("boom", { status: 500 }));

    await expect(store.loadIndex()).rejects.toThrow(/HTTP 500/);
    expect(store.getState().status).toBe("error");
    expect(store.getState().error).toContain(INDEX_URL);
  });

  it("rejects an index that is not an array", async () => {
    const { store } = await loadStore(() => json({ entries: [] }));

    await expect(store.loadIndex()).rejects.toThrow(/is not an array/);
  });

  it("names the bad row when an entry is missing a required field", async () => {
    const { store } = await loadStore(() => json([indexEntry(), indexEntry({ candles: "183" })]));

    await expect(store.loadIndex()).rejects.toThrow(/entry #1 is not valid/);
  });

  it("fetches the index once, even when called twice", async () => {
    const { store, calls } = await loadStore(() => json([indexEntry()]));

    await store.loadIndex();
    await store.loadIndex();

    expect(calls.filter((call) => call.url === INDEX_URL)).toHaveLength(1);
  });

  it("notifies subscribers on every state change", async () => {
    const { store } = await loadStore((url) =>
      url === INDEX_URL ? json([indexEntry()]) : json(snapshotBody()),
    );
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    await store.loadIndex();
    unsubscribe();
    await store.loadSnapshot("pool-a", "2026-12-02");

    // loading + ready, and the snapshot load does not touch index state.
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("loadSnapshot", () => {
  it("fetches one snapshot from the pool/date path", async () => {
    const { store, calls } = await loadStore(() => json(snapshotBody()));

    const snapshot = await store.loadSnapshot("pool-a", "2026-12-02");

    expect(snapshot.series.day).toEqual([]);
    expect(calls.map((call) => call.url)).toContain(SNAPSHOT_URL);
  });

  it("serves a second request from memory", async () => {
    const { store, calls } = await loadStore(() => json(snapshotBody()));

    await store.loadSnapshot("pool-a", "2026-12-02");
    await store.loadSnapshot("pool-a", "2026-12-02");

    expect(calls.filter((call) => call.url === SNAPSHOT_URL)).toHaveLength(1);
  });

  it("reports a missing snapshot with its pool and date", async () => {
    const { store } = await loadStore(() => new Response("gone", { status: 404 }));

    await expect(store.loadSnapshot("pool-a", "2026-12-02")).rejects.toThrow(
      /pool-a\/2026-12-02 is not available \(HTTP 404\)/,
    );
  });

  it("rejects a file that is not a snapshot instead of rendering it", async () => {
    const { store } = await loadStore(() => json({ pool: "pool-a" }));

    await expect(store.loadSnapshot("pool-a", "2026-12-02")).rejects.toThrow(
      /is not a complete Ambang snapshot/,
    );
  });

  it("does not cache a failure, so a retry fetches again", async () => {
    let attempt = 0;
    const { store, calls } = await loadStore(() => {
      attempt += 1;
      return attempt === 1 ? new Response("boom", { status: 503 }) : json(snapshotBody());
    });

    await expect(store.loadSnapshot("pool-a", "2026-12-02")).rejects.toThrow(/HTTP 503/);
    const second = await store.loadSnapshot("pool-a", "2026-12-02");

    expect(second.series.day).toEqual([]);
    expect(calls.filter((call) => call.url === SNAPSHOT_URL)).toHaveLength(2);
  });
});
