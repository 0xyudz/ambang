/**
 * Records one day of a pool's trade tape as a compact price histogram.
 *
 * Run with `npm run tape -- <pool> <date>`.
 *
 * ## Why a histogram and not the trades
 *
 * A single Orca day is 120,000 trades in 400 pages, and storing them would put a
 * 30 MB fixture in the repository to answer one question: how much volume traded
 * inside a band. The histogram answers that for **any** band, and it is a lossless
 * aggregate at the resolution that matters — a bucket is 0.01% of the day's open,
 * which is a hundred times finer than the narrowest range the product offers.
 *
 * ## Why coverage is recorded rather than assumed
 *
 * The API pages 300 trades at a time and one Orca day needs more pages than the
 * per-run quota allows, so the recorded tape is a **prefix**, not the whole day.
 * The file therefore carries the page count, the trade count, the tape's own
 * volume, the candle's volume, and the span the tape covers. Every figure derived
 * from it is a lower bound, and the UI says "at least" for exactly this reason.
 *
 * ## Why anomalous trades are excluded and counted
 *
 * `is_anomalous` marks trades the API itself flags as unusable. Counting their
 * volume would inflate the measured fee, and silently dropping them would hide
 * that the tape was filtered. They are excluded and their count is recorded.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { getTradesRange } from "../adapters/coingecko/endpoints/trades.ts";
import { readSnapshot } from "../adapters/storage/snapshot-reader.ts";
import { writeTape } from "../adapters/storage/tape-writer.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const ENV_PATH = path.join(ROOT, ".env");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
const NETWORK = "solana";
const PER_PAGE = 300;
const BUCKET_FRACTION = 0.0001;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function readApiKey() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  return key;
}

function readArgs() {
  const [pool, date] = process.argv.slice(2);
  if (!pool || !date) throw new Error("usage: npm run tape -- <pool> <YYYY-MM-DD>");
  return { pool, date };
}

/** The next calendar day, because the endpoint requires `from < to`. */
function dayAfter(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

async function fetchTape(client, pool, date, maxPages) {
  const trades = [];
  let cursor = null;
  let pages = 0;
  let complete = false;

  for (let page = 1; page <= maxPages; page += 1) {
    const result = await getTradesRange(client, NETWORK, pool, {
      from: date,
      to: dayAfter(date),
      perPage: PER_PAGE,
      cursor,
    });
    if (!result.ok) throw new Error(`page ${page} failed: ${result.status} ${result.error}`);

    const rows = (result.data.data ?? []).map((row) => row.attributes ?? row);
    trades.push(...rows);
    pages = page;
    cursor = result.data.meta?.next_cursor ?? null;
    if (cursor === null || rows.length === 0) {
      complete = true;
      break;
    }
  }

  return { trades, pages, complete };
}

/** Volume by price bucket, indexed from `minPrice`. */
function histogram(trades, anchor) {
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let anomalous = 0;
  let volume = 0;

  for (const trade of trades) {
    const price = Number(trade.price_from_in_usd);
    const tradeVolume = Number(trade.volume_in_usd);
    if (!Number.isFinite(price) || !Number.isFinite(tradeVolume) || price <= 0) continue;
    if (trade.is_anomalous === true) {
      anomalous += 1;
      continue;
    }
    minPrice = Math.min(minPrice, price);
    maxPrice = Math.max(maxPrice, price);
    volume += tradeVolume;
  }

  if (!Number.isFinite(minPrice)) return null;

  const bucketPrice = anchor * BUCKET_FRACTION;
  const count = Math.floor((maxPrice - minPrice) / bucketPrice) + 1;
  const volumes = new Array(count).fill(0);

  for (const trade of trades) {
    const price = Number(trade.price_from_in_usd);
    const tradeVolume = Number(trade.volume_in_usd);
    if (!Number.isFinite(price) || !Number.isFinite(tradeVolume) || price <= 0) continue;
    if (trade.is_anomalous === true) continue;
    const index = Math.min(count - 1, Math.floor((price - minPrice) / bucketPrice));
    volumes[index] += tradeVolume;
  }

  return { minPrice, bucketPrice, volumes, volume, anomalous };
}

/**
 * Finds a snapshot for `pool` whose candle series contains `date`.
 *
 * The snapshot's own date is the day it was **fetched**, and the newest candle can
 * lag it by a day, so the two are not interchangeable. Asking for the tape of the
 * newest candle therefore has to search the snapshots rather than assume one.
 * Newest snapshot first, so a re-recorded day wins over the original.
 */
function snapshotWithCandle(pool, date) {
  const dir = path.join(DATA_DIR, "snapshots", pool);
  if (!existsSync(dir)) throw new Error(`no snapshots for ${pool}`);

  const dates = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""))
    .sort()
    .reverse();

  for (const snapshotDate of dates) {
    const snapshot = readSnapshot(DATA_DIR, pool, snapshotDate);
    const candle = snapshot.series.day.find(
      (row) => new Date(row[0] * 1000).toISOString().slice(0, 10) === date,
    );
    if (candle !== undefined) return { snapshot, snapshotDate, candle };
  }

  throw new Error(`no snapshot for ${pool} carries a daily candle for ${date}`);
}

