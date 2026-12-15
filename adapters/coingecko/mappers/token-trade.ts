/**
 * Raw token-tape rows to `TokenTrade[]`, with direction derived rather than trusted.
 *
 * ## Why this is not `mapTrades`
 *
 * `mapTrades` reads the pool tape, where `kind` is relative to the pool's base token — the
 * question "did the base token get bought" is exactly what `kind` answers, so that mapper reads
 * it and is right to.
 *
 * The token tape is a different series. Its rows come from many pools, each with its own base
 * token, and `kind` stays relative to *that pool's* base. Measured live on the USDC tape: four of
 * eight rows had `from_token_address === USDC` and `kind === "buy"`. Passing that `kind` through
 * would tell a reader a wallet bought USDC on a row where it sold USDC.
 *
 * So direction is computed against the queried token:
 *
 *   - the queried token is the `to_token_address` → it was bought  → `"buy"`
 *   - the queried token is the `from_token_address` → it was sold → `"sell"`
 *   - neither → `"unknown"`, because a row that names neither side cannot be attributed
 *
 * `"unknown"` is deliberately not folded into one of the other two: a row whose addresses are
 * missing or unrelated is not evidence of a direction, and picking one would be the same class of
 * error as reading `kind`.
 *
 * ## Why a row with no timestamp is dropped and a row with no direction is kept
 *
 * A row with no instant cannot be placed in a series at all, so it is dropped and counted — the
 * same rule `mapLiquidityEvents` follows. A row with a timestamp but an unresolvable direction is
 * still a real trade at a real instant with a real volume; discarding it would understate the
 * tape. It is kept, marked `"unknown"`, and a surface can count them.
 *
 * ## Why the counterparty address is kept even when it is the pool's own other side
 *
 * "USDC moved" is not a fact until it has a "against what". The address is the only non-guessed
 * answer, and it is what lets a reader see that a tape spans venues rather than one pool.
 */
import { absent, present } from "../../../core/market/observed.js";
import type { Observed, TokenTrade } from "../../../core/types/market-data.js";
import { readDecimal, readText } from "./market-fields.js";

/** The fields of one token-tape row that this mapper reads. */
type RawTokenTradeFields = {
  readonly block_timestamp?: unknown;
  readonly volume_in_usd?: unknown;
  readonly is_anomalous?: unknown;
  readonly from_token_address?: unknown;
  readonly to_token_address?: unknown;
  readonly pool_address?: unknown;
  readonly pool_dex?: unknown;
};

/** What one page of token-tape rows mapped to, and how many were unreadable. */
export type MappedTokenTrades = {
  readonly trades: readonly TokenTrade[];
  /** Rows dropped because they carried no usable timestamp. */
  readonly dropped: number;
};

/**
 * Maps rows against the token that was queried.
 *
 * `tokenAddress` is required and not inferred: without it there is no side to call "bought", and
 * a mapper that guessed would be deriving a direction from the pool's `kind` again by another
 * route.
 */
export function mapTokenTrades(rows: unknown, tokenAddress: string): MappedTokenTrades {
  if (!Array.isArray(rows)) throw new Error("mapTokenTrades: expected an array of trade rows");

  const trades: TokenTrade[] = [];
  let dropped = 0;

  for (const row of rows) {
    const mapped = mapTokenTrade(row, tokenAddress);
    if (mapped === null) {
      dropped += 1;
      continue;
    }
    trades.push(mapped);
  }

  return { trades, dropped };
}

function mapTokenTrade(row: unknown, tokenAddress: string): TokenTrade | null {
  const fields = readAttributes(row);
  if (fields === null) return null;

  const blockTimestamp = readText(fields.block_timestamp, "block_timestamp");
  // No instant, no place in a series. Dropped and counted rather than stamped with a guess.
  if (!blockTimestamp.present) return null;

  const from = readText(fields.from_token_address, "from_token_address");
  const to = readText(fields.to_token_address, "to_token_address");

  return {
    blockTimestamp: blockTimestamp.value,
    direction: directionOf(tokenAddress, from, to),
    counterTokenAddress: counterpartyOf(tokenAddress, from, to),
    poolAddress: readText(fields.pool_address, "pool_address"),
    poolDex: readText(fields.pool_dex, "pool_dex"),
    volumeUsd: readDecimal(fields.volume_in_usd, "volume_in_usd"),
    isAnomalous: fields.is_anomalous === true,
  };
}

/**
 * Which way the queried token moved, from the two addresses and nothing else.
 *
 * Both comparisons are exact string equality. Case is not folded: Solana addresses are base58 and
 * case-sensitive, so two strings differing in case are two different accounts, and treating them
 * as one would silently attribute a stranger's trade to this token.
 */
function directionOf(
  tokenAddress: string,
  from: Observed<string>,
  to: Observed<string>,
): TokenTrade["direction"] {
  if (to.present && to.value === tokenAddress) return "buy";
  if (from.present && from.value === tokenAddress) return "sell";

  return "unknown";
}

/**
 * The token on the other side of the trade, or a reason there is not exactly one.
 *
 * Three cases produce three reasons because they are three different gaps: the provider omitted
 * the addresses, it sent one, or it sent two that are both the queried token (which would be a
 * self-trade and is not a counterparty). The last is worth naming separately because it is a
 * malformed row rather than a missing field.
 */
function counterpartyOf(
  tokenAddress: string,
  from: Observed<string>,
  to: Observed<string>,
): Observed<string> {
  const other = from.present && from.value === tokenAddress ? to : from;
  if (!other.present) return absent(`The counterparty token was not reported (${other.reason}).`);
  if (other.value === tokenAddress) {
    return absent("Both sides of this row name the queried token, so there is no counterparty.");
  }

  return present(other.value);
}

function readAttributes(row: unknown): RawTokenTradeFields | null {
  if (typeof row !== "object" || row === null) return null;
  const attributes = (row as { readonly attributes?: unknown }).attributes;
  if (typeof attributes !== "object" || attributes === null) return null;
  return attributes as RawTokenTradeFields;
}
