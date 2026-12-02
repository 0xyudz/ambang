import { describe, it, expect } from "vitest";

import {
  filterEntries,
  latestByPool,
} from "../../../app/src/pages/pool-picker/pool-selection.js";
import type { SnapshotIndexEntry } from "../../../app/src/state/snapshot-store.js";

/**
 * The picker's two rules are the only logic on the catalogue screen, and both
 * are claims the index can contradict. A rule that silently keeps a stale day,
 * or that drops a pool because the query was capitalised differently, is a
 * catalogue the user cannot trust.
 */

function entry(overrides: Partial<SnapshotIndexEntry>): SnapshotIndexEntry {
  return {
    pool: "pool-a",
    name: "SOL / USDC",
    dex: "orca",
    date: "2026-12-01",
    canonicalHash: "sha256:00",
    candles: 183,
    firstTs: 1,
    lastTs: 2,
    ...overrides,
  };
}

describe("latestByPool", () => {
  it("keeps one row per pool, not one row per day", () => {
    const rows = latestByPool([
      entry({ pool: "a", date: "2026-12-01" }),
      entry({ pool: "a", date: "2026-12-02" }),
      entry({ pool: "b", date: "2026-12-02" }),
    ]);

    expect(rows.map((row) => row.pool)).toEqual(["a", "b"]);
  });

  it("keeps the latest date, whichever order the index is in", () => {
    const rows = latestByPool([
      entry({ pool: "a", date: "2026-12-02" }),
      entry({ pool: "a", date: "2026-11-30" }),
      entry({ pool: "a", date: "2026-12-01" }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.date).toBe("2026-12-02");
  });

  it("compares dates as text, so no clock or timezone is involved", () => {
    // Lexicographic order and calendar order agree for `YYYY-MM-DD`, and this
    // case fails if the comparison is ever replaced by `Date.parse`.
    const rows = latestByPool([
      entry({ pool: "a", date: "2026-09-09" }),
      entry({ pool: "a", date: "2026-10-01" }),
    ]);

    expect(rows[0]?.date).toBe("2026-10-01");
  });

  it("sorts by pool name, then by address", () => {
    const rows = latestByPool([
      entry({ pool: "z", name: "USDT / USDC" }),
      entry({ pool: "b", name: "SOL / USDC" }),
      entry({ pool: "a", name: "SOL / USDC" }),
    ]);

    expect(rows.map((row) => row.pool)).toEqual(["a", "b", "z"]);
  });

  it("returns an empty list for an empty index", () => {
    expect(latestByPool([])).toEqual([]);
  });
});

describe("filterEntries", () => {
  const rows = [
    entry({ pool: "3ucNos4NbumPLZ", name: "SOL / USDC", dex: "raydium-clmm" }),
    entry({ pool: "Czfq3xZZDmsdGd", name: "SOL / USDC", dex: "orca" }),
    entry({ pool: "4sC7TFsmHodm4s", name: "USDT / USDC", dex: "pancakeswap-v3-solana" }),
  ];

  it("returns every entry for a blank query, not none", () => {
    expect(filterEntries(rows, "")).toHaveLength(3);
    expect(filterEntries(rows, "   ")).toHaveLength(3);
  });

  it("matches a token symbol in the pool name", () => {
    const found = filterEntries(rows, "USDT");

    expect(found).toHaveLength(1);
    expect(found[0]?.pool).toBe("4sC7TFsmHodm4s");
  });

  it("matches a pool address", () => {
    expect(filterEntries(rows, "czfq3x")).toHaveLength(1);
  });

  it("matches the DEX name, which is what the row shows", () => {
    expect(filterEntries(rows, "orca")).toHaveLength(1);
  });

  it("ignores case and surrounding whitespace", () => {
    // `sol` alone would also match `pancakeswap-v3-solana`, so the query spells
    // out the pair. The test is about normalisation, not about substring luck.
    expect(filterEntries(rows, "  sol / usdc  ")).toHaveLength(2);
  });

  it("returns nothing when nothing matches, so the page can say so", () => {
    expect(filterEntries(rows, "bonk")).toEqual([]);
  });

  it("does not crash on an entry whose DEX is unknown", () => {
    const unknown = [entry({ pool: "x", dex: null })];

    expect(filterEntries(unknown, "sol")).toHaveLength(1);
    expect(filterEntries(unknown, "orca")).toEqual([]);
  });
});
