/**
 * Records one token's stable-exit routes into `data/exit/{mint}.json`.
 *
 * Run with `npm run exit -- <pool-address>`.
 *
 * ## Why this records and does not compute
 *
 * The share is arithmetic on `reserve_in_usd`, which is a number the API publishes
 * and a judge can re-add from the same endpoint. Recording the raw routes means the
 * panel's figure is checkable against a committed file rather than trusted, which is
 * the same argument the snapshots and tapes already make.
 *
 * ## Why the token is derived from the snapshot
 *
 * The caller names a **pool**, because that is what a reader has. Which token's exit
 * matters is a property of the position: it is the pool's volatile side. Deriving it
 * from the recorded snapshot's pool name would use a display string, so instead the
 * pool resource's `relationships` are read and the non-stable side is chosen.
 *
 * ## Why the scan is bounded
 *
 * The endpoint pages 20 rows with no last-page signal, and a busy token has hundreds
 * of pools. `maxPages` keeps the cost predictable; every pool beyond the bound is
 * smaller than the smallest one seen, so the recorded share is an upper bound and the
 * file carries `truncated` so no screen can print it as exact.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { getPool } from "../adapters/coingecko/endpoints/pools.ts";
import { getTokenPools, TOKEN_POOLS_PAGE_SIZE } from "../adapters/coingecko/endpoints/token-pools.ts";
import {
  mapTokenPools,
  stripResourcePrefix,
  symbolsFromIncluded,
} from "../adapters/coingecko/mappers/token-pools.ts";
import { exitFilePath, readExitScan, writeExitScan } from "../adapters/storage/exit-writer.ts";
import { upsertExitIndex } from "../adapters/storage/exit-index.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data");
const ENV_PATH = path.join(ROOT, ".env");
const BASE_URL = "https://pro-api.coingecko.com/api/v3/";
const NETWORK = "solana";

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function readApiKey() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  return key;
}

function readArgs() {
  const argv = process.argv.slice(2);
  const force = argv.includes("--force");
  const [pool] = argv.filter((arg) => arg !== "--force");
  if (!pool) throw new Error("usage: npm run exit -- <pool-address> [--force]");
  return { pool, force };
}

/**
 * The token whose exit the position depends on: the pool's non-stable side.
 *
 * A pool that pairs two stablecoins (`USDT / USDC`) has no volatile side, and a
 * stable exit share for it would be meaningless, so that case is refused by name
 * rather than recorded as an odd number.
 */
function volatileSide(relationships, stableMints) {
  const base = stripResourcePrefix(relationships?.base_token?.data?.id ?? null);
  const quote = stripResourcePrefix(relationships?.quote_token?.data?.id ?? null);
  if (base === null || quote === null) {
    throw new Error("the pool resource is missing a base or quote token relationship");
  }

  const baseIsStable = stableMints[base] !== undefined;
  const quoteIsStable = stableMints[quote] !== undefined;

  if (baseIsStable && quoteIsStable) {
    throw new Error(
      `both sides are stablecoins (${stableMints[base]} / ${stableMints[quote]}), ` +
        "so there is no volatile side whose exit could be measured",
    );
  }
  if (!baseIsStable && !quoteIsStable) {
    throw new Error(
      "neither side is a configured stablecoin, so a stable exit share cannot be defined. " +
        "Add the stable side to config.exitDependency.stableMints if it belongs there.",
    );
  }

  return baseIsStable ? { mint: quote } : { mint: base };
}

async function readTokenSide(client, pool) {
  // No `include`: this caller reads `relationships`, which are always present.
  const result = await getPool(client, NETWORK, pool);
  if (!result.ok) throw new Error(`pool lookup failed: ${result.status} ${result.error}`);
  return result.data.data?.relationships ?? {};
}

