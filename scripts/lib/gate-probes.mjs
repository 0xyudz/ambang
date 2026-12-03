/**
 * The five Phase 0 probes: requests in, readings out.
 *
 * ## Failure policy
 *
 * Every probe returns `{ ok: true, reading }` or `{ ok: false, reason }`. It never
 * throws for an API problem and never returns a zero standing in for one. The
 * distinction is the point of the whole script: a gate that could not be measured
 * is reported as **unmeasurable** and exits non-zero, which is not the same thing
 * as a gate that was measured and failed. `docs/gates.md` records two genuine
 * FAILs; neither of them is a network error wearing a verdict.
 *
 * ## Call budget
 *
 * The probes share one rate limiter, so the 5-per-second pacing and the per-run
 * ceiling apply to the run as a whole rather than to each probe. G3 and G4 are
 * the expensive ones: G3 pages backwards per pool and stops at the target depth,
 * G4 batches every Solana mint in groups of 50 because the brief records that
 * sampling only the first 50 produced a false FAIL.
 */
import { getPool, getTopPools } from "../../adapters/coingecko/endpoints/pools.ts";
import { getOhlcv, fetchOhlcvRange } from "../../adapters/coingecko/endpoints/ohlcv.ts";
import { getTradesRange } from "../../adapters/coingecko/endpoints/trades.ts";
import {
  chunk,
  describeDepth,
  describeTrades,
  hasFeePercentage,
  poolsFromTokenMulti,
  readBasePrice,
  readList,
  readNumber,
  readReserve,
  readString,
  readWindowVolume,
  selectCompleteCandle,
  selectFeeSample,
  selectReferencePool,
  solanaMints,
} from "./gate-extract.mjs";
import {
  tokenAlternative,
  verdictG1,
  verdictG2,
  verdictG3,
  verdictG4,
  verdictG5,
  volumeRatio,
} from "./gate-verdicts.mjs";

const NETWORK = "solana";
const MINT_BATCH_SIZE = 50;
/** Thirty days is the endpoint's maximum window, so it is also the largest sample. */
const TRADES_WINDOW_DAYS = 30;
const TRADES_PER_PAGE = 300;
/** Stop paging a pool once it is clearly past the depth threshold. */
const DEPTH_PAGE_LIMIT = 8;
/** Three pools is what G3 asks for, plus one spare in case a pool cannot be paged. */
const DEPTH_POOL_TARGET = 4;

/** A failed request, described the way the console should print it. */
export function failure(status, error) {
  return { ok: false, reason: `HTTP ${status}: ${error}` };
}

/** Unwraps an `ApiResult`, so each probe reads as its question rather than its plumbing. */
function unwrap(result) {
  return result.ok ? { ok: true, data: result.data } : failure(result.status, result.error);
}

/**
 * G1 — one liquid pool, its last complete candle, and the rolling 24-hour volume.
 *
 * Four requests: a pool list, the pool's daily OHLCV, the pool detail, and nothing
 * else. The list is filtered to a pool whose base price is far from $1, because a
 * reference pool priced near a dollar cannot tell USD from token units.
 */
export async function probeG1(client) {
  const listed = unwrap(await getTopPools(client, NETWORK, { page: 1 }));
  if (!listed.ok) return listed;

  const reference = selectReferencePool(readList(listed.data));
  if (reference === null) {
    return { ok: false, reason: "no pool in the top page met the reference-pool conditions" };
  }

  const ohlcv = unwrap(
    await getOhlcv(client, NETWORK, reference.address, { timeframe: "day", limit: 7 }),
  );
  if (!ohlcv.ok) return ohlcv;

  const detail = unwrap(await getPool(client, NETWORK, reference.address));
  if (!detail.ok) return detail;

  const candle = selectCompleteCandle(ohlcv.data?.data?.attributes?.ohlcv_list);
  if (candle === null) {
    return { ok: false, reason: `${reference.address} returned fewer than two daily candles` };
  }

  const windowUsd = readWindowVolume(detail.data);
  const ratio = volumeRatio(candle.volume, windowUsd);
  const basePriceUsd = readBasePrice(detail.data) ?? reference.basePriceUsd;

  const reading = {
    pool: reference.address,
    name: reference.name,
    reserveUsd: readReserve(detail.data) ?? reference.reserveUsd,
    basePriceUsd,
    candleDate: new Date(candle.timestamp * 1_000).toISOString().slice(0, 10),
    candleVolumeUsd: candle.volume,
    windowVolumeUsd: windowUsd,
    ratio,
    tokenAlternative: tokenAlternative(basePriceUsd),
  };

  return { ok: true, reading, verdict: verdictG1(reading) };
}

