import { describe, it, expect } from "vitest";

import {
  lookupForPool,
  lookupForRef,
  lookupKey,
  newestEntry,
  newestForPool,
  resolveRef,
} from "../../../../app/src/pages/position/catalogue-lookup.js";
import type { SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/**
 * The rule that decides which committed file a screen reads.
 *
 * ## Why this file exists
 *
 * A user opened `#/size` and `#/result` from the main navigation and both screens
 * rendered an empty state: "Pick a pool first on the Find Pool screen." and "This
 * link does not name a pool and a snapshot date." Meanwhile `#/stability` and
 * `#/rolling`, clicked from the same nav, rendered real numbers — because those two
 * pages had a fallback for a bare href and the other two did not.
 *
 * The three loaders were each correct about their own screen, which is why no test
 * caught it: the bug lived in the disagreement between them. These tests pin the
 * disagreement closed at the level where it existed — the rule — rather than by
 * rendering a page and hoping the network stub behaves.
 */

const RAYDIUM = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const ORCA = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

function entry(overrides: Partial<SnapshotIndexEntry> = {}): SnapshotIndexEntry {
  return {
    pool: RAYDIUM,
    name: "SOL / USDC",
    dex: "raydium-clmm",
    date: "2026-12-02",
    canonicalHash: "sha256:cf75",
    candles: 216,
    firstTs: 1_777_507_200,
    lastTs: 1_796_083_200,
    ...overrides,
  };
}

describe("the bare href the nav links to", () => {
  it("means the newest snapshot, not an empty state", () => {
    // This is the regression. `#/size` with no pool used to reach the configurator
    // as `pool: null`, which rendered "Pick a pool first". The second step of a
    // five-step nav must do something.
    expect(lookupForPool(null)).toEqual({ kind: "newest" });
  });

  it("resolves to a real file when the catalogue has one", () => {
    const ref = resolveRef([entry()], lookupForPool(null));

    expect(ref).toEqual({ pool: RAYDIUM, date: "2026-12-02" });
  });

  it("resolves a bare position link the same way, which is what #/result needed", () => {
    // `#/result` from the nav carries no query, so `parsePositionQuery` answers
    // `request: null`. That `null` must reach the same fallback the curve and
    // rolling screens already used.
    expect(lookupForRef(null)).toEqual(lookupForPool(null));
    expect(resolveRef([entry()], lookupForRef(null))).toEqual({
      pool: RAYDIUM,
      date: "2026-12-02",
    });
  });
});

describe("a link that names a pool", () => {
  it("reads the newest file for that pool, not the newest file overall", () => {
    // A pool can have several days, and the configurator configures today's
    // decision. The overall newest entry may belong to a different pool entirely.
    const entries = [
      entry({ pool: RAYDIUM, date: "2026-11-01" }),
      entry({ pool: RAYDIUM, date: "2026-12-02" }),
      entry({ pool: ORCA, date: "2027-01-09" }),
    ];

    expect(resolveRef(entries, lookupForPool(RAYDIUM))).toEqual({
      pool: RAYDIUM,
      date: "2026-12-02",
    });
  });

  it("names no file for a pool the catalogue does not hold", () => {
    // A stale link is not an error to hide: the loader turns this `null` into a
    // sentence naming the pool and `npm run snapshot`.
    expect(resolveRef([entry()], lookupForPool(ORCA))).toBeNull();
  });
});

describe("a link that names a pool and a date", () => {
  it("is loaded exactly, without consulting the catalogue", () => {
    // The receipt records both as locators. A lookup that consulted the index could
    // silently re-date the run when the index was stale.
    const lookup = lookupForRef({ pool: ORCA, date: "2026-01-15" });

    expect(lookup).toEqual({ kind: "exact", pool: ORCA, date: "2026-01-15" });
    expect(resolveRef([entry()], lookup)).toEqual({ pool: ORCA, date: "2026-01-15" });
  });
});

describe("the newest entry", () => {
  it("is the latest date, since a date string compares as a date", () => {
    const newest = newestEntry([
      entry({ date: "2026-11-30" }),
      entry({ date: "2026-12-02" }),
      entry({ date: "2026-12-01" }),
    ]);

    expect(newest?.date).toBe("2026-12-02");
  });

  it("breaks a same-day tie by address, so an unrelated re-snapshot cannot move it", () => {
    // All three committed snapshots share one date. Picking whichever row happened
    // to be last would make the default screen change after a re-snapshot of an
    // unrelated pool.
    const entries = [entry({ pool: ORCA }), entry({ pool: RAYDIUM })];

    expect(newestEntry(entries)?.pool).toBe(RAYDIUM);
    expect(newestEntry([...entries].reverse())?.pool).toBe(RAYDIUM);
  });

  it("is null for an empty catalogue, which is a fresh clone rather than an error", () => {
    expect(newestEntry([])).toBeNull();
    expect(newestForPool([], RAYDIUM)).toBeNull();
  });
});

describe("the lookup key", () => {
  it("is stable for the same question, so the loader does not re-fetch per render", () => {
    expect(lookupKey(lookupForPool(null))).toBe(lookupKey(lookupForPool(null)));
    expect(lookupKey(lookupForPool(RAYDIUM))).toBe(`newest-for-pool/${RAYDIUM}`);
  });

  it("differs for different questions", () => {
    const keys = [
      lookupKey(lookupForPool(null)),
      lookupKey(lookupForPool(RAYDIUM)),
      lookupKey(lookupForRef({ pool: RAYDIUM, date: "2026-12-02" })),
      lookupKey(lookupForRef({ pool: RAYDIUM, date: "2026-12-03" })),
    ];

    expect(new Set(keys).size).toBe(keys.length);
  });
});
