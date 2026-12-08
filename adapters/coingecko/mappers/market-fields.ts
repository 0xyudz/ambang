/**
 * Reading individual fields out of a raw CoinGecko pool resource.
 *
 * Every function here returns an `Observed`, so a missing field arrives at the
 * product as a reason rather than as a zero. That is the entire job of this
 * module: the API returns `null` for `pool_fee_percentage` on every Solana pool
 * measured, omits `market_cap_usd` for some, and wraps its 24h figures in a
 * `{m5, m15, m30, h1, h6, h24}` object whose members are strings — and each of
 * those cases has a different correct answer.
 *
 * ## Why decimals are never parsed
 *
 * `reserve_in_usd` and the `volume_usd` members are decimal strings with more
 * precision than a double holds. `PoolMeta.reserveInUsd` already establishes the
 * rule for this repo, and the reasoning is the same: parsing here would mean
 * every consumer inherited this file's rounding. The engine is the layer allowed
 * to decide when precision is lost, and it is not this one.
 *
 * ## Why `readNumber` exists at all
 *
 * Transaction counts are genuinely integers in the response, so returning them
 * as strings would be a lie in the other direction. The rule is "do not coerce",
 * not "everything is a string".
 */
import type { Observed, TradeActivity } from "../../../core/types/market-data.js";
import { absent, present } from "../../../core/market/observed.js";

/** The subset of a pool resource this module reads. Extra keys are ignored. */
export type RawPoolFields = {
  readonly address?: unknown;
  readonly name?: unknown;
  readonly pool_name?: unknown;
  readonly base_token_price_usd?: unknown;
  readonly reserve_in_usd?: unknown;
  readonly fdv_usd?: unknown;
  readonly market_cap_usd?: unknown;
  readonly pool_created_at?: unknown;
  readonly pool_fee_percentage?: unknown;
  readonly volume_usd?: unknown;
  readonly transactions?: unknown;
};

/** A non-empty decimal string, kept exactly as sent. */
export function readDecimal(value: unknown, field: string): Observed<string> {
  if (value === null || value === undefined) return absent(`${field} was null or omitted`);
  if (typeof value === "number" && Number.isFinite(value)) return present(String(value));
  if (typeof value !== "string") return absent(`${field} was not a decimal string`);
  if (value.trim() === "") return absent(`${field} was an empty string`);

  return present(value);
}

/** A non-empty string that is not a number, such as a name or an instant. */
export function readText(value: unknown, field: string): Observed<string> {
  if (typeof value !== "string" || value.trim() === "") return absent(`${field} was not a non-empty string`);
  return present(value);
}

/** A finite integer, such as a transaction count. */
export function readNumber(value: unknown, field: string): Observed<number> {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return absent(`${field} was not a finite number`);
  }
  return present(value);
}

/**
 * One member of the `{m5, m15, m30, h1, h6, h24}` wrapper.
 *
 * The wrapper is present on the list and detail endpoints but its members are
 * decimal strings, and a pool younger than the window carries `null`. Both are
 * reported rather than flattened to zero.
 */
export function readWindowDecimal(
  wrapper: unknown,
  window: string,
  field: string,
): Observed<string> {
  if (typeof wrapper !== "object" || wrapper === null) {
    return absent(`${field} was not an object`);
  }

  return readDecimal((wrapper as Record<string, unknown>)[window], `${field}.${window}`);
}

/** The 24h volume, which is the member every surface actually reads. */
export function readVolume24h(fields: RawPoolFields): Observed<string> {
  return readWindowDecimal(fields.volume_usd, "h24", "volume_usd");
}

/**
 * 24h trade activity.
 *
 * Returns the whole wrapper absent when the API omitted it, rather than three
 * separately-absent members: a missing `transactions` object is one finding
 * ("this endpoint did not return trade counts"), not three.
 */
export function readTradeActivity(fields: RawPoolFields): Observed<TradeActivity> {
  const wrapper = fields.transactions;
  if (typeof wrapper !== "object" || wrapper === null) {
    return absent("transactions was not an object");
  }

  return present({
    buys: readWindowNumber(wrapper, "buys"),
    sells: readWindowNumber(wrapper, "sells"),
    uniqueTraders: readWindowNumber(wrapper, "unique_traders"),
  });
}

/**
 * A trade-count member for the 24h window.
 *
 * The counts live under `transactions.h24.{buys,sells,buyers,sellers,unique_traders}`.
 * `unique_traders` is read in preference to summing buyers and sellers, because
 * one wallet can be both and the sum would overstate the count.
 */
function readWindowNumber(wrapper: unknown, member: string): Observed<number> {
  const h24 = (wrapper as Record<string, unknown>)["h24"];
  if (typeof h24 !== "object" || h24 === null) return absent(`transactions.h24 was not an object`);

  return readNumber((h24 as Record<string, unknown>)[member], `transactions.h24.${member}`);
}