async function scanToken(client, mint, maxPages) {
  const routes = [];
  const skipped = [];
  let truncated = true;

  for (let page = 1; page <= maxPages; page += 1) {
    const result = await getTokenPools(client, NETWORK, mint, page);
    if (!result.ok) throw new Error(`page ${page} failed: ${result.status} ${result.error}`);

    const rows = result.data.data ?? [];
    const symbols = symbolsFromIncluded(result.data.included ?? []);
    const mapped = mapTokenPools(rows, symbols);
    routes.push(...mapped.routes);
    skipped.push(...mapped.skipped.map((reason) => `page ${page} ${reason}`));

    if (rows.length < TOKEN_POOLS_PAGE_SIZE) {
      truncated = false;
      break;
    }
  }

  return { routes, skipped, truncated };
}

async function run() {
  const { pool, force } = readArgs();
  const config = JSON.parse(readFileSync(path.join(ROOT, "config", "config.json"), "utf8"));
  const stableMints = config.exitDependency.stableMints;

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

  const relationships = await readTokenSide(client, pool);
  const token = volatileSide(relationships, stableMints);
  console.log(`pool ${pool} -> token ${token.mint}`);

  const existing = existsSync(exitFilePath(DATA_DIR, token.mint));
  const reuse = existing && !force;
  const scan = reuse ? reuseExisting(token) : await record(client, token, config);
  const file = reuse
    ? exitFilePath(DATA_DIR, token.mint)
    : writeExitScan(DATA_DIR, scan, { force });

  const index = upsertExitIndex(DATA_DIR, {
    pool,
    tokenMint: scan.tokenMint,
    tokenSymbol: scan.tokenSymbol,
    truncated: scan.truncated,
    fetchedAt: scan.fetchedAt,
  });

  const stable = scan.routes.filter(
    (route) => stableMints[route.quoteMint] !== undefined || stableMints[route.baseMint] !== undefined,
  );
  const total = stable.reduce((sum, route) => sum + route.reserveUsd, 0);
  console.log(
    `${reuse ? "reused" : "wrote"} ${file}\n  token=${scan.tokenSymbol ?? scan.tokenMint}\n` +
      `  routes=${scan.routes.length} stable=${stable.length} skipped=${scan.skipped.length} ` +
      `truncated=${scan.truncated}\n  stableReserve=$${total.toFixed(0)}\n  index ${index}`,
  );
}

/**
 * Reuses a scan already recorded for this token.
 *
 * Two positions in two pools of the same token depend on the same market, so the
 * second pool must not re-record it: a re-record would replace the evidence a
 * published share was derived from with a fresher one for no reason, and the two
 * files would then disagree about the same market. Only the catalogue gains a row.
 */
function reuseExisting(token) {
  const scan = readExitScan(DATA_DIR, token.mint);
  console.log(`token ${token.mint} is already scanned; reusing it (pass --force to re-record)`);
  return scan;
}

/** Scans the token's market and builds the record to commit. */
async function record(client, token, config) {
  let scanned;
  try {
    scanned = await scanToken(client, token.mint, config.exitDependency.maxPages);
  } catch (error) {
    if (error instanceof QuotaExceededError) throw new Error("quota exhausted mid-scan");
    throw error;
  }

  return {
    schemaVersion: 1,
    network: NETWORK,
    tokenMint: token.mint,
    tokenSymbol: symbolOf(scanned.routes, token.mint),
    fetchedAt: new Date().toISOString(),
    stableMints: config.exitDependency.stableMints,
    truncated: scanned.truncated,
    routes: scanned.routes,
    skipped: scanned.skipped,
  };
}

/**
 * The token's own ticker, read from the routes rather than from the pool lookup.
 *
 * The pool resource is fetched with `include=dex` only, so its `included` array has no
 * tokens and `relationships` carries mints without symbols. The scanned routes do
 * carry symbols — every page was requested with `include=base_token,quote_token` — so
 * the ticker is read from the side of a route that is the token itself. This is a
 * display label only; classification never uses it.
 */
function symbolOf(routes, mint) {
  for (const route of routes) {
    if (route.baseMint === mint && route.baseSymbol !== null) return route.baseSymbol;
    if (route.quoteMint === mint && route.quoteSymbol !== null) return route.quoteSymbol;
  }
  return null;
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
