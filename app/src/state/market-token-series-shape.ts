/**
 * Runtime checks for a token-series payload.
 *
 * ## Why this module refuses a payload that names a pool
 *
 * The provider picks the token's most liquid pool for the candles and **does not report which
 * one**. That is a measured fact about the endpoint, not a limitation of this build: the response
 * carries exactly `data` and `meta`, and `meta` names two tokens.
 *
 * So `seriesPool` travels as `null` beside `seriesPoolReason`. This verifier refuses any payload
 * where `seriesPool` is *not* `null` — including one from a newer deployment that has started
 * filling the field in. Two reasons that refusal is worth the strictness:
 *
 *   - A surface that received a pool here would print a venue attribution it cannot support, and
 *     the reader would believe the candles were that pool's own series.
 *   - A future deployment that genuinely learns the source pool would have to change this
 *     verifier deliberately. That is the correct amount of friction for a claim this strong:
 *     silently accepting the field would let an upstream change turn a token series into a pool
 *     series without anyone deciding to.
 *
 * ## Why the source block is four `Observed`s rather than four strings
 *
 * `meta` is documented but not guaranteed. A page that carried no `meta` yields absent fields
 * carrying the reason, and a surface can print "the provider did not name the base token" instead
 * of an empty cell. Normalising those to `""` would destroy the reason.
 *
 * ## Why the quote symbol is not the unit of the candles
 *
 * Measured: SOL's series reported `quote: MONERO`, USDC's `quote: Stellar`, JUP's `quote: SOL` —
 * the source pool's quote asset — while every returned close was USD (SOL closed at 57.785 against
 * a pool `base_token_price_usd` of 57.90). So `quoteSymbol` is context about the source pool. A
 * surface that printed it as a denomination would label a USD series an XMR series; that is a
 * rendering rule, which is why this verifier only checks the field is present and never inspects
 * its value.
 */
import type { Freshness, Observed } from "../../../core/types/market-data.js";
import { isFreshness, isObserved, isRecord, readEnvelope, refuse } from "./market-shape-primitives.js";
import type { Verified } from "./market-shape-primitives.js";
import type { CandleTuple } from "./market-history-shape.js";
import { isTape } from "./market-token-tape-shape.js";
import type { TokenTapePayload } from "./market-token-tape-shape.js";

/** The four fields the source block carries. Each is `Observed`, so a gap keeps its reason. */
export type TokenSourcePayload = {
  readonly baseSymbol: Observed<string>;
  readonly baseAddress: Observed<string>;
  readonly quoteSymbol: Observed<string>;
  readonly quoteAddress: Observed<string>;
};

/**
 * How much of the requested window a token read achieved.
 *
 * A token read has no trade *range*, so there is no `tradesDays` here: the tape is a lookback
 * window named by `tradingPeriod`, not a day count clamped to the range endpoint's limit. Every
 * other field is the same rule as a pool history read.
 */
export type TokenCoverage = {
  readonly requestedDays: number;
  readonly timeframe: string;
  readonly candles: number;
  readonly oldestTs: number | null;
  readonly newestTs: number | null;
  readonly spanSeconds: number | null;
  readonly pages: number;
  readonly stopReason: string;
  readonly reachedRequestedWindow: boolean;
};

/** The token-series payload, as the bridge sends it. */
export type TokenSeriesPayload = {
  readonly tokenAddress: string;
  /** Always `null` on the wire; this verifier refuses anything else. */
  readonly seriesPool: null;
  readonly seriesPoolReason: string;
  readonly source: TokenSourcePayload;
  readonly ohlcv: Observed<readonly CandleTuple[]>;
  readonly coverage: TokenCoverage;
  readonly tape: TokenTapePayload;
  readonly freshness: Freshness;
};

export type { TokenTapePayload, TokenTradePayload } from "./market-token-tape-shape.js";

/** Verifies a token-series payload, refusing one that claims a source pool. */
export function verifyTokenSeriesPayload(value: unknown): Verified<TokenSeriesPayload> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const checked = checkTokenSeriesData(envelope.data);
  if (!checked.ok) return refuse(checked.why);

  return { ok: true, origin: envelope.origin, data: checked.payload };
}

/** Either the payload, or the sentence naming which requirement it failed. */
type SeriesCheck =
  | { readonly ok: true; readonly payload: TokenSeriesPayload }
  | { readonly ok: false; readonly why: string };

/**
 * Checks the data half once, narrowing as it goes.
 *
 * The same rule as `market-history-shape.ts`: the returned object is built from values TypeScript
 * has already narrowed, so no cast can assert a field the check did not establish.
 *
 * `seriesPool` is checked *first*, before the figures. A payload that named a pool would be a
 * different kind of series than this module can render, and there is no point verifying the
 * candles of a payload that must be refused anyway.
 */
