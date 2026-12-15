/**
 * Turning matched pools into a comparison.
 *
 * ## Why this is a module and not the body of the hook
 *
 * Fetching the live record for each pool and composing the comparison is one job with no
 * React in it: it takes rows and recorded mints, and returns a finished comparison or a
 * sentence saying why there is none. Keeping it out of the hook means a test can assert the
 * composition without mounting a component, and the hook keeps only the state machine.
 *
 * ## Why a failed live fetch does not fail the comparison
 *
 * The committed snapshot is still readable, so the comparison still has real data. A bridge
 * that is unreachable is a fact about this deployment, and the honest result is a table
 * where the market metrics say the market data could not be read — not an error that
 * discards the committed evidence.
 */
import { fetchLivePool } from "../../state/market-client.js";
import { compareAcrossSides, verifyIdentity } from "./cross-venue-comparison.js";
import { allAbsent, mergeMetricSets } from "./cross-venue-metric-shape.js";
import { catalogueMetrics } from "./cross-venue-catalogue-metrics.js";
import { buildLiveSide, matchesLive, mergeMints } from "./cross-venue-live-side.js";
import { marketMetrics } from "./cross-venue-live-metrics.js";
import { METRIC_KEYS } from "./cross-venue-metric-keys.js";
import { matchPoolsToPair } from "./cross-venue-pairs.js";
import type { IdentityVerdict, PoolMints } from "./cross-venue-comparison.js";
import type { ComparableMetric } from "./cross-venue-comparability.js";
import type { MetricSet, ObservedMetric } from "./cross-venue-metric-shape.js";
import type { MetricKey } from "./cross-venue-metric-keys.js";
import type { TokenPair } from "./cross-venue-pairs.js";
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";
import type { DiscoverRow } from "../discover/discover-rows.js";
import type { MarketResult } from "../../state/market-client.js";

/**
 * Where a side's evidence came from.
 *
 * Two values, not a boolean, because the difference is not "real or not": a live side carries
 * provider figures that a committed side does not (a current price, liquidity, 24h volume) and
 * lacks things a committed side has (a recorded mechanism, a fee tier, a recorded series). A
 * reader comparing across the two needs to know which column is which, so the table prints it.
 */
export type SideSource = "committed" | "live";

/** One pool's side of the comparison. */
export type PoolSide = {
  readonly poolAddress: string;
  readonly poolName: string;
  readonly dexName: string;
  /** `snapshot.pool.type`, or `null` when no snapshot was readable. */
  readonly mechanism: string | null;
  /** This side's own reading of each metric, for the cell it prints. */
  readonly readings: Readonly<Record<MetricKey, ObservedMetric>>;
  /** Committed catalogue record, or read live from the market service. */
  readonly source: SideSource;
};

/** One metric row: the verdict, and the reason it carries. */
export type MetricRow = {
  readonly key: MetricKey;
  readonly verdict: ComparableMetric;
};

export type CrossVenueComparison = {
  readonly base: string;
  readonly quote: string;
  readonly sides: readonly PoolSide[];
  /** Metric rows in display order. */
  readonly rows: readonly MetricRow[];
  readonly identity: IdentityVerdict;
};

/** The comparison, or the sentence explaining why there is none. */
export type ComparisonOutcome =
  | { readonly ok: true; readonly comparison: CrossVenueComparison }
  | { readonly ok: false; readonly error: string };

/** The live record for one pool, or the sentence explaining why there is none. */
type LiveOutcome = {
  readonly record: MarketPoolRecord | null;
  readonly reason: string;
};

/** Read one settled live result into a record-or-reason. */
function readLiveResult(
  settled: PromiseSettledResult<MarketResult<MarketPoolRecord>> | undefined,
): LiveOutcome {
  if (settled === undefined) {
    return { record: null, reason: "No live market result was returned for this pool." };
  }

  if (settled.status === "rejected") {
    const error: unknown = settled.reason;
    return { record: null, reason: error instanceof Error ? error.message : String(error) };
  }

  if (!settled.value.ok) return { record: null, reason: settled.value.error };

  return { record: settled.value.data, reason: "" };
}

/**
 * What is known about one pool, from its committed snapshot and its live record.
 *
 * A merge rather than a replacement, because the two sources carry different metrics: a
 * failed bridge call must not erase the fee tier and the recorded series, and a snapshot
 * with no fee tier must not erase a live one.
 */
