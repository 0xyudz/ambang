import { describe, it, expect } from "vitest";

import {
  EMPTY_QUERY,
  filterOptions,
  filterRows,
  isFiltered,
} from "../../../app/src/pages/discover/discover-filters.js";
import { recordedDates } from "../../../app/src/pages/discover/discover-rows.js";
import { sortRows, tvlOf } from "../../../app/src/pages/discover/DiscoverList.js";
import type { DiscoverRow } from "../../../app/src/pages/discover/discover-rows.js";
import type { Capability, CapabilityState } from "../../../app/src/state/capability.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../core/types/snapshot.js";

/**
 * Discover's search, filters and order, as functions rather than as markup.
 *
 * ## Why these are tested without React
 *
 * Each of them is a claim a reader can check against the catalogue: "searching SOL finds
 * the SOL pools", "a filter group is only offered when it discriminates", "cards are
 * ordered by TVL". A rule that can only be tested by rendering is a rule that quietly
 * stops being true, so the rules live in modules and this file calls them.
 *
 * ## Why the filter-option tests assert absences
 *
 * The brief is explicit: a filter that cannot work must not be shown. A test that only
 * asserted the groups which do appear would pass just as happily with a useless extra
 * group, so each case below names what must be missing and why.
 */

const CAPABILITY: Record<CapabilityState, Capability> = {
  "simulation-available": { state: "simulation-available", reason: "ok", rule: null },
  "research-only": { state: "research-only", reason: "no registry", rule: "R01" },
  "data-unavailable": { state: "data-unavailable", reason: "no file", rule: null },
};

type RowSpec = {
  readonly pool: string;
  readonly name?: string;
  readonly dex?: string | null;
  readonly type?: Snapshot["pool"]["type"];
  readonly reserveInUsd?: string;
  readonly date?: string;
  readonly capability?: CapabilityState;
  readonly symbols?: readonly string[];
  readonly coverage?: { hourly: boolean; basis: boolean; exit: boolean };
};

function entryOf(spec: RowSpec): SnapshotIndexEntry {
  return {
    pool: spec.pool,
    name: spec.name ?? "SOL / USDC",
    dex: spec.dex === undefined ? "raydium-clmm" : spec.dex,
    date: spec.date ?? "2026-12-02",
    canonicalHash: "sha256:cf75",
    candles: 216,
    firstTs: null,
    lastTs: null,
  };
}

function snapshotOf(spec: RowSpec): Snapshot | null {
  if (spec.type === undefined) return null;

  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: spec.pool,
      name: spec.name ?? "SOL / USDC",
      dex: spec.dex === undefined ? "raydium-clmm" : spec.dex,
      type: spec.type,
      reserveInUsd: spec.reserveInUsd ?? "1000",
      poolCreatedAt: null,
      feeTier: null,
    },
    fetchedAt: "2026-12-02T00:00:00Z",
    provenance: [],
    series: { day: [] },
    canonicalHash: "sha256:cf75",
  };
}

function rowOf(spec: RowSpec): DiscoverRow {
  return {
    entry: entryOf(spec),
    snapshot: snapshotOf(spec),
    symbols: spec.symbols ?? ["SOL", "USDC"],
    capability: CAPABILITY[spec.capability ?? "research-only"],
    coverage: spec.coverage ?? { hourly: false, basis: false, exit: true },
  };
}

/**
 * Four rows, shaped like the committed catalogue: two venues, two mechanisms, one
 * simulatable pool, and coverage that differs between pools.
 */
function catalogue(): readonly DiscoverRow[] {
  return [
    rowOf({
      pool: "AAA",
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type: "clmm",
      reserveInUsd: "5000000",
      capability: "simulation-available",
      coverage: { hourly: true, basis: false, exit: true },
    }),
    rowOf({
      pool: "BBB",
      name: "MU / USDC",
      dex: "meteora",
      type: "unknown",
      reserveInUsd: "2000000",
      symbols: ["MU", "USDC"],
      coverage: { hourly: true, basis: true, exit: false },
    }),
    rowOf({
      pool: "CCC",
      name: "USDT / USDC",
      dex: "pancakeswap-v3-solana",
      type: "clmm",
      reserveInUsd: "9000000",
      symbols: ["USDT", "USDC"],
      coverage: { hourly: false, basis: false, exit: true },
    }),
    rowOf({
      pool: "DDD",
      name: "SKHY / USDC",
      dex: null,
      capability: "data-unavailable",
      symbols: ["SKHY", "USDC"],
    }),
  ];
}