function checkTokenSeriesData(data: unknown): SeriesCheck {
  if (!isRecord(data)) return { ok: false, why: "The token-series payload is not an object." };
  if (data.seriesPool !== null) return { ok: false, why: NAMED_POOL };

  const fields = readFields(data);
  if (!fields.ok) return fields;

  return { ok: true, payload: fields.payload };
}

/**
 * Why a payload naming a source pool is refused.
 *
 * Worded for a reader, not for a log: it says what the provider does not report and why this
 * build will not render an attribution it cannot support.
 */
const NAMED_POOL =
  "The token-series payload names a source pool. The provider does not report which pool the " +
  "candles came from, so this build cannot render an attribution it cannot support.";

/**
 * The remaining fields, in the order a reader would want a refusal reported.
 *
 * Split into the two halves of the payload — what the series is about, and the series itself —
 * so neither function carries every check in one complexity budget, and so the `seriesPool`
 * refusal in `checkTokenSeriesData` always comes first.
 */
function readFields(
  data: Record<string, unknown>,
): { readonly ok: true; readonly payload: TokenSeriesPayload } | { readonly ok: false; readonly why: string } {
  const identity = readIdentity(data);
  if (!identity.ok) return identity;

  const series = readSeries(data);
  if (!series.ok) return series;

  return { ok: true, payload: { ...identity.value, ...series.value } };
}

/** What the payload says it is about: the token, and the reason it names no pool. */
function readIdentity(
  data: Record<string, unknown>,
): { readonly ok: true; readonly value: Pick<TokenSeriesPayload, "tokenAddress" | "seriesPool" | "seriesPoolReason" | "source"> } | { readonly ok: false; readonly why: string } {
  const { tokenAddress, seriesPoolReason, source } = data;
  if (typeof tokenAddress !== "string") {
    return { ok: false, why: "The token-series payload does not name a token." };
  }
  if (typeof seriesPoolReason !== "string" || seriesPoolReason === "") {
    return { ok: false, why: "The token-series payload does not say why it names no source pool." };
  }
  if (!isSource(source)) {
    return { ok: false, why: "The token-series payload's source block is not four observed fields." };
  }

  return { ok: true, value: { tokenAddress, seriesPool: null, seriesPoolReason, source } };
}

/** The series itself: candles, the window they cover, the tape, and freshness. */
function readSeries(
  data: Record<string, unknown>,
): { readonly ok: true; readonly value: Pick<TokenSeriesPayload, "ohlcv" | "coverage" | "tape" | "freshness"> } | { readonly ok: false; readonly why: string } {
  const { ohlcv, coverage, tape, freshness } = data;
  if (!isObserved(ohlcv, isCandleList)) {
    return { ok: false, why: "The token-series payload's candles are not a candle series." };
  }
  if (!isCoverage(coverage)) {
    return { ok: false, why: "The token-series payload carries no coverage." };
  }
  if (!isTape(tape)) {
    return { ok: false, why: "The token-series payload's tape is not a tape." };
  }
  if (!isFreshness(freshness)) {
    return { ok: false, why: "The token-series payload carries no freshness." };
  }

  return { ok: true, value: { ohlcv, coverage, tape, freshness } };
}

/** The four `Observed<string>` fields of the source block. */
function isSource(value: unknown): value is TokenSourcePayload {
  if (!isRecord(value)) return false;

  return (
    isObserved(value.baseSymbol, isText) &&
    isObserved(value.baseAddress, isText) &&
    isObserved(value.quoteSymbol, isText) &&
    isObserved(value.quoteAddress, isText)
  );
}

/**
 * The coverage object, by field table.
 *
 * Written out rather than shared with the pool history verifier: the two objects are not the same
 * object (`tradesDays` exists on one and not the other), and a shared table would have to be
 * parameterised to say so.
 */
const COVERAGE_FIELDS: Readonly<Record<keyof TokenCoverage, (part: unknown) => boolean>> = {
  requestedDays: isNumber,
  timeframe: isString,
  candles: isNumber,
  oldestTs: isNullableNumber,
  newestTs: isNullableNumber,
  spanSeconds: isNullableNumber,
  pages: isNumber,
  stopReason: isString,
  reachedRequestedWindow: isBoolean,
};

function isCoverage(value: unknown): value is TokenCoverage {
  if (!isRecord(value)) return false;

  return (Object.keys(COVERAGE_FIELDS) as (keyof TokenCoverage)[]).every((key) =>
    COVERAGE_FIELDS[key](value[key]),
  );
}

/**
 * A candle series: an array of six-number tuples.
 *
 * Arity and numeric type only. The OHLC relationships were validated by `mapCandles` at the
 * boundary, and re-checking them here would be a second copy of that rule to drift from.
 */
function isCandleList(value: unknown): value is readonly CandleTuple[] {
  if (!Array.isArray(value)) return false;

  return value.every(
    (row) => Array.isArray(row) && row.length === 6 && row.every((cell) => typeof cell === "number"),
  );
}

function isText(part: unknown): part is string {
  return typeof part === "string";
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
