/**
 * Pure readers over raw Coingecko JSON, for the Phase 0 gate script.
 *
 * ## Why this is a separate module from the probes
 *
 * `gate-probes.mjs` makes the requests; this file only reads what came back. The
 * split matters because every interesting mistake in a gate script is an
 * *interpretation* mistake, not a transport one: comparing the partial candle,
 * counting a null as a zero, sampling one DEX and calling it a spread. Those are
 * testable without a network, and a test that needs a live key is a test nobody
 * runs. So the reading rules live here and are asserted directly.
 *
 * ## The one rule every reader follows
 *
 * A value that was not present stays `null`. Not `0`, not `NaN`, not `"unknown"`.
 * The Phase 0 verdicts are the evidence the whole product rests on, and the
 * difference between "measured zero" and "not measured" is the difference
 * between an honest FAIL and a fabricated one.
 */

/** The reference-pool conditions from the brief, as named constants. */
export const G1_MIN_RESERVE_USD = 1_000_000;
export const G1_PRICE_LOW = 0.1;
export const G1_PRICE_HIGH = 10;

/** At most this many pools per venue, so a ten-pool sample spans DEXes. */
export const G2_MAX_PER_DEX = 2;

/**
 * A decimal string or a number to a finite number, or `null`.
 *
 * `Number("")` is `0`, and `Number(null)` is `0`, and `Number("n/a")` is `NaN`.
 * All three would turn an absent field into a measured one, so the string is
 * trimmed and checked before it is converted. This is the single most important
 * function in the file: every gate verdict is downstream of it.
 */
export function readNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** A non-empty string, or `null`. */
export function readString(value) {
  return typeof value === "string" && value !== "" ? value : null;
}

/** The `data` array of a list response, or an empty array. */
export function readList(response) {
  const rows = response?.data;
  return Array.isArray(rows) ? rows : [];
}

/**
 * G1's reference pool: liquid, and with a base price far enough from $1 that a
 * token-denominated volume column would be obvious.
 *
 * The price condition is the whole gate. If the base token costs about a dollar,
 * "USD" and "base-token units" are the same number to two decimal places and the
 * comparison proves nothing. Returns `null` when no pool qualifies, which the
 * caller must report as unmeasurable rather than as a pass.
 */
export function selectReferencePool(pools) {
  for (const pool of pools) {
    const attributes = pool?.attributes;
    const address = readString(attributes?.address);
    const reserveUsd = readNumber(attributes?.reserve_in_usd);
    const basePriceUsd = readNumber(attributes?.base_token_price_usd);

    if (address === null || reserveUsd === null || basePriceUsd === null) continue;
    if (reserveUsd <= G1_MIN_RESERVE_USD) continue;
    if (basePriceUsd > G1_PRICE_LOW && basePriceUsd < G1_PRICE_HIGH) continue;

    return { address, name: readString(attributes?.name), reserveUsd, basePriceUsd };
  }
  return null;
}

/**
 * The **second newest** candle, which is the last complete one.
 *
 * The API returns newest first, and index 0 is today's partial candle. Comparing
 * it to a rolling 24-hour volume is the trap the brief names explicitly: the
 * partial candle undercounts by however much of the day is left, so the ratio
 * would depend on the hour the script ran. Index 1 is yesterday, complete.
 *
 * Returns `null` for a short or malformed list rather than throwing, because a
 * pool with one candle is a finding, not a crash.
 */
export function selectCompleteCandle(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const row = rows[1];
  if (!Array.isArray(row) || row.length !== 6) return null;

  const [timestamp, open, high, low, close, volume] = row;
  const values = { timestamp, open, high, low, close, volume };
  for (const value of Object.values(values)) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
  }
  return values;
}

/** `volume_usd.h24` from a pool-detail response, or `null`. */
export function readWindowVolume(detail) {
  return readNumber(detail?.data?.attributes?.volume_usd?.h24);
}

/** `base_token_price_usd` from a pool-detail response, or `null`. */
export function readBasePrice(detail) {
  return readNumber(detail?.data?.attributes?.base_token_price_usd);
}

/** `reserve_in_usd` from a pool-detail response, or `null`. */
export function readReserve(detail) {
  return readNumber(detail?.data?.attributes?.reserve_in_usd);
}

/**
 * Whether a pool-detail response carries a fee percentage.
 *
 * `null` and absent are both "no fee", which is the finding. Any present value is
 * non-null even if it is zero — a zero fee is a measurement, not a missing field,
 * and conflating the two would inflate the FAIL.
 */