const poolsOf = (rows: readonly DiscoverRow[]): readonly string[] => rows.map((row) => row.entry.pool);

describe("search", () => {
  it("keeps every row when the query is blank", () => {
    expect(filterRows(catalogue(), EMPTY_QUERY)).toHaveLength(4);
  });

  it("matches a pool address, including a pasted fragment of one", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, text: "CCC" }))).toEqual(["CCC"]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, text: "cc" }))).toEqual(["CCC"]);
  });

  it("matches the display name, case-insensitively", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, text: "mu / usdc" }))).toEqual(["BBB"]);
  });

  it("matches a recorded ticker even when the name does not contain it", () => {
    // The tickers come from `data/tokens.json`, not from splitting the display name, so
    // a search for a ticker works even where the pair name is worded differently.
    const rows = [rowOf({ pool: "EEE", name: "Pool 7", symbols: ["SKHY", "USDC"], type: "clmm" })];

    expect(poolsOf(filterRows(rows, { ...EMPTY_QUERY, text: "skhy" }))).toEqual(["EEE"]);
  });

  it("matches the venue", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, text: "pancake" }))).toEqual(["CCC"]);
  });

  it("ignores surrounding whitespace, so a pasted address with a newline still matches", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, text: "  BBB\n" }))).toEqual(["BBB"]);
  });

  it("returns nothing for a term no pool carries", () => {
    expect(filterRows(catalogue(), { ...EMPTY_QUERY, text: "zzz" })).toEqual([]);
  });
});

describe("the select filters", () => {
  it("matches the venue exactly, so one venue does not catch a longer name", () => {
    const rows = filterRows(catalogue(), { ...EMPTY_QUERY, dex: "meteora" });

    expect(poolsOf(rows)).toEqual(["BBB"]);
  });

  it("treats a missing venue as its own value, not as a match for everything", () => {
    // `null` is a recorded absence. A filter for it must select the rows that have none.
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, dex: "" }))).toHaveLength(4);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, dex: "raydium-clmm" }))).toEqual(["AAA"]);
  });

  it("filters by mechanism, including the unrecorded one", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "clmm" }))).toEqual(["AAA", "CCC"]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "unknown" }))).toEqual(["BBB"]);
  });

  it("filters by capability state", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, capability: "simulation-available" }))).toEqual([
      "AAA",
    ]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, capability: "research-only" }))).toEqual([
      "BBB",
      "CCC",
    ]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, capability: "data-unavailable" }))).toEqual([
      "DDD",
    ]);
  });

  it("filters by whether a recording exists", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, coverage: "hourly" }))).toEqual(["AAA", "BBB"]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, coverage: "basis" }))).toEqual(["BBB"]);
  });

  it("applies every part of the query at once", () => {
    const rows = filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "clmm", coverage: "exit", text: "usdt" });

    expect(poolsOf(rows)).toEqual(["CCC"]);
  });

  it("returns nothing when two clauses contradict each other", () => {
    expect(filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "cp", dex: "raydium-clmm" })).toEqual([]);
  });
});