/**
 * G2 — is `pool_fee_percentage` populated anywhere on Solana?
 *
 * Two list pages are requested so the sample can span venues; the selection caps
 * at two pools per DEX, which is what turns "ten pools" into "seven venues" and
 * makes the FAIL a statement about the API rather than about one DEX.
 *
 * `pool_name` is read alongside `name` because the old fallback plan was to parse
 * a fee out of the pool name. Recording that the two are identical is what
 * retired that step, so it stays in the evidence.
 */
export async function probeG2(client, wanted) {
  const pools = [];

  for (const page of [1, 2]) {
    const listed = unwrap(await getTopPools(client, NETWORK, { page, includeDex: true }));
    if (!listed.ok) return listed;
    pools.push(...readList(listed.data));
  }

  const sample = selectFeeSample(pools, wanted);
  if (sample.length === 0) return { ok: false, reason: "no pools with a DEX id on the first two pages" };

  const rows = [];
  for (const pool of sample) {
    const detail = unwrap(await getPool(client, NETWORK, pool.address));
    if (!detail.ok) return detail;
    rows.push(describeFeePool(pool, detail.data));
  }

  const nonNull = rows.filter((row) => row.hasFee).length;
  const dexes = new Set(rows.map((row) => row.dex)).size;
  const reading = { rows, nonNull, total: rows.length, dexes };

  return { ok: true, reading, verdict: verdictG2(reading) };
}

function describeFeePool(pool, detail) {
  const attributes = detail?.data?.attributes;
  return {
    address: pool.address,
    dex: pool.dex,
    name: readString(attributes?.name) ?? pool.name,
    poolName: readString(attributes?.pool_name),
    feePercentage: attributes?.pool_fee_percentage ?? null,
    hasFee: hasFeePercentage(detail),
  };
}

/**
 * G3 — how deep is OHLCV history?
 *
 * Walks the top pools by transaction count rather than by volume, because a
 * volume sort buries exactly the old, quiet pools this gate is looking for. Depth
 * tracks `pool_created_at`, which is why the measured answer is per-pool and not
 * a platform-wide cap.
 *
 * The number of pools scanned is returned with the depths and printed in the
 * evidence. It matters: the manual 2026-12-02 run scanned 240 pools to find a
 * 625-candle maximum, and this script's page budget is smaller, so it may report
 * a shallower best depth on the same API. The verdict — does any pool reach 730
 * days — is unaffected, but a reader comparing the two numbers deserves to know
 * they were measured on different samples rather than assume one is wrong.
 */
export async function probeG3(client, oldestWantedTs) {
  const pools = [];

  for (const page of [1, 2]) {
    const listed = unwrap(
      await getTopPools(client, NETWORK, { page, sort: "h24_tx_count_desc" }),
    );
    if (!listed.ok) return listed;
    pools.push(...readList(listed.data));
  }

  const targets = selectDepthTargets(pools);
  if (targets.length === 0) return { ok: false, reason: "no pools above the TVL floor" };

  const depths = [];
  for (const target of targets) {
    const depth = await measureDepth(client, target, oldestWantedTs);
    if (!depth.ok) return depth;
    depths.push({ address: target.address, name: target.name, ...depth.reading });
  }

  return { ok: true, reading: { depths, poolsScanned: pools.length }, verdict: verdictG3(depths, pools.length) };
}

function selectDepthTargets(pools) {
  const targets = [];
  for (const pool of pools) {
    if (targets.length >= DEPTH_POOL_TARGET) break;
    const address = readString(pool?.attributes?.address);
    const reserveUsd = readNumber(pool?.attributes?.reserve_in_usd);
    if (address === null || reserveUsd === null || reserveUsd <= 100_000) continue;
    targets.push({ address, name: readString(pool?.attributes?.name), reserveUsd });
  }
  return targets;
}

