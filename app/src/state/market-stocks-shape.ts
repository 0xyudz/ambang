/**
 * The tokenized-stock catalogue payload, verified before the filter may read it.
 *
 * ## Why this is verified and not cast
 *
 * The catalogue is the one payload on Discover whose contents decide whether a row is
 * *called* a tokenized stock. A cast would let a renamed field or a proxy-truncated
 * body reach the filter as an empty `tokens` array, and an empty catalogue does not
 * look like a fault on screen — it looks like the answer "nothing here is a stock".
 * That is the same conflation the R36 work refuses, so the shape is checked here.
 *
 * ## Why `issuersRead` is required
 *
 * A catalogue built from 3 of 14 issuers is a real catalogue and a *partial* one. The
 * filter must be able to say so rather than presenting a short list as complete, and it
 * cannot say what it was not told. A payload without the two counts is refused rather
 * than defaulted to "all issuers read", because the default would be the optimistic lie.
 *
 * ## Why an address is checked and not a symbol
 *
 * The match is address-based: a pool record carries mints, not an asset class. A token
 * row with an empty address could never match anything and would silently inflate the
 * count of stocks the filter believes it knows, so it is dropped here.
 */
import { isRecord, readEnvelope, refuse } from "./market-shape-primitives.js";
import type { Verified } from "./market-shape-primitives.js";

/** One tokenized stock, as the bridge sends it. */
export type StockToken = {
  /** The Solana mint, which is what a pool record carries. */
  readonly address: string;
  readonly symbol: string;
  readonly name: string;
  /** Which issuer's wrapper this is. Two issuers can wrap the same asset. */
  readonly issuer: string;
};

/** The catalogue: every Solana mint the provider's RWA issuers publish. */
export type StockCatalogue = {
  readonly tokens: readonly StockToken[];
  /** Issuers actually read, so a partial catalogue is visibly partial. */
  readonly issuersRead: number;
  readonly issuersTotal: number;
};

export function verifyStocksPayload(value: unknown): Verified<StockCatalogue> {
  const envelope = readEnvelope(value);
  if (!envelope.ok) return envelope;

  const data = envelope.data;
  if (!isRecord(data)) return refuse("The stock catalogue is not an object.");
  if (!Array.isArray(data.tokens)) return refuse("The stock catalogue carries no token list.");
  if (!isCount(data.issuersRead) || !isCount(data.issuersTotal)) {
    return refuse("The stock catalogue does not say how many issuers it read.");
  }

  const tokens = data.tokens.filter(isStockToken);
  if (tokens.length === 0) {
    // A catalogue the bridge built and then found empty is not an answer the filter can
    // act on: every live row would classify as "not a stock", which is a claim about the
    // market that an empty list cannot support.
    return refuse("The stock catalogue carries no usable token addresses.");
  }

  return {
    ok: true,
    origin: envelope.origin,
    data: { tokens, issuersRead: data.issuersRead, issuersTotal: data.issuersTotal },
  };
}

/** A non-negative integer count of issuers. */
function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** A row with the four fields the filter reads, each a non-empty string. */
function isStockToken(value: unknown): value is StockToken {
  if (!isRecord(value)) return false;

  return (
    isText(value.address) && isText(value.symbol) && isText(value.name) && isText(value.issuer)
  );
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}