describe("the option lists", () => {
  it("offers each venue that exists, most common first, and never a blank option", () => {
    // The blank value is the `<select>`'s own "All". A pool with no recorded venue must
    // appear under its own label, not as an unlabelled option that selects everything.
    const options = filterOptions(catalogue()).dex;

    expect(options.map((option) => option.value)).toEqual([
      "meteora",
      "none",
      "pancakeswap-v3-solana",
      "raydium-clmm",
    ]);
    expect(options.every((option) => option.value !== "")).toBe(true);
  });

  it("labels each venue with its product name, never the wire id", () => {
    // The filter and the card read one table, in `card-links.ts`. A filter that printed
    // `pancakeswap-v3-solana` would look like a log file next to a card that said
    // "PancakeSwap v3" — and two tables would eventually disagree.
    const labels = Object.fromEntries(
      filterOptions(catalogue()).dex.map((option) => [option.value, option.label]),
    );

    expect(labels["raydium-clmm"]).toBe("Raydium CLMM");
    expect(labels["meteora"]).toBe("Meteora");
    expect(labels["pancakeswap-v3-solana"]).toBe("PancakeSwap v3");
    expect(labels["none"]).toBe("Venue not recorded");
  });

  it("shows a venue nobody has mapped rather than hiding it", () => {
    // An unmapped venue is still a recorded fact. The label falls back to the id, which
    // is obviously unmapped and therefore obviously incomplete. Two venues are needed
    // because a single-venue group is dropped for not discriminating.
    const rows = [
      rowOf({ pool: "ZZZ", dex: "some-new-dex", type: "clmm" }),
      rowOf({ pool: "YYY", dex: "orca", type: "clmm" }),
    ];
    const labels = Object.fromEntries(
      filterOptions(rows).dex.map((option) => [option.value, option.label]),
    );

    expect(labels["some-new-dex"]).toBe("some-new-dex");
    expect(labels["orca"]).toBe("Orca");
  });

  it("selects the pools with no recorded venue when that option is chosen", () => {
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, dex: "none" }))).toEqual(["DDD"]);
  });

  it("keeps a recorded 'unknown' mechanism apart from a pool with no snapshot", () => {
    // "Mechanism not recorded" is the pool's own record being incomplete; "Mechanism
    // unknown" is Ambang holding no file. A filter that merged them would answer a
    // question the reader did not ask.
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "unknown" }))).toEqual(["BBB"]);
    expect(poolsOf(filterRows(catalogue(), { ...EMPTY_QUERY, mechanism: "none" }))).toEqual(["DDD"]);
  });

  it("labels the mechanism options in words rather than wire values", () => {
    const labels = filterOptions(catalogue()).mechanism.map((option) => option.label);

    // One pool recorded `unknown`, one has no snapshot at all, and two are `clmm`, so
    // the group discriminates and carries three labels — each a different fact. The
    // order is by frequency and is asserted elsewhere; what matters here is that no
    // wire value reaches the screen and no two cases share a label.
    expect(labels.slice().sort()).toEqual([
      "Concentrated liquidity",
      "Mechanism not recorded",
      "Mechanism unknown",
    ]);
  });

  it("drops a group that cannot discriminate", () => {
    // Every row shares one venue, so a venue filter would return the whole list for
    // every choice. Offering it would be a control that does nothing.
    const rows = [
      rowOf({ pool: "AAA", dex: "orca", type: "clmm" }),
      rowOf({ pool: "BBB", dex: "orca", type: "cp" }),
    ];

    expect(filterOptions(rows).dex).toEqual([]);
  });

  it("drops a group with a single value even when the rows are many", () => {
    const rows = [
      rowOf({ pool: "AAA", type: "clmm" }),
      rowOf({ pool: "BBB", type: "clmm" }),
      rowOf({ pool: "CCC", type: "clmm" }),
    ];

    expect(filterOptions(rows).mechanism).toEqual([]);
  });

  it("keeps a coverage group only when some pool has it and some does not", () => {
    const options = filterOptions(catalogue()).coverage;

    // `exit` is on two of four and `hourly` on two of four, so both discriminate. `basis`
    // is on one, so it also discriminates. A field every pool shared would not appear.
    expect(options.map((option) => option.value).sort()).toEqual(["basis", "exit", "hourly"]);
  });

  it("offers no coverage group when every pool has the same recordings", () => {
    const rows = [
      rowOf({ pool: "AAA", type: "clmm", coverage: { hourly: true, basis: true, exit: true } }),
      rowOf({ pool: "BBB", type: "clmm", coverage: { hourly: true, basis: true, exit: true } }),
    ];

    expect(filterOptions(rows).coverage).toEqual([]);
  });

  it("offers nothing at all for an empty catalogue", () => {
    const options = filterOptions([]);

    expect(options.dex).toEqual([]);
    expect(options.mechanism).toEqual([]);
    expect(options.capability).toEqual([]);
    expect(options.coverage).toEqual([]);
  });

  it("labels the capability options with the product's own words", () => {
    const options = filterOptions(catalogue()).capability;
    const labels = options.map((option) => option.label);

    expect(labels).toContain("Simulation available");
    expect(labels).toContain("Research only");
  });
});

