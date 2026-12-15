/**
 * Records one pool's wrapper-basis evidence into `data/basis/{rwaId}.json`.
 *
 * Run with `npm run basis -- <pool-address>`.
 *
 * ## Why this records and does not compute
 *
 * The spread is arithmetic on two published prices, so a judge can re-do it. Recording
 * the wrapper catalogue means the panel's figure is checkable against a committed file
 * rather than trusted, which is the same argument the snapshots, tapes and exit scans
 * already make.
 *
 * ## The resolution chain, and why each hop is a different endpoint
 *
 * A pool does not name its asset. Getting from an address to a wrapper market takes
 * three hops, and each one is read from the API rather than derived from a string:
 *
 *   pool        -> mint        via the pool resource's `relationships`
 *   mint        -> coin id     via the token info endpoint's `coingecko_coin_id`
 *   coin id     -> RWA id      via searching the coin's own name, then confirming
 *                              that the RWA's `tokens` list actually contains it
 *
 * The third hop is the one that can go wrong, and it is confirmed rather than assumed:
 * a search returns many similar assets, and only one of them lists this coin id. If
 * none does, or if two do, the run stops instead of picking one.
 *
 * ## Why the quote for the pool's own side is the volatile one
 *
 * The basis is about the wrapper, which is never the stablecoin. The pool resource's
 * relationships name both sides, and the stable side is identified by mint against the
 * same config list the exit scan uses.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient } from "../adapters/coingecko/client.ts";
import { createRateLimiter } from "../adapters/coingecko/rate-limit.ts";
import { getPool } from "../adapters/coingecko/endpoints/pools.ts";
import { getRwa } from "../adapters/coingecko/endpoints/rwa.ts";
import { getTokenInfo } from "../adapters/coingecko/endpoints/token-info.ts";
import { getWrapperPrices } from "../adapters/coingecko/endpoints/wrapper-prices.ts";
import { searchRwa } from "../adapters/coingecko/endpoints/rwa-search.ts";
import { mapRwa } from "../adapters/coingecko/mappers/rwa.ts";
import { mapWrapperPrices, mergePrices } from "../adapters/coingecko/mappers/wrapper-prices.ts";
import { stripResourcePrefix } from "../adapters/coingecko/mappers/token-pools.ts";
import { basisFilePath, readBasisScan, writeBasisScan } from "../adapters/storage/basis-writer.ts";
import { upsertBasisIndex } from "../adapters/storage/basis-index.ts";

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
  if (!pool) throw new Error("usage: npm run basis -- <pool-address> [--force]");
  return { pool, force };
}

function createApiClient(config) {
  const limiter = createRateLimiter({
    requestsPerSecond: config.quota.requestsPerSecond,
    maxCalls: config.quota.maxCallsPerRun,
    now: () => Date.now(),
    sleep,
  });
  return createClient({
    apiKey: readApiKey(),
    baseUrl: BASE_URL,
    limiter,
    fetchImpl: fetch,
    sleep,
  });
}

/**
 * The pool's volatile mint: the side that is not a configured stablecoin.
 *
 * A pool pairing two stablecoins has no wrapper to measure, and a pool with two
 * volatile sides is ambiguous, so both are refused by name rather than guessed at.
 */
function volatileMint(relationships, stableMints) {
  const base = stripResourcePrefix(relationships?.base_token?.data?.id ?? null);
  const quote = stripResourcePrefix(relationships?.quote_token?.data?.id ?? null);
  if (base === null || quote === null) {
    throw new Error("the pool resource is missing a base or quote token relationship");
  }

  const baseIsStable = stableMints[base] !== undefined;
  const quoteIsStable = stableMints[quote] !== undefined;
  if (baseIsStable === quoteIsStable) {
    throw new Error(
      `pool ${base} / ${quote} does not have exactly one stable side, so the wrapper ` +
        "cannot be identified unambiguously",
    );
  }

  return baseIsStable ? quote : base;
}

async function readPool(client, pool) {
  // No `include`: this caller reads `relationships`, which are always present.
  const result = await getPool(client, NETWORK, pool);
  if (!result.ok) throw new Error(`pool lookup failed: ${result.status} ${result.error}`);
  return result.data.data?.relationships ?? {};
}

async function readCoinId(client, mint) {
  const result = await getTokenInfo(client, NETWORK, mint);
  if (!result.ok) throw new Error(`token info failed: ${result.status} ${result.error}`);

  const coinId = result.data.data?.attributes?.coingecko_coin_id ?? null;
  if (typeof coinId !== "string" || coinId === "") {
    throw new Error(`mint ${mint} has no coingecko_coin_id, so it is not a tokenized asset`);
  }
  return coinId;
}

/**
 * Finds the RWA whose `tokens` list contains this coin id.
 *
 * The search is by the coin's own name, which returns several similar assets. The
 * confirmation is the token list, so a name match alone is never enough: a wrong RWA
 * would silently compare this wrapper against a different underlying.
 */
async function resolveRwa(client, coinId) {
  const coin = await readCoinIdentity(client, coinId);
  const candidates = await searchCandidates(client, coin);
  const confirmed = await confirmCandidates(client, coinId, candidates);

  if (confirmed.length === 0) {
    throw new Error(`no RWA lists ${coinId} among its tokens, so its wrapper set is unknown`);
  }
  if (confirmed.length > 1) {
    throw new Error(`${coinId} appears in more than one RWA (${confirmed.join(", ")}); refusing to pick one`);
  }
  return confirmed[0];
}

