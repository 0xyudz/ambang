import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { isTokenLogoFile } from "../../app/src/state/token-logo-shape.js";
import type { TokenLogoFile } from "../../core/types/token-logo.js";

/**
 * The committed token record, checked against the committed snapshots.
 *
 * ## Why this test reads the real files
 *
 * Every other test of this feature uses a hand-built record, which proves the lookup
 * logic but not that the file on disk covers the pools the product ships. A card for a
 * pool with no recorded pair renders no logos at all — silently, because artwork is
 * decoration — so a missing pool would never fail a test that stubs its own record.
 *
 * ## Why it also pins the file's shape
 *
 * `data/tokens.json` is written by a script and read by the browser, with no shared
 * validator between them. This is the only place the two meet, so it is the only place
 * a schema drift would be caught before it reaches a card.
 */

const ROOT = new URL("../../", import.meta.url);

function readRecord(): TokenLogoFile {
  return JSON.parse(readFileSync(new URL("data/tokens.json", ROOT), "utf8")) as TokenLogoFile;
}

function snapshotPools(): readonly string[] {
  const dir = new URL("data/snapshots/", ROOT);
  return readdirSync(dir)
    .filter((entry) => statSync(new URL(entry, dir)).isDirectory())
    .sort();
}

describe("the committed token record", () => {
  it("parses under the same guard the browser uses", () => {
    expect(isTokenLogoFile(readRecord())).toBe(true);
  });

  it("covers every pool that has a committed snapshot", () => {
    const recorded = new Set(readRecord().pools.map((pair) => pair.pool));
    const missing = snapshotPools().filter((pool) => !recorded.has(pool));

    expect(missing).toEqual([]);
  });

  it("resolves every recorded pair to two tokens that both have a logo", () => {
    const record = readRecord();
    const byMint = new Map(record.tokens.map((logo) => [logo.mint, logo]));

    for (const pair of record.pools) {
      expect(byMint.has(pair.baseMint)).toBe(true);
      expect(byMint.has(pair.quoteMint)).toBe(true);
    }
  });

  it("records an https image URL for every token, since that is what the API served", () => {
    for (const logo of readRecord().tokens) {
      expect(logo.imageUrl).toMatch(/^https:\/\//);
    }
  });

  it("holds one row per mint, so no token is recorded twice with different artwork", () => {
    const mints = readRecord().tokens.map((logo) => logo.mint);
    expect(new Set(mints).size).toBe(mints.length);
  });

  it("is sorted, so a re-record that changed nothing produces no diff", () => {
    const record = readRecord();
    const mints = record.tokens.map((logo) => logo.mint);
    const pools = record.pools.map((pair) => pair.pool);

    expect(mints).toEqual([...mints].sort((left, right) => left.localeCompare(right)));
    expect(pools).toEqual([...pools].sort((left, right) => left.localeCompare(right)));
  });
});
