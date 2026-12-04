/**
 * Records token identities and artwork into `data/tokens.json`.
 *
 * Run with `npm run tokens` (all committed snapshots) or
 * `npm run tokens -- <pool-address> [...]` for named pools.
 *
 * ## Why logos are recorded rather than fetched at render time
 *
 * The browser would otherwise call Coingecko on every card, which this product does
 * nowhere: all API access lives in `scripts/` and the app reads committed files. A
 * render-time fetch would also mean a card's artwork could fail while its numbers
 * were fine, and a judge's first impression would depend on a third party's uptime.
 *
 * ## Why the pool resource is the source
 *
 * One call returns both tokens of the pair with their `image_url`, so a card can draw
 * two logos from one record. Fetching per token would be two calls and could read a
 * symbol from a moment the other side did not see.
 *
 * ## Why a missing image is recorded as `null`
 *
 * A token with no artwork is a real state, and a card that drew nothing would be
 * indistinguishable from one whose record failed to load. `null` says "the API
 * published none", which the component renders as an initial.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter, QuotaExceededError } from "../adapters/coingecko/rate-limit.ts";
import { getPoolTokens } from "../adapters/coingecko/endpoints/pool-tokens.ts";
import { mapPoolTokens } from "../adapters/coingecko/mappers/pool-tokens.ts";
import { mergeTokenLogos } from "../adapters/storage/token-logo-writer.ts";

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

/**
 * The pools to record.
 *
 * With no arguments every committed snapshot is recorded, because the cards that show
 * a logo are exactly the ones built from a snapshot. Naming pools explicitly is for
 * adding artwork without re-reading the whole catalogue.
 */
function readPools(argv) {
  const named = argv.filter((arg) => arg !== "--");
  if (named.length > 0) return named;

  const snapshotDir = path.join(DATA_DIR, "snapshots");
  if (!existsSync(snapshotDir)) return [];

  return readdirSync(snapshotDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * The `included` array, or an empty one.
 *
 * A response with no `included` is a response the `include` parameter did not take
 * effect on — measured live when a call omitted it. Returning `[]` lets the caller
 * refuse the record by name instead of writing an empty file.
 */
function readIncluded(data) {
  const included = data?.included;
  return Array.isArray(included) ? included : [];
}

async function recordPool(client, pool) {
  const response = await getPoolTokens(client, NETWORK, pool);
  if (!response.ok) throw new Error(`pool ${pool}: ${response.error}`);

  const { logos, pair, skipped } = mapPoolTokens(
    readIncluded(response.data),
    response.data?.data?.relationships,
    pool,
  );

  if (logos.length === 0) {
    throw new Error(
      `pool ${pool}: the response carried no tokens (${skipped.join("; ") || "no included array"}). ` +
        "Recording it would write nothing and hide the failure.",
    );
  }
  if (pair === null) {
    throw new Error(
      `pool ${pool}: the response is missing a base or quote token relationship, so the pool ` +
        "cannot be added to the catalogue. Recording its logos alone would leave a card unable " +
        "to find them.",
    );
  }

  return { logos, pair, skipped };
}

async function run() {
  const pools = readPools(process.argv.slice(2));
  if (pools.length === 0) throw new Error("no pools to record: pass addresses or commit a snapshot first");

  const config = JSON.parse(readFileSync(path.join(ROOT, "config", "config.json"), "utf8"));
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

  const logos = [];
  const pairs = [];
  for (const pool of pools) {
    try {
      const recorded = await recordPool(client, pool);
      logos.push(...recorded.logos);
      pairs.push(recorded.pair);
      console.log(`${pool} -> ${recorded.logos.map((logo) => logo.symbol ?? logo.mint).join(", ")}`);
      if (recorded.skipped.length > 0) console.log(`  skipped: ${recorded.skipped.join("; ")}`);
    } catch (error) {
      if (error instanceof QuotaExceededError) throw new Error("quota exhausted mid-record");
      throw error;
    }
    await sleep(1200);
  }

  const file = mergeTokenLogos(DATA_DIR, { tokens: logos, pools: pairs }, {
    network: NETWORK,
    fetchedAt: new Date().toISOString(),
  });
  const withImage = logos.filter((logo) => logo.imageUrl !== null).length;
  console.log(`wrote ${file}\n  tokens=${logos.length} withImage=${withImage} pools=${pairs.length}`);
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