/**
 * The coin's display name and ticker, which are the two things worth searching by.
 *
 * The name is searched with its parenthetical suffix removed. `Micron Technology
 * (Backpack Securities)` finds nothing, while `Micron Technology` finds the asset: the
 * issuer suffix is part of the wrapper's label, not of the underlying's name. Measured
 * on all three tracked stocks — every full name returned zero RWA rows and every base
 * name returned the right one.
 */
async function readCoinIdentity(client, coinId) {
  const result = await client.get(`/coins/${coinId}`, {
    localization: false,
    tickers: false,
    market_data: false,
    community_data: false,
    developer_data: false,
    sparkline: false,
  });
  if (!result.ok) throw new Error(`coin lookup failed: ${result.status} ${result.error}`);

  const name = result.data.name;
  if (typeof name !== "string" || name === "") {
    throw new Error(`coin ${coinId} has no name to search by`);
  }

  return { baseName: name.replace(/\s*\([^)]*\)\s*/g, " ").trim(), symbol: result.data.symbol ?? null };
}

/** RWA rows from both queries, deduplicated by id. */
async function searchCandidates(client, coin) {
  const queries = [coin.baseName, coin.symbol].filter((q) => typeof q === "string" && q !== "");
  const byId = new Map();

  for (const query of queries) {
    for (const row of await searchRwa(client, query)) byId.set(row.id, row);
  }

  return [...byId.values()];
}

/** Which candidates actually list this coin id among their tokens. */
async function confirmCandidates(client, coinId, candidates) {
  const confirmed = [];

  for (const candidate of candidates) {
    const rwa = await getRwa(client, candidate.id);
    if (!rwa.ok) continue;
    const tokens = rwa.data.tokens ?? [];
    if (tokens.some((token) => token.id === coinId)) confirmed.push(candidate.id);
  }

  return confirmed;
}

async function buildScan(client, pool, config) {
  const relationships = await readPool(client, pool);
  const mint = volatileMint(relationships, config.exitDependency.stableMints);
  console.log(`pool ${pool} -> mint ${mint}`);

  const coinId = await readCoinId(client, mint);
  const rwaId = await resolveRwa(client, coinId);
  console.log(`mint -> coin ${coinId} -> rwa ${rwaId}`);

  const rwaResult = await getRwa(client, rwaId);
  if (!rwaResult.ok) throw new Error(`rwa lookup failed: ${rwaResult.status} ${rwaResult.error}`);

  const mapped = mapRwa(rwaResult.data, NETWORK);
  const prices = await readPrices(client, mapped.quotes);
  const quotes = mergePrices(mapped.quotes, prices);

  return {
    scan: {
      schemaVersion: 1,
      network: NETWORK,
      rwaId,
      rwaName: mapped.rwaName ?? rwaId,
      rwaAssetType: mapped.rwaAssetType ?? "unknown",
      fetchedAt: new Date().toISOString(),
      minLiquidityUsd: config.wrapperBasis.minLiquidityUsd,
      truncated: false,
      quotes: quotes.map(toRecordedQuote),
      skipped: mapped.skipped,
    },
    mint,
    coinId,
  };
}

async function readPrices(client, quotes) {
  if (quotes.length === 0) return new Map();

  const result = await getWrapperPrices(
    client,
    quotes.map((quote) => quote.coinId),
  );
  if (!result.ok) throw new Error(`price lookup failed: ${result.status} ${result.error}`);
  return mapWrapperPrices(result.data);
}

function toRecordedQuote(quote) {
  return {
    coinId: quote.coinId,
    symbol: quote.symbol,
    name: quote.name,
    issuerId: quote.issuerId,
    issuerName: quote.issuerName,
    priceUsd: quote.priceUsd,
    volumeUsd: quote.volumeUsd,
    mint: quote.mint,
  };
}

async function run() {
  const { pool, force } = readArgs();
  const config = JSON.parse(readFileSync(path.join(ROOT, "config", "config.json"), "utf8"));
  const client = createApiClient(config);

  const built = await buildScan(client, pool, config);
  const existing = existsSync(basisFilePath(DATA_DIR, built.scan.rwaId));
  const reuse = existing && !force;
  const scan = reuse ? reuseExisting(built.scan.rwaId) : built.scan;
  const file = reuse ? basisFilePath(DATA_DIR, scan.rwaId) : writeBasisScan(DATA_DIR, scan, { force });

  const index = upsertBasisIndex(DATA_DIR, {
    pool,
    tokenMint: built.mint,
    coinId: built.coinId,
    rwaId: scan.rwaId,
    fetchedAt: scan.fetchedAt,
  });

  const counted = scan.quotes.filter((q) => q.priceUsd !== null && (q.volumeUsd ?? 0) >= scan.minLiquidityUsd);
  console.log(
    `${reuse ? "reused" : "wrote"} ${file}\n  asset=${scan.rwaName}\n` +
      `  wrappers=${scan.quotes.length} counted=${counted.length} skipped=${scan.skipped.length}\n` +
      `  index ${index}`,
  );
}

/**
 * Reuses a scan already recorded for this asset.
 *
 * Two positions in two wrappers of the same asset read the same wrapper market, so the
 * second pool must not re-record it: a re-record would replace the evidence a published
 * spread was derived from with a fresher one for no reason, and the two files would
 * then disagree about the same market. Only the catalogue gains a row.
 */
function reuseExisting(rwaId) {
  const scan = readBasisScan(DATA_DIR, rwaId);
  console.log(`asset ${rwaId} is already scanned; reusing it (pass --force to re-record)`);
  return scan;
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