async function run() {
  const { pool, date } = readArgs();
  const config = JSON.parse(
    (await import("node:fs")).readFileSync(path.join(ROOT, "config", "config.json"), "utf8"),
  );

  const { candle, snapshotDate } = snapshotWithCandle(pool, date);
  console.log(`tape for ${date}, candle from the ${snapshotDate} snapshot`);

  const limiter = createRateLimiter({
    requestsPerSecond: config.quota.requestsPerSecond,
    maxCalls: config.quota.maxCallsPerRun,
    now: () => Date.now(),
    sleep,
  });
  const client = createClient({
    apiKey: readApiKey(),
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: fetch,
    sleep,
  });

  console.log(`recording ${pool} ${date} (max ${config.quota.maxCallsPerRun} pages)`);
  let fetched;
  try {
    fetched = await fetchTape(client, pool, date, config.quota.maxCallsPerRun);
  } catch (error) {
    if (error instanceof QuotaExceededError) throw new Error("quota exhausted mid-record");
    throw error;
  }

  const anchor = candle[1];
  const buckets = histogram(fetched.trades, anchor);
  if (buckets === null) throw new Error("no usable trades in the recorded tape");

  const usable = fetched.trades.filter((trade) => trade.is_anomalous !== true);
  const firstTs = usable.length > 0 ? usable[0].block_timestamp : null;
  const lastTs = usable.length > 0 ? usable[usable.length - 1].block_timestamp : null;

  const tape = {
    schemaVersion: 1,
    network: NETWORK,
    pool,
    date,
    fetchedAt: new Date().toISOString(),
    /** `false` means the tape is a prefix and every derived figure is a lower bound. */
    complete: fetched.complete,
    pages: fetched.pages,
    trades: fetched.trades.length,
    anomalous: buckets.anomalous,
    span: { firstTs, lastTs },
    candle: { open: candle[1], high: candle[2], low: candle[3], close: candle[4], volumeUsd: candle[5] },
    histogram: {
      anchor,
      minPrice: buckets.minPrice,
      bucketPrice: buckets.bucketPrice,
      volumes: buckets.volumes,
    },
  };

  const file = writeTape(DATA_DIR, tape);
  const coverage = (100 * buckets.volume) / candle[5];
  console.log(
    `wrote ${file}\n  pages=${fetched.pages} complete=${fetched.complete} trades=${tape.trades} ` +
      `anomalous=${buckets.anomalous}\n  tapeVolume=$${buckets.volume.toFixed(0)} candleVolume=$${candle[5].toFixed(0)} ` +
      `coverage=${coverage.toFixed(2)}%\n  span=${firstTs} .. ${lastTs}\n  buckets=${buckets.volumes.length}`,
  );
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
