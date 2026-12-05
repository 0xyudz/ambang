/**
 * RWA JSON to the wrapper catalogue the recorder writes.
 *
 * ## Why the issuer is read from `issuer_details` and not from the symbol
 *
 * A symbol is a string the issuer chooses; two wrappers of the same asset can both
 * call themselves `MU`. The issuer is the fact that distinguishes them, so it is read
 * from the object the API publishes for it, and a missing one becomes `null` rather
 * than being inferred from the name.
 *
 * ## Why the Solana mint is extracted here
 *
 * The wrapper catalogue is multi-chain: `platforms` maps chain to address. The feature
 * compares wrappers across chains by price, but it marks *this* pool's wrapper by
 * Solana mint, so the mint has to survive into the record. Reading it at render time
 * would mean shipping the whole `platforms` map into the browser file for one string
 * per wrapper.
 *
 * ## Why a wrapper with no id is skipped and named
 *
 * Every downstream call is keyed by `tokens[].id`. A row without one cannot be priced,
 * so it is dropped with a reason instead of becoming a wrapper with an empty key that
 * silently misses the price response and renders as unpriced.
 */
import type { RawWrapperQuote } from "../../../core/engine/basis/wrapper-quote.js";

/** One row of `tokens` as this mapper reads it. */
type RawRwaToken = {
  readonly id?: unknown;
  readonly symbol?: unknown;
  readonly name?: unknown;
  readonly platforms?: unknown;
  readonly issuer_details?: {
    readonly id?: unknown;
    readonly name?: unknown;
  } | null;
};

export type MapRwaResult = {
  readonly rwaId: string | null;
  readonly rwaName: string | null;
  readonly rwaAssetType: string | null;
  readonly quotes: readonly RawWrapperQuote[];
  /** Rows that could not be mapped, with the reason. Never silently dropped. */
  readonly skipped: readonly string[];
};

/**
 * Maps an RWA response.
 *
 * `network` selects which entry of `platforms` becomes the wrapper's mint, so a scan
 * recorded for Solana marks Solana wrappers and leaves the rest with `null` — which is
 * correct: a wrapper that does not exist on this network cannot be the one this pool
 * holds.
 */
export function mapRwa(raw: unknown, network: string): MapRwaResult {
  const record = asRecord(raw);
  const rows = Array.isArray(record?.tokens) ? record.tokens : [];
  const quotes: RawWrapperQuote[] = [];
  const skipped: string[] = [];

  for (const [index, row] of rows.entries()) {
    const mapped = mapToken(row as RawRwaToken, network);
    if (typeof mapped === "string") skipped.push(`token ${index}: ${mapped}`);
    else quotes.push(mapped);
  }

  return {
    rwaId: readString(record?.id),
    rwaName: readString(record?.name),
    rwaAssetType: readString(record?.asset_type),
    quotes,
    skipped,
  };
}

/** One wrapper, or the reason this row could not become one. */
function mapToken(raw: RawRwaToken, network: string): RawWrapperQuote | string {
  const coinId = readString(raw.id);
  if (coinId === null) return "token id is missing, so it cannot be priced";

  const symbol = readString(raw.symbol);
  if (symbol === null) return `token ${coinId} has no symbol`;

  return {
    coinId,
    symbol,
    name: readString(raw.name) ?? coinId,
    issuerId: readString(raw.issuer_details?.id),
    issuerName: readString(raw.issuer_details?.name),
    priceUsd: null,
    volumeUsd: null,
    mint: readPlatform(raw.platforms, network),
  };
}

/** The address on one chain, or `null` when the wrapper is not deployed there. */
function readPlatform(platforms: unknown, network: string): string | null {
  const record = asRecord(platforms);
  if (record === null) return null;

  return readString(record[network]);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