async function measureDepth(client, target, oldestWantedTs) {
  try {
    const result = await fetchOhlcvRange(client, {
      network: NETWORK,
      pool: target.address,
      timeframe: "day",
      oldestWantedTs,
      maxPages: DEPTH_PAGE_LIMIT,
    });
    return { ok: true, reading: { ...describeDepth(result.rows), pages: result.pages } };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * G4 — do tokenized-stock pools exist on Solana with usable liquidity and depth?
 *
 * Every Solana mint in the issuer's list is batched, in groups of 50. This is the
 * probe that was wrong once already: sampling the first 50 of 844 mints reported
 * two qualifying pools instead of twenty, and a gate that fails because of the
 * sample size is indistinguishable from a gate that fails because of the API.
 */
export async function probeG4(client, issuerId) {
  const issuers = unwrap(await client.get("/rwas/issuers/list"));
  if (!issuers.ok) return issuers;

  const resolvedId = issuerId ?? readString(readList(issuers.data)[0]?.id);
  if (resolvedId === null) return { ok: false, reason: "the issuer list was empty" };

  const issuer = unwrap(await client.get(`/rwas/issuers/${resolvedId}`));
  if (!issuer.ok) return issuer;

  const mints = solanaMints(issuer.data);
  if (mints.length === 0) return { ok: false, reason: `${resolvedId} lists no Solana mints` };

  const pools = [];
  for (const batch of chunk(mints, MINT_BATCH_SIZE)) {
    const listed = unwrap(
      await client.get(`/onchain/networks/${NETWORK}/tokens/multi/${batch.join(",")}`, {
        include: "top_pools",
      }),
    );
    if (!listed.ok) return listed;
    pools.push(...poolsFromTokenMulti(listed.data));
  }

  const unique = dedupePools(pools);
  if (unique.length === 0) return { ok: false, reason: "no pools were sideloaded for these mints" };

  const measured = await measurePoolDepths(client, unique);
  if (!measured.ok) return measured;

  const reading = { issuerId: resolvedId, mintCount: mints.length, pools: measured.pools };
  return { ok: true, reading, verdict: verdictG4(measured.pools) };
}

function dedupePools(pools) {
  const byAddress = new Map();
  for (const pool of pools) {
    if (pool.reserveUsd === null) continue;
    if (!byAddress.has(pool.address)) byAddress.set(pool.address, pool);
  }
  return [...byAddress.values()];
}

/** Only pools above the liquidity floor are worth an OHLCV call. */
async function measurePoolDepths(client, pools) {
  const liquid = pools.filter((pool) => pool.reserveUsd > 50_000).slice(0, 8);
  const measured = [];

  for (const pool of liquid) {
    const result = unwrap(
      await getOhlcv(client, NETWORK, pool.address, { timeframe: "day", limit: 1000 }),
    );
    if (!result.ok) return result;

    const depth = describeDepth(result.data?.data?.attributes?.ohlcv_list ?? []);
    measured.push({ address: pool.address, reserveUsd: pool.reserveUsd, candles: depth.candles });
  }

  return { ok: true, pools: measured };
}

/**
 * G5 — does `trades/range` return usable trades?
 *
 * The window is computed from the supplied `now` rather than from a clock read
 * here, so the request is reproducible in a test. Both ends are inclusive and the
 * endpoint caps the span at 30 days, so `now - 29` is used to stay inside it.
 */
export async function probeG5(client, referencePool, now) {
  const to = new Date(now).toISOString().slice(0, 10);
  const from = new Date(new Date(now).getTime() - (TRADES_WINDOW_DAYS - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const result = unwrap(
    await getTradesRange(client, NETWORK, referencePool, {
      from,
      to,
      perPage: TRADES_PER_PAGE,
    }),
  );
  if (!result.ok) return result;

  const trades = Array.isArray(result.data?.data) ? result.data.data : [];
  const reading = {
    from,
    to,
    pool: referencePool,
    nextCursor: result.data?.meta?.next_cursor ?? null,
    ...describeTrades(trades),
  };

  return { ok: true, reading, verdict: verdictG5(reading) };
}