export function hasFeePercentage(detail) {
  const value = detail?.data?.attributes?.pool_fee_percentage;
  return value !== null && value !== undefined;
}

/**
 * Ten pools spanning as many venues as possible.
 *
 * Capping at two per DEX is what produces the spread. Taking the first ten rows
 * of a volume-sorted page would return ten Orca pools, and "0 of 10 across 1 DEX"
 * is a much weaker finding than "0 of 12 across 7 DEXes" — the second says the
 * field is absent from the API, the first could be one venue's quirk.
 */
export function selectFeeSample(pools, wanted) {
  const perDex = new Map();
  const chosen = [];

  for (const pool of pools) {
    if (chosen.length >= wanted) break;

    const address = readString(pool?.attributes?.address);
    const dex = readString(pool?.relationships?.dex?.data?.id);
    if (address === null || dex === null) continue;

    const seen = perDex.get(dex) ?? 0;
    if (seen >= G2_MAX_PER_DEX) continue;

    perDex.set(dex, seen + 1);
    chosen.push({ address, dex, name: readString(pool?.attributes?.name) });
  }

  return chosen;
}

/**
 * How many distinct daily candles a paged OHLCV set contains, and its span.
 *
 * Distinct timestamps, not row count: paging with `before_timestamp = oldest - 1`
 * can repeat a boundary candle, and counting rows would overstate the depth by
 * one per page — which is exactly the number the gate compares to 730.
 */
export function describeDepth(rows) {
  const timestamps = new Set();
  for (const row of rows) {
    if (Array.isArray(row) && typeof row[0] === "number" && Number.isFinite(row[0])) {
      timestamps.add(row[0]);
    }
  }

  const sorted = [...timestamps].sort((left, right) => left - right);
  const oldest = sorted.length > 0 ? sorted[0] : null;
  const newest = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  return {
    candles: sorted.length,
    oldest: oldest === null ? null : new Date(oldest * 1_000).toISOString().slice(0, 10),
    newest: newest === null ? null : new Date(newest * 1_000).toISOString().slice(0, 10),
  };
}

/**
 * Every Solana mint an issuer's token list exposes.
 *
 * All of them, deduplicated. The brief records that sampling only the first 50 of
 * 844 mints produced a false FAIL on G4 by missing 19 of the 20 qualifying pools,
 * so the batching caller must receive the complete list.
 */
export function solanaMints(issuer) {
  const tokens = Array.isArray(issuer?.tokens) ? issuer.tokens : [];
  const mints = [];

  for (const token of tokens) {
    const mint = readString(token?.platforms?.solana);
    if (mint !== null) mints.push(mint);
  }

  return [...new Set(mints)];
}

/**
 * Pools out of a `tokens/multi?include=top_pools` response.
 *
 * They arrive in `included`, not `data`: `data` holds the tokens and the pools
 * are sideloaded. Reading `data` here would silently find zero pools and report a
 * false FAIL.
 */
export function poolsFromTokenMulti(response) {
  const included = Array.isArray(response?.included) ? response.included : [];
  const pools = [];

  for (const entry of included) {
    if (entry?.type !== "pool") continue;
    const address = readString(entry?.attributes?.address);
    if (address === null) continue;
    pools.push({ address, reserveUsd: readNumber(entry?.attributes?.reserve_in_usd) });
  }

  return pools;
}

/** Splits a list into chunks of at most `size`. */
export function chunk(items, size) {
  const chunks = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

/**
 * Trades that carry both a USD volume and a timestamp.
 *
 * Both, because each alone is unusable: a volume without a timestamp cannot be
 * placed inside the 30-day window, and a timestamp without a volume cannot be
 * compared to a fee estimate. Anomalous trades are counted, not dropped — the
 * brief says to keep them separate, and the caller records how many there were.
 */
export function describeTrades(trades) {
  let usable = 0;
  let anomalous = 0;

  for (const trade of trades) {
    const attributes = trade?.attributes ?? trade;
    const volume = readNumber(attributes?.volume_in_usd);
    const timestamp = readString(attributes?.block_timestamp);
    if (volume !== null && timestamp !== null) usable += 1;
    if (attributes?.is_anomalous === true) anomalous += 1;
  }

  return { usable, total: trades.length, anomalous };
}
