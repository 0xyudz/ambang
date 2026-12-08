/**
 * Raw trade rows to `MarketTrade[]`.
 *
 * ## What was verified live
 *
 * `trades/range` returns `{ data: [{ id, type, attributes }], meta: { next_cursor } }`.
 * Each `attributes` object carries `block_timestamp` (an ISO string),
 * `kind`, `volume_in_usd` (a decimal **string**), `price_from_in_usd`,
 * `is_anomalous` (a real boolean), and a cursor-relevant `block_number`.
 *
 * ## Why anomalous trades are kept, not filtered
 *
 * The API sets `is_anomalous` itself and the recorder requests them
 * deliberately: dropping a trade Ambang did not like the look of would change a
 * volume figure without saying so. The flag travels on the record, and a
 * consumer that wants to exclude them can, visibly.
 *
 * ## Why `volume_in_usd` stays a string
 *
 * Same rule as the rest of the adapter. Summing a series of decimal strings into
 * a double here would put this file's rounding into every downstream total.
 */
import type { MarketTrade, Observed } from "../../../core/types/market-data.js";
import { absent, present } from "../../../core/market/observed.js";
import { readDecimal, readText } from "./market-fields.js";

/** One row as the endpoint returns it. */
export type RawTradeRow = {
  readonly id?: unknown;
  readonly attributes?: unknown;
};

export type RawTradesResponse = {
  readonly data?: unknown;
  readonly meta?: unknown;
};

type RawTradeFields = {
  readonly block_timestamp?: unknown;
  readonly kind?: unknown;
  readonly volume_in_usd?: unknown;
  readonly price_from_in_usd?: unknown;
  readonly is_anomalous?: unknown;
};

/**
 * Maps rows, skipping entries that carry no usable attributes.
 *
 * A malformed row is dropped rather than turned into a zero-volume trade: a
 * placeholder row would be counted in `trades.length` and would misstate both
 * the activity count and the volume.
 */
export function mapTrades(rows: unknown): readonly MarketTrade[] {
  if (!Array.isArray(rows)) {
    throw new Error("mapTrades: expected an array of trade rows");
  }

  return rows.flatMap((row) => {
    const mapped = mapTrade(row);
    return mapped === null ? [] : [mapped];
  });
}

function mapTrade(row: unknown): MarketTrade | null {
  const attributes = readAttributes(row);
  if (attributes === null) return null;

  const blockTimestamp = readText(attributes.block_timestamp, "block_timestamp");
  if (!blockTimestamp.present) return null;

  return {
    blockTimestamp: blockTimestamp.value,
    kind: textOrEmpty(attributes.kind),
    volumeUsd: readDecimal(attributes.volume_in_usd, "volume_in_usd"),
    priceFromUsd: readDecimal(attributes.price_from_in_usd, "price_from_in_usd"),
    isAnomalous: attributes.is_anomalous === true,
  };
}

function readAttributes(row: unknown): RawTradeFields | null {
  if (typeof row !== "object" || row === null) return null;
  const attributes = (row as { readonly attributes?: unknown }).attributes;
  if (typeof attributes !== "object" || attributes === null) return null;
  return attributes as RawTradeFields;
}

/** `kind` is `"buy"`/`"sell"` in every response measured; absent becomes `""`. */
function textOrEmpty(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * The next cursor from `meta`, or `null` when this was the last page.
 *
 * Passed back unchanged — it is opaque. `null` and `undefined` both mean "no
 * more pages", which is the API's own convention and the only termination signal
 * this endpoint gives.
 */
export function readNextCursor(body: RawTradesResponse): string | null {
  const meta = body.meta as { readonly next_cursor?: unknown } | undefined;
  const cursor = meta?.next_cursor;
  return typeof cursor === "string" && cursor !== "" ? cursor : null;
}

/** The rows from a response body, or a thrown error naming the shape problem. */
export function readTradeRows(body: RawTradesResponse): readonly RawTradeRow[] {
  if (!Array.isArray(body.data)) throw new Error("readTradeRows: response has no `data` array");
  return body.data.filter((row): row is RawTradeRow => typeof row === "object" && row !== null);
}

/** Kept for symmetry with the other mappers; a one-line pass-through. */
export function tradeVolumeOf(trade: MarketTrade): Observed<string> {
  return trade.volumeUsd.present ? present(trade.volumeUsd.value) : absent(trade.volumeUsd.reason);
}
