/**
 * Runtime checks for a historical-read payload.
 *
 * ## Why this is its own module
 *
 * A history payload is the only one whose *shape* can look fine while the claim it
 * supports is false. A pool created four hours ago returns one candle; a deep pool
 * returns a year. Both are `{ present: true, value: [...] }`, so a chart rendered
 * from the candles alone would present one point and one year identically. The
 * coverage object is what distinguishes them, which makes it the one field this
 * module must refuse a payload over — and that refusal is a different question
 * from "is this a pool record", so it does not belong in the same file.
 *
 * ## Why `Observed` is preserved rather than normalised
 *
 * An absent candle series carries the sentence explaining why — a young pool, a
 * window with no buckets, a read that failed. Rewriting that to an empty array
 * would turn "this pool has no daily history yet" into "this pool did nothing",
 * which is a different and false claim.
 */
import type { Freshness, Observed } from "../../../core/types/market-data.js";
import { isFreshness, isObserved, isRecord, readEnvelope, refuse } from "./market-shape-primitives.js";
import type { Verified } from "./market-shape-primitives.js";

/** One candle: `[timestamp, open, high, low, close, volume]`, all numbers. */
export type CandleTuple = readonly [number, number, number, number, number, number];

/** How much of a requested window a history read achieved. */
export type HistoryCoverage = {
  readonly requestedDays: number;
  readonly timeframe: string;
  readonly candles: number;
  readonly oldestTs: number | null;
  readonly newestTs: number | null;
  readonly spanSeconds: number | null;
  readonly pages: number;
  readonly stopReason: string;
  readonly reachedRequestedWindow: boolean;
  readonly tradesDays: number;
};

/** The history payload, as the bridge sends it. */
export type HistoryPayload = {
  readonly poolAddress: string;
  readonly ohlcv: Observed<readonly CandleTuple[]>;
  readonly trades: Observed<readonly unknown[]>;
  readonly coverage: HistoryCoverage;
  readonly tradesReason: string | null;
  readonly freshness: Freshness;
};

/**
 * Verifies a history payload, refusing one whose coverage is missing.
 *
 * The order is: envelope, then the data's own shape, then the parts a chart cannot be
 * drawn without. Coverage is checked before freshness because a payload with candles but
 * no coverage cannot be rendered honestly at all, while one with coverage but no
 * freshness can be rendered with a dash where the age belongs.
 */
export function verifyHistoryPayload(value: unknown): Verified<HistoryPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const checked = checkHistoryData(envelope.data);
  if (!checked.ok) return refuse(checked.why);

  return { ok: true, origin: envelope.origin, data: checked.payload };
}

/** Either a payload, or the sentence naming which requirement it failed. */
type HistoryCheck =
  | { readonly ok: true; readonly payload: HistoryPayload }
  | { readonly ok: false; readonly why: string };

/**
 * Checks the data half once, narrowing as it goes.
 *
 * Written as one pass over destructured fields rather than as a separate "is it valid?"
 * predicate followed by a cast: a predicate and a cast can disagree, and the disagreement
 * would be invisible — the cast would assert exactly the fields the predicate had just
 * failed to establish. Here the object that is returned is built from values TypeScript
 * has already narrowed.
 *
 * Each refusal names the missing part, because "invalid payload" tells a reader nothing
 * about whether their pool is young or their deployment is stale.
 */
function checkHistoryData(data: unknown): HistoryCheck {
  if (!isRecord(data)) return { ok: false, why: "The history payload is not an object." };

  const { poolAddress, ohlcv, trades, coverage, tradesReason, freshness } = data;
  if (typeof poolAddress !== "string") {
    return { ok: false, why: "The history payload does not name a pool." };
  }
  if (!isObserved(ohlcv, isCandleList)) {
    return { ok: false, why: "The history payload's candles are not a candle series." };
  }
  if (!isObserved(trades, isTradeList)) {
    return { ok: false, why: "The history payload's trades are not a list." };
  }
  if (!isCoverage(coverage)) {
    // Without coverage a chart cannot state its window, and a short series would be
    // indistinguishable from a complete one.
    return { ok: false, why: "The history payload carries no coverage." };
  }
  if (!isFreshness(freshness)) {
    return { ok: false, why: "The history payload carries no freshness." };
  }
  if (!isNullableString(tradesReason)) {
    return { ok: false, why: "The history payload's trade reason is neither a sentence nor null." };
  }

  return { ok: true, payload: { poolAddress, ohlcv, trades, coverage, tradesReason, freshness } };
}

/**
 * A sentence, or `null` for "the tape was read".
 *
 * `null` and `""` are different: `null` means the trade read succeeded, so there is no
 * reason to state; an empty string would be a reason that says nothing.
 */
function isNullableString(part: unknown): part is string | null {
  return part === null || typeof part === "string";
}

/**
 * A candle series: an array of six-number tuples.
 *
 * Checked element-wise rather than by array-ness alone, because a candle is what
 * every figure on the historical surface is computed from and a tuple of the wrong
 * arity would silently become `undefined` in the arithmetic. The check stops at
 * arity and numeric type; it does not re-validate OHLC relationships, which
 * `mapCandles` already did at the boundary and which a second copy would drift
 * from.
 */
function isCandleList(value: unknown): value is readonly CandleTuple[] {
  if (!Array.isArray(value)) return false;

  return value.every(
    (row) =>
      Array.isArray(row) && row.length === 6 && row.every((cell) => typeof cell === "number"),
  );
}

/** A trade list. Individual trades are not re-verified: no figure is computed from them here. */
function isTradeList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/**
 * The coverage object a history payload must carry.
 *
 * Written as a field table rather than a chain of `&&`: the requirement is "every one
 * of these keys has this kind of value", and a table says that in a form where adding
 * a field cannot silently forget to join the chain. `nullableNumber` is the one
 * non-trivial rule — a series with no candles has no bounds, and `null` there is a
 * correct answer rather than a missing one.
 */
const COVERAGE_FIELDS: Readonly<Record<keyof HistoryCoverage, (part: unknown) => boolean>> = {
  requestedDays: isNumber,
  timeframe: isString,
  candles: isNumber,
  oldestTs: isNullableNumber,
  newestTs: isNullableNumber,
  spanSeconds: isNullableNumber,
  pages: isNumber,
  stopReason: isString,
  reachedRequestedWindow: isBoolean,
  tradesDays: isNumber,
};

function isCoverage(value: unknown): value is HistoryCoverage {
  if (!isRecord(value)) return false;

  return (Object.keys(COVERAGE_FIELDS) as (keyof HistoryCoverage)[]).every((key) =>
    COVERAGE_FIELDS[key](value[key]),
  );
}

function isNumber(part: unknown): boolean {
  return typeof part === "number";
}

function isString(part: unknown): boolean {
  return typeof part === "string";
}

function isBoolean(part: unknown): boolean {
  return typeof part === "boolean";
}

function isNullableNumber(part: unknown): boolean {
  return part === null || typeof part === "number";
}
