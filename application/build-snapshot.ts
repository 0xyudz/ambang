/**
 * Fetches one pool's history and freezes it into a verifiable snapshot.
 *
 * This is the only place a snapshot is produced. Everything downstream — the
 * engine, the receipt, `scripts/verify.mjs` — reads what this function wrote, so
 * the order of its steps is the order of the evidence chain:
 *
 *     getPool -> fee chain -> page history -> map -> trim -> hash
 *
 * ## Three decisions worth stating
 *
 * **1. The window is aligned to the UTC day.** `targetDays` means days, so the
 * window starts at `floor(now / 86400) * 86400 - targetDays * 86400` rather than
 * at "now minus N times 24 hours". Two runs on the same UTC day therefore cover
 * the same candles, which is what makes a day's snapshot comparable to the next
 * day's. An unaligned window would silently shift the whole series by the hour
 * the cron job happened to fire.
 *
 * **2. The fee override is not a snapshot input.** `resolveFeeTier` takes an
 * override, and this function passes `null` on purpose. A snapshot records what
 * the *venue* is believed to charge; a user's stated fee is a simulation
 * parameter and belongs in the receipt's `params.feeTier`. If the override were
 * baked in, one pool would have as many snapshots as it has users, and none of
 * them would be the pool's.
 *
 * **3. A short series is recorded, a tiny one is refused.** A pool with 90 days
 * of history is usable and the UI warns about it; the candle count in the
 * snapshot and in the index *is* that record. Below `MIN_CANDLES` there is
 * nothing to measure, so it throws rather than producing a confident-looking
 * result from 20 data points.
 */
import type { AmbangConfig } from "../core/types/config.js";
import type { Candle } from "../core/types/candle.js";
import type { PoolMeta } from "../core/types/pool-meta.js";
import type { Snapshot } from "../core/types/snapshot.js";
import type { Hasher } from "../core/hash/digest.js";
import { digestWith } from "../core/hash/digest.js";
import type { ApiClient } from "../adapters/coingecko/client.js";
import { createRecordingClient } from "../adapters/coingecko/recording-client.js";
import { getPool } from "../adapters/coingecko/endpoints/pools.js";
import { fetchOhlcvRange } from "../adapters/coingecko/endpoints/ohlcv.js";
import { assertDailyRangeComplete } from "./daily-range-complete.js";
import { mapCandles } from "../adapters/coingecko/mappers/ohlcv.js";
import { mapPool, readPoolDex } from "../adapters/coingecko/mappers/pool.js";
import type { RawPoolResource } from "../adapters/coingecko/mappers/pool.js";
import { resolveFeeTier } from "../adapters/coingecko/mappers/fee-tier.js";
import { seriesSpecFor } from "../adapters/coingecko/series-specs.js";

/**
 * The snapshot format version.
 *
 * A code constant, not a `config.json` value. It describes the shape this
 * builder emits, so it must change in the same commit as the shape — a config
 * file that could disagree with the code would be a way to label new JSON as old.
 */
export const SNAPSHOT_SCHEMA_VERSION = "1.0.0";

/** Below this, a range simulation is arithmetic on noise. */
export const MIN_CANDLES = 30;

const NETWORK = "solana";
const SECONDS_PER_DAY = 86_400;
/** A `limit=1000` day request returns roughly six months, so this is generous. */
const DAYS_PER_PAGE = 180;

export type BuildSnapshotDeps = {
  readonly client: ApiClient;
  readonly config: AmbangConfig;
  readonly hasher: Hasher;
  readonly now: () => string;
  readonly targetDays: number;
};

type PoolDetailResponse = { readonly data?: RawPoolResource };

export async function buildSnapshot(
  deps: BuildSnapshotDeps,
  poolAddress: string,
): Promise<Snapshot> {
  assertTargetDays(deps.targetDays);

  const fetchedAt = deps.now();
  const recorder = createRecordingClient(deps.client, deps.now);
  const pool = await readPoolMeta(deps, recorder.client, poolAddress);
  const day = await readSeries(deps, recorder.client, poolAddress, fetchedAt);

  if (day.length < MIN_CANDLES) {
    throw new Error(
      `buildSnapshot: ${poolAddress} has only ${day.length} candles in the last ` +
        `${deps.targetDays} days, and at least ${MIN_CANDLES} are needed. ` +
        "A simulation on a series this short would be arithmetic on noise.",
    );
  }

  // Hourly is best-effort: a pool too young to have it is still a valid pool,
  // and refusing the whole snapshot would make every new pool unrecordable. The
  // failure is recorded in provenance by the recorder itself, so a reader can
  // tell "not fetched" from "fetched and empty".
  const hour = await readHourSeries(deps, recorder.client, poolAddress, fetchedAt);

  return seal(deps.hasher, {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    network: NETWORK,
    pool,
    fetchedAt,
    provenance: recorder.calls(),
    series: hour === null ? { day } : { day, hour },
  });
}

/** Attaches the hash last, over everything except the hash itself. */
function seal(hasher: Hasher, payload: Omit<Snapshot, "canonicalHash">): Snapshot {
  return { ...payload, canonicalHash: digestWith(hasher, payload) };
}

