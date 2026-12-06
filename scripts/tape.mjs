/**
 * Records one day of a pool's trade tape as a compact price histogram.
 *
 * Run with `npm run tape -- <pool> <date> [--force]`.
 *
 * ## Why a histogram and not the trades
 *
 * A single Orca day is 120,000 trades in 400 pages, and storing them would put a
 * 30 MB fixture in the repository to answer one question: how much volume traded
 * inside a band. The histogram answers that for **any** band, and it is a lossless
 * aggregate at the resolution that matters — a bucket is 0.01% of the day's open,
 * which is a hundred times finer than the narrowest range the product offers.
 *
 * ## The three corrections this script now makes, all measured
 *
 *   1. **Orientation.** Every row carries two USD prices, one per token. Reading
 *      `price_from_in_usd` on every row put the quote token's $1.00 into half the
 *      buckets of a $70 series. `buildTape` decides the side from the token
 *      addresses and reads the base token's price.
 *   2. **The day boundary.** `to` is inclusive to the exact timestamp, so asking
 *      for `12-03..12-04` returns rows stamped `12-04T00:00:00Z`. On Orca that was
 *      21 rows and $22,507 of another day's volume. `buildTape` filters on the
 *      timestamp as well.
 *   3. **Anomalous trades.** `include_anomalous` defaults to `false`, so the old
 *      `anomalous: 0` was a fact about the request. The recorder now asks for them
 *      and excludes them itself, so the count is evidence.
 *
 * ## Why the pair comes from `data/tokens.json`
 *
 * Orientation needs the pool's base and quote **mints**, and the tape endpoint
 * does not return them. They are recorded once by `npm run tokens`. A pool with no
 * recorded pair is refused rather than recorded with a guessed orientation.
 *
 * ## Why an existing tape is never replaced by default
 *
 * A tape is evidence: a figure on screen was derived from it. `writeTape` refuses
 * to overwrite, and this script passes `force` only when the caller asks for it.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { getTradesRange } from "../adapters/coingecko/endpoints/trades.ts";
import { readSnapshot } from "../adapters/storage/snapshot-reader.ts";
import { writeTape } from "../adapters/storage/tape-writer.ts";
import { buildTape } from "../core/engine/tape/tape-build.ts";
import { tapeCoverage } from "../core/engine/tape/tape-coverage.ts";
import { dayAfter } from "../core/engine/tape/tape-window.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const ENV_PATH = path.join(ROOT, ".env");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
const NETWORK = "solana";
const PER_PAGE = 300;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function readApiKey() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  return key;
}

function readArgs() {
  const argv = process.argv.slice(2);
  const [pool, date] = argv.filter((arg) => !arg.startsWith("--"));
  if (!pool || !date) {
    throw new Error("usage: npm run tape -- <pool> <YYYY-MM-DD> [--force]");
  }
  return { pool, date, force: argv.includes("--force") };
}

/** The pool's base and quote mints, as recorded by `npm run tokens`. */
function pairOf(pool) {
  const file = path.join(DATA_DIR, "tokens.json");
  if (!existsSync(file)) {
    throw new Error(`no ${file}; run \`npm run tokens\` first, because orientation needs the mints`);
  }

  const tokens = JSON.parse(readFileSync(file, "utf8"));
  const row = (tokens.pools ?? []).find((entry) => entry.pool === pool);
  if (row === undefined) {
    throw new Error(
      `data/tokens.json records no base/quote mints for ${pool}. Without them every trade ` +
        "would have to be oriented by guesswork, so the tape is refused. Re-run `npm run tokens`.",
    );
  }

  return { baseMint: row.baseMint, quoteMint: row.quoteMint };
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
      includeAnomalous: true,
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

/** The tape object, assembled from the build and the candle it is measured against. */
function tapeOf({ pool, date, fetched, build, candle }) {
  return {
    schemaVersion: 2,
    network: NETWORK,
    pool,
    date,
    fetchedAt: new Date().toISOString(),
    complete: fetched.complete,
    pages: fetched.pages,
    trades: fetched.trades.length,
    exclusions: build.exclusions,
    orientation: build.orientation,
    span: { firstTs: build.firstTs, lastTs: build.lastTs },
    candle: {
      open: candle[1],
      high: candle[2],
      low: candle[3],
      close: candle[4],
      volumeUsd: candle[5],
    },
    histogram: {
      anchor: candle[1],
      minPrice: build.buckets.minPrice,
      bucketPrice: build.buckets.bucketPrice,
      volumes: build.buckets.volumes,
    },
  };
}

/** The recording summary, so the operator sees the coverage cause and not just a ratio. */
function report(tape, build, file) {
  const coverage = tapeCoverage({
    tapeVolumeUsd: build.buckets.volume,
    candleVolumeUsd: tape.candle.volumeUsd,
    complete: tape.complete,
  });
  const pct = coverage.ratio === null ? "n/a" : `${(coverage.ratio * 100).toFixed(2)}%`;

  return [
    `wrote ${file}`,
    `  pages=${tape.pages} complete=${tape.complete} trades=${tape.trades} used=${build.used}`,
    `  exclusions: ${JSON.stringify(tape.exclusions)}`,
    `  orientation: base=${tape.orientation.base} quote=${tape.orientation.quote}`,
    `  tapeVolume=$${build.buckets.volume.toFixed(2)} candleVolume=$${tape.candle.volumeUsd.toFixed(2)}`,
    `  coverage=${pct} cause=${coverage.cause}` +
      (coverage.exceededOne ? ` excess=$${(build.buckets.volume - tape.candle.volumeUsd).toFixed(2)}` : ""),
    `  span=${tape.span.firstTs} .. ${tape.span.lastTs}`,
    `  buckets=${tape.histogram.volumes.length}`,
  ].join("\n");
}

async function run() {
  const { pool, date, force } = readArgs();
  const config = JSON.parse(readFileSync(path.join(ROOT, "config", "config.json"), "utf8"));

  const { candle, snapshotDate } = snapshotWithCandle(pool, date);
  const pair = pairOf(pool);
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

  const build = buildTape({
    trades: fetched.trades,
    baseMint: pair.baseMint,
    quoteMint: pair.quoteMint,
    date,
    anchor: candle[1],
  });

  const tape = tapeOf({ pool, date, fetched, build, candle });
  const file = writeTape(DATA_DIR, tape, { force });
  console.log(report(tape, build, file));
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
