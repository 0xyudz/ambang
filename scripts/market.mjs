/**
 * Exercises the live CoinGecko market-data foundation and prints what it read.
 *
 * Run with:
 *
 *     npm run market -- search SOL
 *     npm run market -- pool 3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv
 *
 * ## Why this is a script and not an API route
 *
 * `vercel.json` deploys this repository as static Vite output — `framework:
 * "vite"`, `outputDirectory: "dist"`, and there is no `api/` directory. There is
 * therefore no server process in production to hold the key, and the browser
 * must never hold it: `pro-api.coingecko.com` sends no CORS headers, and the
 * guard `app-no-coingecko` forbids `app/` from importing the adapter at all.
 *
 * So the foundation is built and exercised here, on the Node side of the
 * existing boundary, and the browser path is a documented prerequisite rather
 * than a claim. The smallest architectural change that would close it is one
 * Vercel function that imports `application/fetch-market-pool.ts`, holds the key
 * in its own environment, and returns the normalized record — the browser would
 * then call `/api/market/pool` and still never see the secret.
 *
 * ## What this prints, and what it refuses to print
 *
 * The record's normalized fields, its origin label, its freshness verdict and
 * its completeness verdict. It never prints the API key, and it never prints a
 * missing field as a zero: an absent figure is printed as the reason it is
 * absent, because that is what the product will render.
 *
 * ## Why a failure exits non-zero
 *
 * A run that could not read the API is not a run that found nothing. Exiting 0
 * would let a wrapper treat an unmeasurable reading as a successful one, which is
 * the same failure mode `docs/gates.md` was written to avoid.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { fetchMarketPool } from "../application/fetch-market-pool.ts";
import { searchMarketPools } from "../application/search-market-pools.ts";
import { ORIGIN_LABEL } from "../core/market/origin.ts";
import { completenessSentence } from "../core/market/completeness.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_PATH = path.join(ROOT, ".env");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
/** Pages the search run will fetch. See `endpoints/search.ts`: it never ends on its own. */
const SEARCH_PAGES = 2;
/** Per-request deadline. A hung socket must not stall the whole run. */
const TIMEOUT_MS = 20_000;

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * Reads the key without ever printing it.
 *
 * `process.loadEnvFile` is Node's own parser, so quoted values and comments
 * behave the way the rest of the toolchain expects. The error message names the
 * variable and the file, never the value.
 */
function readApiKey() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);

  const key = process.env.COINGECKO_API_KEY;
  if (typeof key !== "string" || key === "") {
    throw new Error(
      `COINGECKO_API_KEY is not set. Add it to ${ENV_PATH} (see .env.example). ` +
        "The key is sent in a header, never in the URL.",
    );
  }
  return key;
}

function buildClient(limiter) {
  return createClient({
    apiKey: readApiKey(),
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: fetch,
    sleep,
    timeoutMs: TIMEOUT_MS,
  });
}

/** A figure, or the reason it is absent. Never a zero standing in for one. */
function figure(observed) {
  return observed.present ? observed.value : `— (${observed.reason})`;
}

function describeOrigin(record) {
  return `${ORIGIN_LABEL[record.origin]} · ${record.freshness.status}${
    record.freshness.reason === null ? "" : `: ${record.freshness.reason}`
  }`;
}

function printRecord(record) {
  console.log(`\n${figure(record.name)}  ${record.poolAddress}`);
  console.log(`  origin      ${describeOrigin(record)}`);
  console.log(`  network     ${record.network}`);
  console.log(`  dex         ${figure(record.dex)}`);
  console.log(`  price usd   ${figure(record.priceUsd)}`);
  console.log(`  liquidity   ${figure(record.liquidityUsd)}`);
  console.log(`  volume 24h  ${figure(record.volumeUsd24h)}`);
  console.log(`  created     ${figure(record.poolCreatedAt)}`);
  console.log(`  fee pct     ${figure(record.poolFeePercentage)}`);
  if (record.tradeActivity.present) {
    const activity = record.tradeActivity.value;
    console.log(
      `  trades 24h  buys=${figure(activity.buys)} sells=${figure(activity.sells)} ` +
        `traders=${figure(activity.uniqueTraders)}`,
    );
  } else {
    console.log(`  trades 24h  — (${record.tradeActivity.reason})`);
  }
  console.log(`  provenance  ${String(record.provenance.length)} call(s)`);
  for (const entry of record.provenance) {
    console.log(`    ${entry.path}  status=${String(entry.status)}  at=${entry.retrievedAt}`);
  }
}

async function runSearch(deps, query) {
  const result = await searchMarketPools(deps, { query, maxPages: SEARCH_PAGES });

  console.log(`\nSearch "${query}": ${String(result.records.length)} record(s) mapped.`);
  console.log(completenessSentence(result.completeness));
  for (const record of result.records) printRecord(record);
}

async function runPool(deps, address) {
  printRecord(await fetchMarketPool(deps, { poolAddress: address }));
}

async function main() {
  const [mode, argument] = process.argv.slice(2);
  if (mode === undefined || argument === undefined) {
    console.error("usage: npm run market -- <search|pool> <query|pool-address>");
    return 2;
  }

  const limiter = createRateLimiter({
    requestsPerSecond: 2,
    maxCalls: 50,
    now: () => Date.now(),
    sleep,
  });
  const deps = { client: buildClient(limiter), now: () => new Date().toISOString() };

  try {
    if (mode === "search") await runSearch(deps, argument);
    else if (mode === "pool") await runPool(deps, argument);
    else {
      console.error(`unknown mode "${mode}"; expected "search" or "pool"`);
      return 2;
    }
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      console.error(`stopped: ${error.message}`);
      return 1;
    }
    console.error(`failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  return 0;
}

/**
 * Sets the exit code rather than calling `process.exit`.
 *
 * `process.exit` while `fetch`'s keep-alive socket is still closing trips a
 * libuv assertion on Node 24 / Windows (`!(handle->flags & UV_HANDLE_CLOSING)`).
 * Letting the loop drain naturally is both safer and honest: the work is done,
 * and the code says how it went.
 */
process.exitCode = await main();