async function readPoolMeta(
  deps: BuildSnapshotDeps,
  client: ApiClient,
  poolAddress: string,
): Promise<PoolMeta> {
  const result = await getPool(client, NETWORK, poolAddress);
  if (!result.ok) {
    throw new Error(
      `buildSnapshot: no pool found at ${poolAddress} ` +
        `(status ${result.status}: ${result.error}). ` +
        "Check the address: the pool endpoint needs the raw on-chain address, not the solana_-prefixed id.",
    );
  }

  const raw = (result.data as PoolDetailResponse).data;
  if (raw === undefined) {
    throw new Error(`buildSnapshot: ${poolAddress} returned a body with no data object.`);
  }

  const dex = readPoolDex(raw);
  const feeTier = resolveFeeTier({
    raw: raw.attributes?.pool_fee_percentage,
    dex,
    config: deps.config.feeTier,
    override: null,
  });

  return mapPool(raw, { feeTier, poolTypeByDex: deps.config.poolTypeByDex });
}

/**
 * Pages the daily series back to the start of the window and trims to it.
 *
 * The trim is necessary, not cosmetic: paging stops when a page *reaches* the
 * target, so the final page usually overshoots by up to six months of rows. Left
 * in, the series would be longer than `targetDays` and every rolling statistic
 * would silently use more history than the user asked for.
 *
 * `closedDaysOnly` then drops the day in progress. See its comment for why that
 * row is not merely unhelpful but actively misleading.
 */
async function readSeries(
  deps: BuildSnapshotDeps,
  client: ApiClient,
  poolAddress: string,
  fetchedAt: string,
): Promise<readonly Candle[]> {
  const oldestWantedTs = windowStart(fetchedAt, deps.targetDays);
  const range = await fetchOhlcvRange(client, {
    network: NETWORK,
    pool: poolAddress,
    timeframe: "day",
    oldestWantedTs,
    maxPages: Math.ceil(deps.targetDays / DAYS_PER_PAGE) + 2,
  });

  assertDailyRangeComplete(range, poolAddress, deps.targetDays);

  const inWindow = mapCandles(range.rows).filter((candle) => candle[0] >= oldestWantedTs);
  return closedDaysOnly(inWindow, fetchedAt);
}

/**
 * Pages the hourly series, or returns `null` when the pool has none.
 *
 * Unlike the daily series this does not throw on a short result. The hourly
 * window is a **comparison** input, not the primary one: when it is absent the
 * Resolution Gap feature reports that it cannot run, which is a truthful answer.
 * Throwing here would instead make the whole pool unrecordable, and a young pool
 * with good daily data would disappear from the product entirely.
 *
 * `closedDaysOnly` is not applied. It drops rows from the UTC day in progress,
 * which is right for a daily series where that row is a partial day. An hourly
 * row is a complete hour regardless of which day it falls in, so dropping the
 * current day would throw away up to 24 usable hours.
 */
async function readHourSeries(
  deps: BuildSnapshotDeps,
  client: ApiClient,
  poolAddress: string,
  fetchedAt: string,
): Promise<readonly Candle[] | null> {
  const spec = seriesSpecFor("hour");
  const oldestWantedTs = windowStart(fetchedAt, deps.targetDays);
  try {
    const range = await fetchOhlcvRange(client, {
      network: NETWORK,
      pool: poolAddress,
      timeframe: spec.timeframe,
      oldestWantedTs,
      maxPages: spec.maxPages,
    });
    const candles = mapCandles(range.rows);
    return candles.length === 0 ? null : candles;
  } catch {
    // A pool without hourly history is a normal pool. The recorder already
    // captured the failing status, so the absence is evidenced rather than
    // silent.
    return null;
  }
}

/**
 * Picks the candles that describe **completed** UTC days.
 *
 * The last row the API returns is the day in progress. Measured on the recorded
 * fixture: the 2026-12-02 row carried 35.3M of volume at 14:28 UTC, while the
 * closed days around it carried 78M–124M. Keeping that row would hand the engine
 * a day whose volume is still accumulating, and G1 already showed what a partial
 * candle does — the same pool's ratio moved from 1.0340 to 0.3590 when the
 * incomplete row was included (see docs/gates.md).
 *
 * So the series ends at the last closed day. That also makes a day's snapshot
 * stable: the data stops changing once the day is over, so re-running the cron
 * later the same day produces the same series rather than a slightly different
 * one.
 */
export function closedDaysOnly(day: readonly Candle[], fetchedAt: string): readonly Candle[] {
  const currentDayStart = utcDayStart(fetchedAt);
  return day.filter((candle) => candle[0] < currentDayStart);
}

/** Unix seconds at 00:00 UTC of the day `iso` falls in. */
export function utcDayStart(iso: string): number {
  const milliseconds = Date.parse(iso);
  if (Number.isNaN(milliseconds)) {
    throw new RangeError(
      `utcDayStart: ${JSON.stringify(iso)} is not a parseable ISO8601 timestamp.`,
    );
  }
  return Math.floor(milliseconds / 1000 / SECONDS_PER_DAY) * SECONDS_PER_DAY;
}

/** Unix seconds at the start of the window, aligned to the UTC day. */
export function windowStart(fetchedAt: string, targetDays: number): number {
  return utcDayStart(fetchedAt) - targetDays * SECONDS_PER_DAY;
}

function assertTargetDays(targetDays: number): void {
  if (!Number.isInteger(targetDays) || targetDays <= 0) {
    throw new RangeError(
      `buildSnapshot: targetDays must be a positive integer, got ${String(targetDays)}.`,
    );
  }
}