function sideMetrics(row: DiscoverRow, live: LiveOutcome): MetricSet {
  const committed = catalogueMetrics(row);
  const market = live.record === null ? allAbsent(live.reason) : marketMetrics(live.record);
  return mergeMetricSets(committed, market);
}

/** The venue name: the live record's own, else the catalogue's, else unnamed. */
function dexNameOf(row: DiscoverRow, live: LiveOutcome): string {
  if (live.record?.dex.present === true) return live.record.dex.value;
  return row.entry.dex ?? "Unknown venue";
}

/** One row per metric, each compared across every side. */
function buildRows(sides: readonly PoolSide[], identity: IdentityVerdict): readonly MetricRow[] {
  return METRIC_KEYS.map((key) => ({
    key,
    verdict: compareAcrossSides({
      key,
      readings: sides.map((side) => side.readings[key]),
      identity,
    }),
  }));
}

/** One pool's side, assembled from its row and its live outcome. */
function buildSide(row: DiscoverRow, live: LiveOutcome): PoolSide {
  return {
    poolAddress: row.entry.pool,
    poolName: row.entry.name,
    dexName: dexNameOf(row, live),
    mechanism: row.snapshot?.pool.type ?? null,
    readings: sideMetrics(row, live),
    source: "committed",
  };
}

/**
 * Every side of one pair: the committed pools, plus any live pool that names the same pair.
 *
 * ## Why the live pool is not just another `DiscoverRow`
 *
 * It has no row. It has a market record — a pair, a venue and figures — and nothing else, so it
 * cannot be filtered by `matchPoolsToPair` (which reads `row.symbols`) or built by `buildSide`
 * (which reads a snapshot). Both are done here, against the record, and the resulting side says
 * `source: "live"` so the table can tell the reader which column came from which.
 *
 * ## Why a live pool already in the catalogue is dropped
 *
 * A pool the catalogue holds *and* the reader arrived from would otherwise appear twice: once
 * from `matched`, once from the live candidates. The committed side is kept because it carries
 * strictly more — a recorded mechanism, a fee tier and a series — and the live figures are
 * already merged into it by `sideMetrics`.
 */
function collectSides(
  matched: readonly DiscoverRow[],
  lives: readonly LiveOutcome[],
  liveCandidates: readonly MarketPoolRecord[],
  pair: TokenPair,
): readonly PoolSide[] {
  const committed = matched.map((row, index) => buildSide(row, lives[index]!));
  const already = new Set(committed.map((side) => side.poolAddress));

  const extra = liveCandidates
    .filter((record) => !already.has(record.poolAddress) && matchesLive(record, pair))
    .map(buildLiveSide);

  return [...committed, ...extra];
}

/**
 * Fetch the live record for every matched pool and compose the comparison.
 *
 * A pair with no matching pool at all is reported as an error, because the pair list is built
 * from the catalogue: a pair that matches nothing means the catalogue changed between the
 * picker rendering and the click. A pair with exactly one matching pool is *not* an error —
 * `verifyIdentity` refuses it with its own sentence, which is the honest answer.
 *
 * `liveCandidates` are pools the reader brought with them (a live pool page linking here). They
 * are already-read records rather than addresses, so no metered call is spent on them.
 */
export async function comparePair(
  rows: readonly DiscoverRow[],
  pair: TokenPair,
  mints: PoolMints,
  liveCandidates: readonly MarketPoolRecord[] = [],
): Promise<ComparisonOutcome> {
  const matched = matchPoolsToPair(rows, pair);
  const matchingLive = liveCandidates.filter((record) => matchesLive(record, pair));

  if (matched.length === 0 && matchingLive.length === 0) {
    return { ok: false, error: `No pool matches ${pair.base} / ${pair.quote}.` };
  }

  const settled = await Promise.allSettled(matched.map((row) => fetchLivePool(row.entry.pool)));
  const lives = settled.map(readLiveResult);
  const sides = collectSides(matched, lives, matchingLive, pair);

  const identity = verifyIdentity(
    sides.map((side) => side.poolAddress),
    mergeMints(mints, matchingLive),
  );

  return {
    ok: true,
    comparison: {
      base: pair.base,
      quote: pair.quote,
      sides,
      rows: buildRows(sides, identity),
      identity,
    },
  };
}
