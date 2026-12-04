/**
 * The cron entry point: one snapshot per tracked pool, per day.
 *
 * Run with `npm run snapshot`. The `--import` flag in that npm script is
 * required — see `scripts/lib/ts-resolve.mjs` for why a plain `node` cannot
 * import this repo's TypeScript modules.
 *
 * ## What this script is responsible for
 *
 * `buildSnapshot` is pure orchestration over an `ApiClient`: it knows nothing
 * about `.env`, directories or process exit codes. This file owns exactly those
 * three things, which is why it is a script and not a use case.
 *
 * ## Why the tokenized-stock lane is recorded here
 *
 * `config/pools.json` and `config/stock-pools.json` are separate files because
 * they change for different reasons — the first is an operational list, the
 * second records which issuer tokenized which ticker. But they are recorded by
 * **one** run through **one** `buildSnapshot`: the lane is the same product on the
 * same model, and a second script would be a second place for the fee chain and
 * the UTC window alignment to drift apart.
 *
 * ## Failure policy
 *
 * One bad pool must not cost the other snapshots. Pools are attempted in order;
 * a failure is recorded and the run continues. Two exceptions stop the run:
 *
 *   - **Quota exhausted.** Continuing would either throw on every remaining pool
 *     or, worse, be allowed by a bug and burn the monthly limit. The remaining
 *     pools are reported as not attempted.
 *   - **Bad configuration.** Nothing can succeed, so failing fast beats 40
 *     identical error lines.
 *
 * The process exits 1 if anything failed, so cron alerts on a non-zero status
 * without having to parse the output.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadConfig } from "../config/load-config.ts";
import { loadPoolsFile } from "../config/load-pools.ts";
import { loadStockPoolsFile } from "../config/load-stock-pools.ts";
import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { sha256 } from "../adapters/storage/sha256.ts";
import { writeSnapshot, snapshotFilePath, snapshotDate } from "../adapters/storage/snapshot-writer.ts";
import { rebuildIndex } from "../adapters/storage/snapshot-index.ts";
import { buildSnapshot } from "../application/build-snapshot.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const ENV_PATH = path.join(ROOT, ".env");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function readApiKey() {
  if (existsSync(ENV_PATH)) {
    // Node's own parser, so quoted values and comments behave the same way the
    // rest of the toolchain expects. A hand-rolled split on "=" would break on
    // a key containing one.
    process.loadEnvFile(ENV_PATH);
  }

  const key = process.env.COINGECKO_API_KEY;
  if (typeof key !== "string" || key === "") {
    throw new Error(
      `COINGECKO_API_KEY is not set. Add it to ${ENV_PATH} (see .env.example). ` +
        "The key is sent in a header, never in the URL.",
    );
  }
  return key;
}

function buildClient(config, limiter) {
  return createClient({
    apiKey: readApiKey(),
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: fetch,
    sleep,
  });
}

/**
 * One pool, one snapshot, one index rebuild.
 *
 * The "already recorded today" check happens **before** any request. A cron that
 * runs twice — a retry, a manual re-run — should cost nothing, and discovering
 * the duplicate after 13 calls has already spent quota to learn something that
 * was knowable from the filesystem.
 *
 * The index is rebuilt after every write rather than once at the end: a run that
 * dies halfway should leave an index that describes the snapshots that do exist.
 */
async function snapshotPool(context, target) {
  const date = snapshotDate(context.now());
  const filePath = snapshotFilePath(DATA_DIR, target.address, date);

  if (existsSync(filePath) && !context.force) {
    return { filePath, candles: null, skipped: true };
  }

  const snapshot = await buildSnapshot(
    {
      client: context.client,
      config: context.config,
      hasher: sha256,
      now: context.now,
      targetDays: context.targetDays,
    },
    target.address,
  );

  writeSnapshot(DATA_DIR, snapshot, context.force);
  const entries = rebuildIndex(DATA_DIR);

  return { filePath, candles: snapshot.series.day.length, entries: entries.length, skipped: false };
}

function describeFailure(error) {
  return error instanceof Error ? error.message : String(error);
}

async function run() {
  const config = loadConfig();
  const { pools } = loadPoolsFile();
  // The tokenized-stock lane is recorded by the same run, through the same
  // `buildSnapshot`, into the same index. A second script would be a second place
  // for the fee chain and the window alignment to drift, and the lane is the same
  // product on the same model.
  const { pools: stockPools } = loadStockPoolsFile();
  const targets = [...pools, ...stockPools];
  const limiter = createRateLimiter({
    requestsPerSecond: config.quota.requestsPerSecond,
    maxCalls: config.quota.maxCallsPerRun,
    now: () => Date.now(),
    sleep,
  });

  const context = {
    client: buildClient(config, limiter),
    config,
    now: () => new Date().toISOString(),
    // The deepest history the config allows. G3 measured that the API caps
    // around six months, so this is an upper bound the API enforces, not one
    // this script invents.
    targetDays: config.clamps.lookbackDays.max,
    // `npm run snapshot -- --force` rewrites a day's snapshot on purpose, after
    // a human has decided the stored one is wrong.
    force: process.argv.includes("--force"),
  };

  const failures = [];
  let ok = 0;
  let attempted = 0;
  let aborted = null;

  for (const target of targets) {
    if (aborted !== null) {
      failures.push({ label: target.label, reason: aborted });
      continue;
    }
    attempted += 1;

    try {
      const result = await snapshotPool(context, target);
      ok += 1;
      const detail = result.skipped
        ? `already recorded for ${snapshotDate(context.now())}`
        : `${result.candles} candles`;
      console.log(`${result.skipped ? "skip    " : "ok      "}${target.label}  ${detail}`);
    } catch (error) {
      if (error instanceof QuotaExceededError) aborted = error.message;
      failures.push({ label: target.label, reason: describeFailure(error) });
      console.error(`FAILED  ${target.label}  ${describeFailure(error)}`);
    }
  }

  console.log("");
  for (const failure of failures) {
    console.error(`failed  ${failure.label}  ${failure.reason}`);
  }
  console.log(`ok ${ok}, failed ${failures.length}, calls ${limiter.count()}`);
  if (attempted < targets.length) {
    console.log(`not attempted: ${targets.length - attempted} pool(s), quota exhausted`);
  }

  return failures.length === 0 ? 0 : 1;
}

try {
  process.exitCode = await run();
} catch (error) {
  console.error(`snapshot run aborted: ${describeFailure(error)}`);
  process.exitCode = 1;
}