describe("isFiltered", () => {
  it("is false for the empty query and for whitespace only", () => {
    expect(isFiltered(EMPTY_QUERY)).toBe(false);
    expect(isFiltered({ ...EMPTY_QUERY, text: "   " })).toBe(false);
  });

  it("is true for any clause that is set", () => {
    expect(isFiltered({ ...EMPTY_QUERY, text: "a" })).toBe(true);
    expect(isFiltered({ ...EMPTY_QUERY, dex: "orca" })).toBe(true);
    expect(isFiltered({ ...EMPTY_QUERY, coverage: "exit" })).toBe(true);
  });
});

describe("the order of the cards", () => {
  it("puts the largest TVL first", () => {
    expect(poolsOf(sortRows(catalogue()))).toEqual(["CCC", "AAA", "BBB", "DDD"]);
  });

  it("orders a row with no snapshot last rather than first", () => {
    // A missing TVL must not sort as zero, which would put the pool nobody has data for
    // above a pool with real liquidity.
    const rows = sortRows(catalogue());

    expect(rows.at(-1)?.entry.pool).toBe("DDD");
  });

  it("breaks a tie by address, so the order is total and stable", () => {
    const rows = [
      rowOf({ pool: "ZZZ", type: "clmm", reserveInUsd: "1000" }),
      rowOf({ pool: "AAA", type: "clmm", reserveInUsd: "1000" }),
    ];

    expect(poolsOf(sortRows(rows))).toEqual(["AAA", "ZZZ"]);
  });

  it("does not mutate the list it was given", () => {
    const rows = catalogue();
    const before = poolsOf(rows);

    sortRows(rows);

    expect(poolsOf(rows)).toEqual(before);
  });

  it("reports TVL as a number, and as -1 when there is no snapshot", () => {
    const rows = catalogue();
    const noSnapshot = rowOf({ pool: "EEE", symbols: ["A", "B"] });

    expect(tvlOf(rows[0] as DiscoverRow)).toBe(5_000_000);
    expect(tvlOf(noSnapshot)).toBe(-1);
  });

  it("reports -1 for a snapshot whose reserve is not a number", () => {
    const row = rowOf({ pool: "AAA", type: "clmm", reserveInUsd: "not-a-number" });

    expect(tvlOf(row)).toBe(-1);
  });
});

describe("recordedDates", () => {
  it("lists one pool's days, newest first", () => {
    const entries: readonly SnapshotIndexEntry[] = [
      entryOf({ pool: "AAA", date: "2026-12-02" }),
      entryOf({ pool: "AAA", date: "2026-12-04" }),
      entryOf({ pool: "BBB", date: "2026-12-03" }),
    ];

    expect(recordedDates(entries, "AAA").map((entry) => entry.date)).toEqual(["2026-12-04", "2026-12-02"]);
  });

  it("returns nothing for a pool the catalogue does not name", () => {
    expect(recordedDates([entryOf({ pool: "AAA" })], "ZZZ")).toEqual([]);
  });

  it("does not mutate the index it was given", () => {
    const entries = [entryOf({ pool: "AAA", date: "2026-12-02" }), entryOf({ pool: "AAA", date: "2026-12-04" })];
    const before = entries.map((entry) => entry.date);

    recordedDates(entries, "AAA");

    expect(entries.map((entry) => entry.date)).toEqual(before);
  });
});
