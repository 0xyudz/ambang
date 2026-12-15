/**
 * Raw liquidity-event JSON to a normalized `LiquidityEvent`.
 *
 * ## Why amounts stay decimal strings
 *
 * Measured live: one event's `volume_in_usd` carried 88 decimal places and
 * `base_token_price_in_usd` carried 64. A `number` would silently round both, and every
 * consumer would then inherit this file's rounding decision. The engine is the layer
 * allowed to decide when precision is lost, so the mapper keeps the string and the
 * precision travels with it.
 *
 * ## Why a malformed row is dropped rather than fatal
 *
 * A liquidity event is a *supplementary* record: the pool's price, liquidity and volume
 * are already established by the detail read, and this series explains how the pool's
 * liquidity got that way. One corrupt row out of fifty must not destroy the other
 * forty-nine — but it must not be silently swallowed either, so the count of dropped rows
 * travels beside the events and a surface can say "47 of 50 read".
 *
 * That is deliberately *not* the rule the candle mapper follows. A corrupt candle changes
 * every percentage computed from the series, so there the whole read is refused; a corrupt
 * event changes nothing downstream, so here it is dropped and counted. The difference is
 * whether the row is an input to a calculation or a row in a list.
 */
import { absent, present } from "../../../core/market/observed.js";
import type { LiquidityEvent, Observed } from "../../../core/types/market-data.js";
import type { RawLiquidityEvent } from "../endpoints/liquidity-events.js";

/** What one mapping pass produced, and what it could not read. */
export type LiquidityEventMapping = {
  readonly events: Observed<readonly LiquidityEvent[]>;
  /** Rows that were present but could not be read. `0` on a clean read. */
  readonly dropped: number;
};

/**
 * Maps a page of raw events.
 *
 * An empty input is `absent` rather than `present([])`: "this pool had no liquidity events
 * in the window" and "the read returned nothing" are different findings, and an empty array
 * would render identically to a pool whose events were never fetched.
 */
export function mapLiquidityEvents(raw: readonly RawLiquidityEvent[]): LiquidityEventMapping {
  if (raw.length === 0) {
    return {
      events: absent("the provider returned no liquidity events for this pool"),
      dropped: 0,
    };
  }

  const mapped: LiquidityEvent[] = [];
  let dropped = 0;

  for (const row of raw) {
    const event = mapOne(row);
    if (event === null) {
      dropped += 1;
      continue;
    }
    mapped.push(event);
  }

  if (mapped.length === 0) {
    return {
      events: absent(`all ${String(dropped)} liquidity events returned were unreadable`),
      dropped,
    };
  }

  return { events: present(mapped), dropped };
}

/**
 * One event, or `null` when it cannot be attributed to an instant and a direction.
 *
 * Those two fields are required because they are what a timeline is made of: an event with
 * no timestamp cannot be placed, and one with no `add`/`remove` cannot be read. Every other
 * field is optional and reported as absent, because a partial event still tells a reader
 * that liquidity moved at a moment.
 */
function mapOne(row: RawLiquidityEvent): LiquidityEvent | null {
  const attributes = row.attributes;
  if (typeof attributes !== "object" || attributes === null) return null;

  const fields = attributes as Record<string, unknown>;
  const blockTimestamp = fields.block_timestamp;
  const kind = fields.kind;

  if (typeof blockTimestamp !== "string" || blockTimestamp === "") return null;
  if (kind !== "add" && kind !== "remove") return null;

  return {
    kind,
    blockTimestamp,
    txHash: readText(fields.tx_hash, "tx_hash"),
    blockNumber: readNumber(fields.block_number, "block_number"),
    txFromAddress: readText(fields.tx_from_address, "tx_from_address"),
    baseTokenAddress: readText(fields.base_token_address, "base_token_address"),
    baseTokenAmount: readDecimal(fields.base_token_amount, "base_token_amount"),
    quoteTokenAddress: readText(fields.quote_token_address, "quote_token_address"),
    quoteTokenAmount: readDecimal(fields.quote_token_amount, "quote_token_amount"),
    volumeInUsd: readDecimal(fields.volume_in_usd, "volume_in_usd"),
  };
}

/** A string field, or `absent` naming the key. */
function readText(value: unknown, key: string): Observed<string> {
  return typeof value === "string" && value !== ""
    ? present(value)
    : absent(`the response carried no ${key}`);
}

/** A numeric field, or `absent` naming the key. */
function readNumber(value: unknown, key: string): Observed<number> {
  return typeof value === "number" && Number.isFinite(value)
    ? present(value)
    : absent(`the response carried no ${key}`);
}

/**
 * A decimal field, kept as the string the provider sent.
 *
 * Numbers are accepted and stringified because a provider that sent `1.5` unquoted is
 * still describing the same amount; refusing it would drop a readable event over a
 * formatting difference the reader cannot see.
 */
function readDecimal(value: unknown, key: string): Observed<string> {
  if (typeof value === "string" && value !== "") return present(value);
  if (typeof value === "number" && Number.isFinite(value)) return present(String(value));

  return absent(`the response carried no ${key}`);
}
