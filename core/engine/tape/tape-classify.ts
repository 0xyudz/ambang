/**
 * One `trades/range` row, turned into either a priced trade or a named exclusion.
 *
 * ## Why the checks run in this order
 *
 * The anomaly check comes first. `is_anomalous` is the API's own judgement that a
 * row is unusable, so pricing it before discarding it would let a bad row influence
 * the bucket range even though its volume was later dropped — the histogram's
 * `minPrice` would come from a trade nothing else counted.
 *
 * The day check comes next, and it is not redundant with the request. Measured on
 * Orca, page one of `from=2026-12-03, to=2026-12-04`:
 *
 * ```
 * 300 rows, 21 of them stamped 2026-12-04T00:00:00Z, $22,507.64 of volume
 * ```
 *
 * `to` is inclusive to the exact timestamp, so the request alone cannot keep the
 * next day out. The timestamp filter is what does it, and it must run before the
 * row can contribute a price.
 *
 * ## Why an unreadable number is an exclusion and not a zero
 *
 * `Number(null)` is `0` and `Number("")` is `0`. Reading either as a price would
 * place a phantom trade at the bottom of the range, and reading it as a volume
 * would add nothing while still counting the row as used. Both are excluded by
 * name so the tape can report how many rows it could not price.
 */
import { basePriceUsd, tradeSide } from "./price-orientation.js";
import { isOnUtcDay } from "./tape-window.js";
import type { PricedTrade } from "./tape-buckets.js";
import type { OrientationAddresses, TradeSide } from "./price-orientation.js";

/** One trade row, reduced to the fields the tape needs. Extra fields are ignored. */
export type RawTradeRow = {
  readonly kind?: unknown;
  readonly from_token_address?: unknown;
  readonly to_token_address?: unknown;
  readonly price_from_in_usd?: unknown;
  readonly price_to_in_usd?: unknown;
  readonly volume_in_usd?: unknown;
  readonly block_timestamp?: unknown;
  readonly is_anomalous?: unknown;
};

/** Why a row could not contribute a priced trade. Every count is reported. */
export type TapeExclusions = {
  /** Rows the API itself flagged as unusable. Counted, then dropped. */
  readonly anomalous: number;
  /** Rows whose two token addresses do not resolve to this pair. */
  readonly unresolved: number;
  /** Rows stamped outside the UTC day this tape covers. */
  readonly offDay: number;
  /** Rows with a missing or non-positive price or volume. */
  readonly unusable: number;
};

export type TradeOutcome =
  | {
      readonly kind: "priced";
      readonly trade: PricedTrade;
      readonly side: Exclude<TradeSide, "unresolved">;
    }
  | { readonly kind: "excluded"; readonly reason: keyof TapeExclusions };

export type ClassifyInput = {
  readonly baseMint: string | null;
  readonly quoteMint: string | null;
  /** `YYYY-MM-DD`, the UTC day this tape covers. */
  readonly date: string;
};

/** Classifies one row. Pure: the same row and day always give the same outcome. */
export function classifyTrade(row: RawTradeRow, input: ClassifyInput): TradeOutcome {
  if (row.is_anomalous === true) return { kind: "excluded", reason: "anomalous" };

  const timestamp = asString(row.block_timestamp);
  if (!isOnUtcDay(timestamp, input.date)) return { kind: "excluded", reason: "offDay" };

  const side = tradeSide(addresses(row, input));
  if (side === "unresolved") return { kind: "excluded", reason: "unresolved" };

  const price = basePriceUsd({
    priceFromUsd: asNumber(row.price_from_in_usd),
    priceToUsd: asNumber(row.price_to_in_usd),
    side,
  });
  const volumeUsd = asNumber(row.volume_in_usd);

  if (price === null || volumeUsd === null || volumeUsd <= 0 || timestamp === null) {
    return { kind: "excluded", reason: "unusable" };
  }

  return { kind: "priced", trade: { price, volumeUsd, timestamp }, side };
}

function addresses(row: RawTradeRow, input: ClassifyInput): OrientationAddresses {
  return {
    fromTokenAddress: asString(row.from_token_address),
    toTokenAddress: asString(row.to_token_address),
    baseMint: input.baseMint,
    quoteMint: input.quoteMint,
  };
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * A finite number from a JSON number or a decimal string, else `null`.
 *
 * `Number("")` is `0`, so the empty string is rejected before conversion rather
 * than after: a blank field is a missing value, not a measurement of zero.
 */
function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim() === "") return null;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
